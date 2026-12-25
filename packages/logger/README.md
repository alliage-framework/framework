# Alliage Logger

Structured logging for Alliage applications: loggers injected like any other dependency, a scope for each part of the application, levels and destinations set in `config/logger.yaml`, and fields that follow a request through every service it goes through.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/config-loader](../config-loader)
- [@alliage/module-installer](../module-installer)

## Installation

```bash
# Using yarn
yarn add @alliage/logger

# Using npm
npm install @alliage/logger
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/logger
```

Otherwise, update your `alliage-modules.json` file by adding this to the bottom:

```json
{
  // ... other modules
  "@alliage/logger": {
    "module": "@alliage/logger",
    "deps": [
      "@alliage/config-loader",
      "@alliage/di",
      "@alliage/lifecycle",
      "@alliage/module-installer"
    ],
    "envs": []
  }
}
```

And copy [`base-files/config.yaml`](./base-files/config.yaml) to `config/logger.yaml`.

## Usage

### Logging from a service

A service asks for its logger with the `logger(scope)` dependency:

```ts
import { logger, Logger } from '@alliage/logger';
import { Service } from '@alliage/service-loader';

@Service('order_service', [logger('app.orders')])
export default class OrderService {
  constructor(private log: Logger) {}

  async place(order: Order) {
    this.log.info('Order placed', { orderId: order.id, total: order.total });
    try {
      await this.pay(order);
    } catch (error) {
      this.log.error('Payment failed', { orderId: order.id, error });
      throw error;
    }
  }
}
```

In a module, a service definition takes the same dependency: `defineService('web-process', WebProcess, [logger('webserver')])`. Where there is no constructor to inject into (an event handler of a module, for example), ask the factory: `serviceContainer.getInstanceOf(LoggerFactory).getLogger('my-module')`.

### `Logger`

| Method | |
|---|---|
| `trace`, `debug`, `info`, `warn`, `error`, `fatal` `(message, fields?)` | Logs at that level. |
| `child(fields)` | A logger of the same scope whose records all carry `fields`. |
| `isLevelEnabled(level)` | Whether a record of that level would be logged: check it before computing expensive fields. |
| `getScope()` | Its scope. |

- **The message says what happened and does not change from one call to the other**; what varies goes in the fields. `log.info('Order placed', { orderId })`, not ``log.info(`Order ${orderId} placed`)``: the records can then be searched and counted.
- A field holding an `Error` is written with its type, message, stack, own properties and causes.
- `level`, `time`, `scope` and `message` describe the record: a field with one of these names is ignored.

### Levels

| Level | Use it for |
|---|---|
| `trace` | The detail of one item or one step, when following the code line by line. |
| `debug` | The steps of an operation: what a developer needs to understand a behaviour. |
| `info` | What someone running the application wants to know: started, listening, done, stopped. |
| `warn` | Something unexpected that the application handled. |
| `error` | An operation that failed. |
| `fatal` | The application cannot go on. |

### Scopes

A scope is a name made of segments separated by dots: `app.orders`, `webserver.request`. It covers itself and everything under it, so that `app` in the configuration means `app`, `app.orders` and `app.orders.payment`, but not `app-admin`.

Each Alliage module logs under its own name (`config-loader`, `module-installer`…). Pick a prefix for your application, such as `app`. A scope is something other people write in their configuration: renaming one breaks their filters.

### Fields that follow the execution

`LoggerFactory.bind(fields)` adds fields to **every** record logged from the current [branch](../di#branches), whatever the scope and whichever service logs:

```ts
import { fork, instanceOf } from '@alliage/di';
import { LoggerFactory } from '@alliage/logger';

@Service('job_runner', [instanceOf(LoggerFactory), instanceOf(OrderService)])
export default class JobRunner {
  constructor(
    private loggers: LoggerFactory,
    private orders: OrderService,
  ) {}

  run(job: Job) {
    return fork(async () => {
      this.loggers.bind({ jobId: job.id });
      // Everything OrderService logs from here carries jobId, without knowing about it
      await this.orders.place(job.order);
    });
  }
}
```

Two jobs running at the same time each have their own `jobId`. Outside any branch, `bind` adds the fields for the whole process.

A web application does not have to fork: [@alliage/webserver](../webserver#logs) handles each HTTP request in a branch of its own, and binds a `requestId` to it. Call `bind` from a middleware or a controller to add yours.

## Configuration

`config/logger.yaml`:

```yaml
# What is logged at all: trace, debug, info, warn, error, fatal or silent
level: "$(LOG_LEVEL?info)"

# The same for a scope and what is under it. The most specific one wins
scopes:
  rest-api: debug
  webserver.request: warn

# Added to every record
fields:
  service: shop

# Fields to hide. "*" stands for every key of one level
redact:
  - request.headers.authorization
  - "*.password"

# Where the records go
transports:
  - type: console
    format: "$(LOG_FORMAT?json)"
  - type: file
    path: var/log/errors.log
    level: error
  - type: file
    path: var/log/orders.log
    scopes:
      only: [app.orders]
```

| Key | Default | |
|---|---|---|
| `level` | `info` | The level from which records are logged. |
| `scopes` | `{}` | A level per scope, in place of `level`. |
| `fields` | `{}` | Fields added to every record. The fields of a logger or of a call replace those of the same name. |
| `redact` | `[]` | Paths of the fields replaced by `[REDACTED]`, in every transport. |
| `transports` | one `console` | The destinations. Each record goes to every transport that accepts it. |

Every transport entry accepts, besides the options of its type:

| Key | |
|---|---|
| `type` | The name of the transport. |
| `level` | Only the records from this level, among those that are logged. |
| `scopes.only` | Only the records of these scopes. |
| `scopes.except` | Not the records of these scopes. |

### `console`

| Option | Default | |
|---|---|---|
| `stream` | `stderr` | `stderr` or `stdout`. The standard output is left by default to what the application itself prints: a process whose result is piped to a file or another command keeps working. |
| `format` | `json` | `json`, one object per line for the tools that collect logs, or `pretty`, for a person reading a terminal. |

```text
{"level":"info","time":"2026-01-02T03:04:05.678Z","scope":"app.orders","orderId":1,"message":"Order placed"}
```

```text
[03:04:05.678] INFO: (app.orders) Order placed {"orderId":1}
```

### `file`

| Option | Default | |
|---|---|---|
| `path` | | The file, relative to the directory the application is started from. It is created with its directories, and appended to. |
| `format` | `json` | As above. |

Both transports write each record as soon as it is logged: nothing is lost when the process exits right after.

## What the module logs by itself

The modules this one is built on are loaded before it and cannot log. It tells what they do from their events:

| Scope | Level | Message | Fields |
|---|---|---|---|
| `lifecycle` | `info` | `Script starting` | `script` (`install`, `build`, `run`), `environment` |
| `lifecycle` | `debug` | `Initialization done` | `script`, `durationMs` |
| `lifecycle` | `info` | `Script done` | `script`, `durationMs` |
| `config-loader` | `debug` | `Configuration file loaded` | `name`, `path` |
| `config-loader` | `info` | `Configuration loaded` | `files` |
| `module-installer` | `debug` | `Installation phase starting` / `Installation phase done` | `module`, `phase` |
| `module-installer` | `info` | `Module installed` | `module`, `version` |
| `module-installer` | `debug` | `File copied` | `source`, `destination` |
| `module-installer` | `info` | `Module uninstalled` | `module` |

During an installation, which starts a script for every phase and dependency of the module, the `info` lines of `lifecycle` and `config-loader` are logged at `debug`.

The other modules log under their own scope, described in their README: [`service-loader`](../service-loader#logs), [`events-listener-loader`](../events-listener-loader#logs), [`process-manager`](../process-manager#logs), [`builder`](../builder#logs), [`error-handler`](../error-handler#with-the-logger), [`webserver`](../webserver#logs), [`webserver-express`](../webserver-express#logs) and [`rest-api`](../rest-api#logs).

The content of a configuration file is never logged.

## Before the configuration is loaded

The configuration is applied at the end of the initialization (`PostInitEvent`), once every service is registered. What is logged before that is kept, then written with the time it was logged at, according to the levels of the configuration.

If the process ends before (a configuration file is invalid, a module fails to initialize), the records from `warn` are written as JSON on the standard error. The lower levels are dropped: nothing says which level was asked for.

## Extending

### Transports

A transport is a service extending `AbstractLogTransport`. Its name is what `type` refers to, and its schema ([Zod](https://zod.dev)) validates the rest of the entry:

```ts
import { z } from 'zod';
import { AbstractLogTransport, LogRecord } from '@alliage/logger';
import { Service } from '@alliage/service-loader';

const paramsSchema = z.strictObject({ url: z.url() });

@Service('http_log_transport')
export default class HttpLogTransport extends AbstractLogTransport<typeof paramsSchema> {
  getName() {
    return 'http';
  }

  getParamsSchema() {
    return paramsSchema;
  }

  createWriter({ url }: z.output<typeof paramsSchema>) {
    const pending = new Set<Promise<unknown>>();
    return {
      write: (record: LogRecord) => {
        const request = fetch(url, { method: 'POST', body: JSON.stringify(record) }).catch(() => {});
        pending.add(request);
        request.finally(() => pending.delete(request));
      },
      flush: () => Promise.all(pending),
    };
  }
}
```

```yaml
transports:
  - type: http
    url: https://logs.example.com/ingest
    level: warn
```

A record is `{ time, level, scope, message, fields }`, with `time` in milliseconds and the errors of `fields` as they were logged. `flush` is optional: it is for a writer that keeps records before sending them, and is what `LoggerFactory.flush()` waits for.

### Processors

A service extending `AbstractLogProcessor` sees every record before it is written. It returns the record to write, or `null` to drop it:

```ts
@Service('trace_id_processor', [instanceOf(Tracer)])
export default class TraceIdProcessor extends AbstractLogProcessor {
  constructor(private tracer: Tracer) {
    super();
  }

  process(record: LogRecord) {
    return { ...record, fields: { ...record.fields, traceId: this.tracer.currentId() } };
  }
}
```

Processors run before the redaction: what they add is hidden too.

### `LoggerFactory`

Registered as the `logger_factory` service.

| Method | |
|---|---|
| `getLogger(scope)` | A logger of that scope. |
| `bind(fields)` | Adds fields to every record of the current branch. |
| `setLevel(level, scope?)` | Changes the level of a scope and what is under it, or the default level, while the application runs. |
| `isLevelEnabled(level, scope)` | Whether such a record would be logged. |
| `flush()` | Waits for the writers that keep records. Await it before calling `process.exit`. |

### Events

Each event has its own class, which is what a module listens with in its `getEventHandlers()`:

```ts
import { on } from '@alliage/lifecycle';
import { LoggerPreConfigureEvent } from '@alliage/logger';

getEventHandlers() {
  return [
    on(LoggerPreConfigureEvent, (event) => {
      event.setConfig({ ...event.getConfig(), level: 'debug' });
    }),
  ];
}
```

| Event | Name | Description |
|---|---|---|
| [LoggerPreConfigureEvent](#loggerpreconfigureevent) | `@logger/LOGGER_EVENTS/PRE_CONFIGURE` | Before the configuration is applied |
| [LoggerPostConfigureEvent](#loggerpostconfigureevent) | `@logger/LOGGER_EVENTS/POST_CONFIGURE` | Once the records are written where the configuration says |

Both are emitted during the initialization, before the event listeners of an application are subscribed: they are for modules.

#### LoggerPreConfigureEvent

- `getConfig(): Config`: the configuration of `config/logger.yaml`
- `setConfig(config: Config)`: replaces it

#### LoggerPostConfigureEvent

- `getConfig(): Config`: the configuration that was applied

### The engine

Lines are formatted and written by the `logger_engine` service, an `AbstractLoggerEngine`. The built-in transports only know that class: the library behind it is an implementation detail and no part of this module's API.
