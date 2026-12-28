# Alliage Webserver

Add web server capabilities to your Alliage application with automatic controller registration and middleware support.

## Dependencies

- [@alliage/config-loader](../config-loader) - Configuration management
- [@alliage/module-installer](../module-installer) - Module installation utilities
- [@alliage/process-manager](../process-manager) - Process management
- [@alliage/logger](../logger) - Logging

## Installation

```bash
yarn add @alliage/webserver
```

Or with npm:

```bash
npm install @alliage/webserver
```


## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
npx alliage-scripts install @alliage/webserver
```

Otherwise, update your `alliage-modules.json` file by adding:

```json
{
  // ... other modules
  "@alliage/webserver": {
    "module": "@alliage/webserver",
    "deps": [
      "@alliage/config-loader",
      "@alliage/module-installer", 
      "@alliage/process-manager",
      "@alliage/logger"
    ],
    "envs": []
  }
}
```

## Usage

This module provides a web server process that can handle HTTP requests through controllers and process them through middlewares. It owns the HTTP server and everything a request goes through — events, middlewares, actions, errors — and relies on an adapter for what belongs to an HTTP library: matching the routes, reading the requests and writing the responses.

### Configuration

Upon installation, a `config/webserver.yaml` file will be created with default settings:

```yaml
port: 8080
host: localhost
isSecured: false
# privateKey: ""
# certificate: ""
```

#### Configuration Options

- `port` (number, required): The port number for the web server
- `host` (string, optional): The hostname to bind to (defaults to localhost)
- `isSecured` (boolean): Whether to use HTTPS
- `privateKey` (string, required if isSecured is true): Content of the private key file for HTTPS
- `certificate` (string, required if isSecured is true): Content of the certificate file for HTTPS

### Adapters

The webserver module requires exactly one adapter. An adapter plugs an HTTP library into the module: it matches each request to a route and wraps the native request and response. What happens to the request from there is the same whatever the adapter (see [the request pipeline](#the-request-pipeline)).

#### Available Adapters

- [**@alliage/webserver-express**](../webserver-express/): Express.js adapter for Node.js applications

#### Installing an Adapter

```bash
# Install the Express adapter
yarn add @alliage/webserver-express

# Register it in your alliage-modules.json
{
  "@alliage/webserver-express": {
    "module": "@alliage/webserver-express",
    "deps": ["@alliage/webserver", "@alliage/logger"],
    "envs": []
  }
}
```

### Defining Controllers

Controllers handle HTTP requests and define routes. They must extend `AbstractController` and use route decorators.

```typescript
import {
  AbstractController,
  AbstractRequest,
  AbstractResponse,
  Get,
  Post,
  Put,
  Delete
} from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

interface CreateUserBody {
  name: string;
  email: string;
}

@Service('user-controller')
export default class UserController extends AbstractController {
  @Get('/users')
  async listUsers(request: AbstractRequest, response: AbstractResponse) {
    // Fetch users from database
    const users = await this.userService.findAll();
    response.setBody({ users });
  }

  @Get('/users/:id')
  async getUser(request: AbstractRequest, response: AbstractResponse) {
    const { id } = request.getParams();
    const user = await this.userService.findById(id);
    
    if (!user) {
      response.setStatus(404).setBody({ error: 'User not found' });
      return;
    }
    
    response.setBody({ user });
  }

  @Post('/users')
  async createUser(
    request: AbstractRequest<unknown, unknown, CreateUserBody>,
    response: AbstractResponse
  ) {
    const { name, email } = request.getBody();
    const user = await this.userService.create({ name, email });
    response.setStatus(201).setBody({ user });
  }

  @Put('/users/:id')
  async updateUser(
    request: AbstractRequest<unknown, unknown, Partial<CreateUserBody>>,
    response: AbstractResponse
  ) {
    const { id } = request.getParams();
    const updates = request.getBody();
    const user = await this.userService.update(id, updates);
    response.setBody({ user });
  }

  @Delete('/users/:id')
  async deleteUser(request: AbstractRequest, response: AbstractResponse) {
    const { id } = request.getParams();
    await this.userService.delete(id);
    response.setStatus(204);
  }
}
```

#### Route Decorators

Available HTTP method decorators:

- `@Get(path)` - Handle GET requests
- `@Post(path)` - Handle POST requests  
- `@Put(path)` - Handle PUT requests
- `@Delete(path)` - Handle DELETE requests
- `@Head(path)` - Handle HEAD requests
- `@Options(path)` - Handle OPTIONS requests
- `@Connect(path)` - Handle CONNECT requests
- `@Trace(path)` - Handle TRACE requests

A path is made of literal segments and `:name` parameters: `/users/:id`, `/posts/:postId/comments/:commentId`. Every adapter understands those, and gives the decoded parameters to `request.getParams()`. Anything else (wildcards, optional segments, patterns) is the syntax of the adapter's HTTP library: it works, but only with that adapter.

When several routes match a request, the first one that was registered gets it, and only that one.

#### Route Metadata

`defineRouteMetadata` lets you write your own decorators: it attaches a value to an action, or to a controller for all of its actions, and gives it back wherever a request is handled.

```typescript
import { defineRouteMetadata } from '@alliage/webserver';

const roles = defineRouteMetadata<string>();

// The decorator
export const Role = roles.decorate;
```

```typescript
@Role('member')
@Service('user-controller')
export default class UserController extends AbstractController {
  @Get('/users')
  async listUsers(request: AbstractRequest, response: AbstractResponse) {
    // ...
  }

  @Delete('/users/:id')
  @Role('admin')
  async deleteUser(request: AbstractRequest, response: AbstractResponse) {
    // ...
  }
}
```

`get(controller, handler)` returns the values of a route as a list, from the least specific to the most: those of the controller (the ones of the classes it extends first), then those of the action. The [`PRE_CONTROLLER`](#adapterprecontrollerevent) and [`POST_CONTROLLER`](#adapterpostcontrollerevent) events carry both arguments:

```typescript
handlePreController = (event: AdapterPreControllerEvent) => {
  // ['member'] for listUsers, ['member', 'admin'] for deleteUser
  const required = roles.get(event.getController(), event.getHandler());
  // ...
};
```

Take the last value when an action must override its controller, or all of them when they add up. A route nothing decorated has an empty list.

An action is a method, or a property that holds a function, as the actions of [@alliage/rest-api](../rest-api) are: the decorator goes above either. It is refused by TypeScript on a property that holds anything else.

```typescript
@Role('admin')
deleteUser = implement(this, deleteUser, async ({ params }) => {
  // ...
});
```

### Defining Middlewares

Middlewares process requests before or after controllers. They must extend `AbstractMiddleware`.

#### Custom Middleware Example

```typescript
import { 
  AbstractMiddleware, 
  REQUEST_PHASE, 
  Context 
} from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

@Service('auth-middleware')
export default class AuthMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  async apply(context: Context) {
    const request = context.getRequest();
    const response = context.getResponse();
    
    const authHeader = request.getHeaders().authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      response.setStatus(401).setBody({ error: 'Unauthorized' }).end();
      return;
    }
    
    const token = authHeader.substring(7);
    try {
      const user = await this.authService.validateToken(token);
      request.setExtraPayload('user', user);
    } catch (error) {
      response.setStatus(401).setBody({ error: 'Invalid token' }).end();
    }
  }
}
```

#### Middleware Ordering

Middlewares can specify their execution order relative to other middlewares:

```typescript
import { 
  AbstractMiddleware, 
  REQUEST_PHASE, 
  Context 
} from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

@Service('cors-middleware')
export default class CorsMiddleware extends AbstractMiddleware {
  // This middleware should run before AuthMiddleware
  applyBefore = () => [AuthMiddleware];
  
  // This middleware should run after LoggingMiddleware  
  applyAfter = () => [LoggingMiddleware];

  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  apply(context: Context) {
    const response = context.getResponse();
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  }
}
```

The constraints hold whatever other middlewares are registered between the two. Constraints that contradict each other (`A` before `B` and `B` before `A`) are reported as an error when the server starts. Middlewares without constraint between them run in no guaranteed order: declare the order a middleware depends on, in particular for authentication.

#### Request Phases

- `REQUEST_PHASE.PRE_CONTROLLER`: Execute before controller actions
- `REQUEST_PHASE.POST_CONTROLLER`: Execute after controller actions

#### Error Middlewares

A middleware handles the errors when it says so with `handlesErrors`. It is then applied **only** after an action, a middleware or an event listener threw, and receives the error:

```typescript
import { AbstractMiddleware, REQUEST_PHASE, Context } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

@Service('error-middleware')
export default class ErrorMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.POST_CONTROLLER;

  handlesErrors = () => true;

  apply(context: Context, error: Error) {
    context.getResponse().setStatus(500).setBody({ error: error.message });
  }
}
```

Declaring an `error` parameter is not enough: without `handlesErrors`, the middleware is an ordinary one and never receives an error.

After an error, the ordinary middlewares are skipped until an error middleware returns without throwing; the following middlewares are then applied as usual. An error that no error middleware handles is [logged](#logs) (`Request failed`) and answered with a bare `500 Internal Server Error` (or with the `status` the error carries, when it is a 4xx or a 5xx one, as the errors of `http-errors` and `body-parser` do). The error itself is never sent to the client.

### The Request Pipeline

Every request goes through the same steps, in this order, whatever the adapter:

1. the [`PRE_REQUEST`](#adapterprerequestevent) event;
2. the `PRE_CONTROLLER` middlewares;
3. for a request matching a route: the [`PRE_CONTROLLER`](#adapterprecontrollerevent) event, the action — called with the arguments of that event, `request, response, adapterName` unless a listener changed them — then the [`POST_CONTROLLER`](#adapterpostcontrollerevent) event, which carries what the action returned. For any other request: a `404 Not found` response and the [`NOT_FOUND`](#adapternotfoundevent) event;
4. the `POST_CONTROLLER` middlewares;
5. the response is ended, which sends the body set with `setBody`, and the [`POST_REQUEST`](#adapterpostrequestevent) event is emitted.

Two rules apply all along:

- **A finished response stops the pipeline.** As soon as a listener, a middleware or an action has ended the response (`response.end()`, `response.send()`, `response.redirect()`), everything up to step 5 is skipped. This is how a middleware refuses a request, and why the `POST_CONTROLLER` middlewares do not see the `404` responses. It also holds inside step 3: when a listener of `PRE_CONTROLLER` ends the response, the action is not called and `POST_CONTROLLER` is not emitted. That event carries the controller and the handler, so it is where a request is refused, or answered, according to the action it targets. The other listeners of the event are still called: give yours a [priority](../lifecycle#priority-of-a-listener) when it must come before another one.
- **An error skips to the error middlewares** (see [above](#error-middlewares)), wherever it was thrown in steps 1 to 4.

The route is matched before the pipeline starts: the `PRE_CONTROLLER` middlewares can read `request.getParams()`, and cannot change which action will run.

What an action returns is not sent: an action writes to the `response`. The returned value is only given to the `POST_CONTROLLER` event, for modules such as [@alliage/rest-api](../rest-api) to use.

### Request and Response Objects

#### AbstractRequest

The request object provides access to HTTP request data:

```typescript
// Get URL parameters
const { id } = request.getParams();

// Get query parameters  
const { page, limit } = request.getQuery();

// Get request body
const body = request.getBody();

// Get headers
const contentType = request.getHeaders()['content-type'];

// Get HTTP method
const method = request.getMethod();

// Get URL path
const path = request.getPath();

// Store/retrieve extra data
request.setExtraPayload('user', userData);
const user = request.getExtraPayload('user');
```

#### AbstractResponse

The response object allows you to build HTTP responses:

```typescript
// Set response body
response.setBody({ message: 'Success' });

// Set status code
response.setStatus(201);

// Set headers
response.setHeader('Content-Type', 'application/json');

// Check if response is finished
if (!response.isFinished()) {
  response.setBody({ error: 'Something went wrong' });
}

// End the response (usually done automatically)
response.end();
```

### Running the Web Server

Start the web server using the process manager:

```bash
# Start with default configuration
$ npx alliage-scripts start web

# Start on a specific port
$ npx alliage-scripts start web --port 3000
```

Once the server listens, the process logs `Server started` ([Logs](#logs)). It writes nothing by itself on the standard output, which is left to your application. To do something when the server is started, listen to the [`AdapterServerStartedEvent`](#adapterserverstartedevent) rather than reading the logs.

### Integration with Service Loader

Controllers and middlewares are automatically discovered and registered when using [@alliage/service-loader](../service-loader):

1. Place controllers in files matching the service loader patterns (e.g., `src/controllers/**/*`)
2. Export them as default exports with the `@Service` decorator
3. They will be automatically registered with the webserver

## Logs

Under the `webserver` scope:

| Level | Message | Fields |
|---|---|---|
| `debug` | `Route mapped` | `method`, `path`, `controller` |
| `debug` | `Middlewares ordered` | `middlewares`, in the order they are applied |
| `info` | `Server started` | `adapter`, `port`, `host`, `secured` |
| `info` | `Server stopped` | `adapter` |

Under the `webserver.request` scope, whatever the adapter:

| Level | Message | Fields |
|---|---|---|
| `info`, or `error` from a `500` status | `Request handled` | `requestId`, `method`, `path`, `status`, `durationMs` |
| `warn` | `Request aborted` | `requestId`, `method`, `path`, `durationMs` |
| `error` | `Request failed` | `requestId`, and the `error` nothing handled |

`path` never holds the query string, and no header or body is logged.

**Every request has an id.** The web server gives each request a `requestId`, and adds it to everything that is logged while the request is handled, by any service and under any scope: looking for one id shows what one request went through. Your own code can add to it, for example in a middleware that authenticates the user:

```ts
@Service('auth_middleware', [instanceOf(LoggerFactory)])
export default class AuthMiddleware extends AbstractMiddleware {
  constructor(private loggers: LoggerFactory) {
    super();
  }

  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  apply(context: Context) {
    const user = authenticate(context.getRequest());
    // In every log of this request from now on, and of no other
    this.loggers.bind({ userId: user.id });
  }
}
```

To see only what goes wrong, raise the level of the scope in `config/logger.yaml` (`scopes: { webserver.request: warn }`). Shown or not according to the levels of `config/logger.yaml`: see [@alliage/logger](../logger).

## Events

The webserver module emits several events during the request lifecycle that you can listen to for logging, monitoring, or custom processing.

### Adapter Events

These events are emitted by the webserver module around each request and around the life of the server, with the name of the adapter in use. Each has its own class, which is what you listen with (see the [example](#event-usage-example) below); the name is what its events are emitted under:

| Event class | Name | Description |
|---|---|---|
| [AdapterPreRequestEvent](#adapterprerequestevent) | `@webserver/ADAPTER_EVENTS/PRE_REQUEST` | Triggered before processing a request |
| [AdapterPreControllerEvent](#adapterprecontrollerevent) | `@webserver/ADAPTER_EVENTS/PRE_CONTROLLER` | Triggered before executing a controller action |
| [AdapterPostControllerEvent](#adapterpostcontrollerevent) | `@webserver/ADAPTER_EVENTS/POST_CONTROLLER` | Triggered after executing a controller action |
| [AdapterPostRequestEvent](#adapterpostrequestevent) | `@webserver/ADAPTER_EVENTS/POST_REQUEST` | Triggered after processing a request |
| [AdapterNotFoundEvent](#adapternotfoundevent) | `@webserver/ADAPTER_EVENTS/NOT_FOUND` | Triggered when no route matches the request |
| [AdapterServerInitializedEvent](#adapterserverinitializedevent) | `@webserver/ADAPTER_EVENTS/SERVER_INITIALIZED` | Triggered when the server is initialized |
| [AdapterServerStartedEvent](#adapterserverstartedevent) | `@webserver/ADAPTER_EVENTS/SERVER_STARTED` | Triggered when the server starts |
| [AdapterServerStoppedEvent](#adapterserverstoppedevent) | `@webserver/ADAPTER_EVENTS/SERVER_STOPPED` | Triggered when the server stops |

#### AdapterPreRequestEvent

Available methods for this event:

- `getRequest(): AbstractRequest` - Returns the request object
- `getResponse(): AbstractResponse` - Returns the response object  
- `getAdapter(): string` - Returns the name of the adapter

#### AdapterPreControllerEvent

Available methods for this event:

- `getController(): AbstractController` - Returns the controller instance
- `getHandler(): RouteHandler` - Returns the route handler function
- `getRequest(): AbstractRequest` - Returns the request object
- `getResponse(): AbstractResponse` - Returns the response object
- `getArguments(): unknown[]` - Returns the arguments that will be passed to the controller
- `setArguments(args: unknown[]): void` - Allows modifying the arguments passed to the controller
- `getAdapter(): string` - Returns the name of the adapter

#### AdapterPostControllerEvent

Available methods for this event:

- `getController(): AbstractController` - Returns the controller instance
- `getHandler(): RouteHandler` - Returns the route handler function
- `getRequest(): AbstractRequest` - Returns the request object
- `getResponse(): AbstractResponse` - Returns the response object
- `getReturnedValue(): unknown` - Returns the value returned by the controller
- `getAdapter(): string` - Returns the name of the adapter

#### AdapterPostRequestEvent

Available methods for this event:

- `getRequest(): AbstractRequest` - Returns the request object
- `getResponse(): AbstractResponse` - Returns the response object
- `getAdapter(): string` - Returns the name of the adapter

#### AdapterNotFoundEvent

Available methods for this event:

- `getRequest(): AbstractRequest` - Returns the request object
- `getResponse(): AbstractResponse` - Returns the response object
- `getAdapter(): string` - Returns the name of the adapter

#### AdapterServerInitializedEvent

Available methods for this event:

- `getOptions(): ServerOptions` - Returns the server configuration options
- `getAdapter(): string` - Returns the name of the adapter
- `getServer(): http.Server | https.Server` - Returns the native HTTP server instance

#### AdapterServerStartedEvent

Available methods for this event:

- `getOptions(): ServerOptions` - Returns the server configuration options
- `getAdapter(): string` - Returns the name of the adapter

#### AdapterServerStoppedEvent

Available methods for this event:

- `getAdapter(): string` - Returns the name of the adapter

### Event Usage Example

```typescript
import { AbstractLifeCycleAwareModule, on } from '@alliage/lifecycle';
import {
  AdapterNotFoundEvent,
  AdapterPostRequestEvent,
  AdapterPreRequestEvent,
} from '@alliage/webserver';

export default class LoggingModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return [
      on(AdapterPreRequestEvent, this.onPreRequest),
      on(AdapterPostRequestEvent, this.onPostRequest),
      // The event is inferred from the class
      on(AdapterNotFoundEvent, (event) => {
        console.log(`404 - Route not found: ${event.getRequest().getPath()}`);
      }),
    ];
  }

  onPreRequest = async (event: AdapterPreRequestEvent) => {
    const request = event.getRequest();
    console.log(`${request.getMethod()} ${request.getPath()}`);
  };

  onPostRequest = async (event: AdapterPostRequestEvent) => {
    const response = event.getResponse();
    console.log(`Response status: ${response.getStatus()}`);
  };
}
```

An application does the same from an [events listener](../events-listener-loader).

## Advanced Usage

### Custom Adapters

An adapter is a service extending `AbstractAdapter`. It has two methods to implement:

```typescript
import { RequestListener } from 'http';
import { AbstractAdapter, RequestListenerParameters } from '@alliage/webserver';

export class CustomAdapter extends AbstractAdapter {
  // Passed to the actions, the middlewares and the events: it must not change with the version of the library
  getName() {
    return 'custom';
  }

  createRequestListener({ routes, fallback }: RequestListenerParameters): RequestListener {
    const router = createRouterOfMyLibrary();

    routes.forEach(({ method, path, handle }) => {
      router.on(method, path, (req, res, params) => {
        handle(new CustomRequest(req, params), new CustomResponse(res));
      });
    });

    return (req, res) => {
      if (!router.lookup(req, res)) {
        fallback(new CustomRequest(req), new CustomResponse(res));
      }
    };
  }
}
```

Register it as a service from a module; the webserver module finds it by its class.

#### What an Adapter Does

`createRequestListener` returns the function the HTTP server calls for each request, or a promise of it. The webserver module creates the server (HTTP or HTTPS, from `config/webserver.yaml`), starts it and stops it: an adapter never listens on a port.

For each request, the adapter must call **exactly one handler, exactly once**, with a request and a response created for that request:

- `handle` of the **first** route, in the order of `routes`, whose `method` and `path` match the request;
- `fallback` when no route matches. An adapter never answers such a request by itself.

A `path` is made of literal segments and `:name` parameters, which the adapter decodes and returns from `request.getParams()`.

That is all. The handlers run [the request pipeline](#the-request-pipeline): they emit the events, apply the middlewares, call the action, handle the errors and end the response. They never reject, so an adapter has nothing to catch and nothing to do once it has called one.

#### What an Adapter Implements

`AbstractRequest` and `AbstractResponse` are built on the `IncomingMessage` and the `ServerResponse` of Node.js, which they take in their constructor. They implement everything those two settle by themselves — method, URL, path, headers, status, body, streams, extra payload — so that a request and a response behave the same with every adapter.

An adapter extends them with what depends on its HTTP library:

| Class | To implement |
|---|---|
| `AbstractRequest` | `getParams()`, `getQuery()`, `getProtocol()`, `getHostName()`, `getIP()`, `getIPs()`, `getSubdomains()`, `getBaseUrl()`, `getCookies()`, `getSignedCookies()`, `isFresh()`, `accepts()`, `acceptsCharsets()`, `acceptsEncodings()`, `acceptsLanguages()`, `is()` |
| `AbstractResponse` | `sendBody(body)` — sends a string, a buffer or an object the way the library does, and ends the response — `redirect()`, `setCookie()`, `clearCookie()`, `addAttachment()` |

Any other method can be overridden when the library knows better (a proxy-aware `getHeader()`, a body stored where its own middlewares expect it...).

#### Checking an Adapter

[@alliage/webserver-sandbox](../webserver-sandbox#adapter-conformance) ships the cases every adapter must pass: routing, parameters, request, response, redirections, cookies. Run them in the tests of the adapter:

```typescript
import { adapterConformanceCases } from '@alliage/webserver-sandbox';

it.each(adapterConformanceCases)('$name', ({ run }) => run(() => new CustomAdapter()));
```

#### Complete Request and Response API

##### AbstractRequest Interface

The `AbstractRequest` class provides access to HTTP request data. Here's the complete API organized by functionality:

###### Basic Request Information

| Method | Return Type | Description |
|--------|-------------|-------------|
| `getMethod()` | `HTTP_METHOD` | Returns the HTTP method (GET, POST, PUT, DELETE, etc.) |
| `getPath()` | `string` | Returns the URL path (e.g., "/users/123") |
| `getOriginalUrl()` | `string` | Returns the full original URL as received |
| `getBaseUrl()` | `string` | Returns the base URL without the path component |
| `getProtocol()` | `string` | Returns the protocol ("http" or "https") |
| `getHostName()` | `string` | Returns the hostname from the Host header |
| `getHttpVersion()` | `string` | Returns the HTTP version (e.g., "1.1", "2.0") |

###### Request Parameters and Data

| Method | Return Type | Description |
|--------|-------------|-------------|
| `getQuery<Q = Params>()` | `Q` | Returns query string parameters as an object |
| `getParams<P = Params>()` | `P` | Returns path parameters extracted from route (e.g., {id: "123"}) |
| `getBody<B = any>()` | `B` | Returns the request body, once a middleware has parsed it and set it (`undefined` until then) |
| `setBody<B>(body: B)` | `this` | Sets the request body (useful in middlewares) |
| `getCookies()` | `{ [key: string]: string }` | Returns request cookies as key-value pairs |
| `getSignedCookies()` | `Params` | Returns cryptographically signed cookies |

###### Headers and Content Negotiation

| Method | Return Type | Description |
|--------|-------------|-------------|
| `getHeader(name: string)` | `string \| undefined` | Gets a specific header value |
| `accepts(accept: string \| string[])` | `false \| string` | Checks if specific content types are accepted |
| `accepts()` | `string[]` | Returns all accepted content types |
| `acceptsCharsets(accept?: string \| string[])` | `false \| string \| string[]` | Checks/gets accepted character sets |
| `acceptsEncodings(accept?: string \| string[])` | `false \| string \| string[]` | Checks/gets accepted encodings |
| `acceptsLanguages(accept?: string \| string[])` | `false \| string \| string[]` | Checks/gets accepted languages |
| `is(type: string \| string[])` | `string \| false \| null` | Checks if request matches content type |

###### Network and Client Information

| Method | Return Type | Description |
|--------|-------------|-------------|
| `getIP()` | `string \| undefined` | Returns the client IP address |
| `getIPs()` | `string[]` | Returns array of IP addresses (including proxies) |
| `getSubdomains()` | `string[]` | Returns array of subdomains |
| `getSocket()` | `Duplex` | Returns the underlying TCP socket |
| `getConnection()` | `Duplex \| null` | Returns the connection object |

###### Request State and Validation

| Method | Return Type | Description |
|--------|-------------|-------------|
| `isFresh()` | `boolean` | Checks if request is fresh (for cache validation) |
| `isStale()` | `boolean` | Checks if request is stale (opposite of fresh) |
| `isSecure()` | `boolean` | Checks if request is over HTTPS |
| `isXHR()` | `boolean` | Checks if request is an XMLHttpRequest (AJAX) |
| `isAborted()` | `boolean` | Checks if request was aborted by client |
| `isComplete()` | `boolean` | Checks if request has been fully received |

###### Stream and Low-Level Access

| Method | Return Type | Description |
|--------|-------------|-------------|
| `getReadableStream()` | `Readable` | Returns request as a readable stream |
| `getTrailers()` | `NodeJS.Dict<string>` | Returns HTTP trailers |
| `destroy(error?: Error)` | `this` | Destroys the request stream |

###### Event Handling

| Method | Return Type | Description |
|--------|-------------|-------------|
| `onClose(callback: () => any)` | `this` | Registers callback for request close event |
| `onAborted(callback: () => any)` | `this` | Registers callback for request abort event |

###### Custom Data Storage

| Method | Return Type | Description |
|--------|-------------|-------------|
| `getExtraPayload<T = any>(name: string)` | `T` | Retrieves custom data stored with the request |
| `setExtraPayload<T>(name: string, value: T)` | `this` | Stores custom data with the request |

###### Native Access

| Method | Return Type | Description |
|--------|-------------|-------------|
| `getNativeRequest()` | `IncomingMessage` | Returns the underlying native request object (the adapter's own subclass of the Node.js one) |

##### AbstractResponse Interface

The `AbstractResponse` class provides methods to build and send HTTP responses. Here's the complete API:

###### Status and Headers

| Method | Return Type | Description |
|--------|-------------|-------------|
| `setStatus(status: number)` | `this` | Sets the HTTP status code |
| `getStatus()` | `number` | Gets the current status code, whoever set it |
| `setHeader(name: string, value: string)` | `this` | Sets a response header |
| `getHeader(name: string)` | `string \| number \| string[] \| undefined` | Gets a header value |
| `removeHeader(name: string)` | `this` | Removes a response header |
| `append(field: string, value: string \| string[])` | `this` | Appends value to existing header |
| `headersAreSent()` | `boolean` | Checks if headers have been sent to client |

###### Response Body

| Method | Return Type | Description |
|--------|-------------|-------------|
| `setBody<B>(body: B)` | `this` | Keeps the body (object, string, or buffer) to send when the response ends: it can still be read and replaced |
| `getBody<B = any>()` | `B \| undefined` | Gets the current response body |
| `send(body: string \| Buffer \| object)` | `this` | Sends the body at once and ends the response. Throws a `BodyAlreadySetError` when a body was set with `setBody` |

###### Cookies

| Method | Return Type | Description |
|--------|-------------|-------------|
| `setCookie(name: string, value: ParamsValue, options: CookieOptions)` | `this` | Sets a cookie with options |
| `clearCookie(name: string, options: CookieOptions)` | `this` | Clears a cookie |

**CookieOptions Interface:**
```typescript
interface CookieOptions {
  domain?: string;          // Cookie domain
  encode?: (value: string) => string;  // Custom encoding function
  expires?: Date;           // Expiration date
  httpOnly?: boolean;       // HTTP-only flag (prevents client-side access)
  maxAge?: number;          // Maximum age in milliseconds, whatever the adapter
  path?: string;            // Cookie path
  secure?: boolean;         // Secure flag (HTTPS only)
  signed?: boolean;         // Signed cookie flag
  sameSite?: boolean | string;  // SameSite policy ("strict", "lax", "none")
}
```

###### Response Control

| Method | Return Type | Description |
|--------|-------------|-------------|
| `end()` | `void` | Sends the body set with `setBody`, if any, and ends the response. Does nothing on a finished response |
| `redirect(url: string, code?: number)` | `this` | Answers at once with a redirection; permanent (`301`) unless a code is given |
| `addAttachment(filename?: string)` | `this` | Sets Content-Disposition header for file download |

###### Response State

| Method | Return Type | Description |
|--------|-------------|-------------|
| `isFinished()` | `boolean` | Checks if response has been finished |
| `isClosed()` | `boolean` | Checks if response connection is closed |

###### Stream and Low-Level Access

| Method | Return Type | Description |
|--------|-------------|-------------|
| `getWritableStream()` | `Writable` | Returns response as a writable stream |
| `getConnection()` | `Duplex \| null` | Gets the underlying connection |
| `addTrailers(headers: { [name: string]: string })` | `this` | Adds HTTP trailers |
| `writeHeaders(code: number, headers: { [name: string]: string })` | `this` | Writes headers with status code |
| `flushHeaders()` | `this` | Flushes headers to client immediately |

###### Event Handling

| Method | Return Type | Description |
|--------|-------------|-------------|
| `onClose(callback: () => any)` | `this` | Registers callback for response close event |
| `onFinish(callback: () => any)` | `this` | Registers callback for response finish event |

###### Native Access

| Method | Return Type | Description |
|--------|-------------|-------------|
| `getNativeResponse()` | `ServerResponse` | Returns the underlying native response object (the adapter's own subclass of the Node.js one) |

##### Usage Examples

###### Working with Request Data

```typescript
// In a controller or middleware
async handleRequest(request: AbstractRequest, response: AbstractResponse) {
  // Get request information
  const method = request.getMethod();
  const path = request.getPath();
  const { id } = request.getParams();
  const { page, limit } = request.getQuery();
  
  // Check content type
  if (request.is('application/json')) {
    const body = request.getBody();
    // Process JSON body
  }
  
  // Store custom data for later use
  request.setExtraPayload('startTime', Date.now());
  
  // Check if client accepts JSON
  if (request.accepts('application/json')) {
    response.setHeader('Content-Type', 'application/json');
  }
}
```

###### Building Responses

```typescript
// Set status and headers
response
  .setStatus(201)
  .setHeader('Content-Type', 'application/json')
  .setHeader('X-Custom-Header', 'value');

// Set cookies
response.setCookie('sessionId', 'abc123', {
  httpOnly: true,
  secure: true,
  maxAge: 3600000, // 1 hour
  sameSite: 'strict'
});

// Send JSON response
response.setBody({ 
  message: 'Success',
  data: results 
});

// Or send and end in one call
response.send({ error: 'Not found' });

// Redirect
response.redirect('/login', 302);
```
