# Alliage Configuration Loader

A powerful module for loading and validating YAML configuration files in your Alliage applications.

## Dependencies

- [@alliage/lifecycle](../lifecycle)

## Installation

```bash
# Using yarn
yarn add @alliage/config-loader

# Using npm
npm install @alliage/config-loader
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/config-loader
```

Otherwise, update your `alliage-modules.json` file by adding this to the bottom:

```json
{
  // ... other modules
  "@alliage/config-loader": {
    "module": "@alliage/config-loader",
    "deps": [
      "@alliage/lifecycle"
    ],
    "envs": []
  }
}
```

## Usage Guide

### Creating a Configuration File

First, create a YAML configuration file in the `config` folder of your project. The file name can be anything you prefer, but it must have a `.yaml` extension.

Example configuration file:

```yaml
# config/webserver.yaml
host: 127.0.0.1
port: 8080
credentials:
  username: johndoe
  password: '411!463|20(|(5'
```

### Loading the Configuration File

To load your configuration file, listen to `ConfigLoadEvent` and use the `loadConfig` helper function.

#### JavaScript Example

```javascript
// MyModule.js
import { AbstractLifeCycleAwareModule, on } from '@alliage/lifecycle';
import { ConfigLoadEvent, loadConfig, validators } from '@alliage/config-loader';
import { z } from 'zod';

// Define your Zod schema for validation
const schema = z.strictObject({
  host: z.string(),
  port: z.number(),
  credentials: z.strictObject({
    username: z.string(),
    password: z.string()
  })
});

export class MyModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return [on(ConfigLoadEvent, loadConfig('webserver', validators.zod(schema)))];
  }
}

export default MyModule;
```

#### TypeScript Example

```typescript
// MyModule.ts
import { AbstractLifeCycleAwareModule, on } from '@alliage/lifecycle';
import { ConfigLoadEvent, loadConfig, validators } from '@alliage/config-loader';
import { z } from 'zod';

// Define your Zod schema for validation
const schema = z.strictObject({
  host: z.string(),
  port: z.number(),
  credentials: z.strictObject({
    username: z.string(),
    password: z.string()
  })
});

export class MyModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return [on(ConfigLoadEvent, loadConfig('webserver', validators.zod(schema)))];
  }
}

export default MyModule;
```

The `loadConfig` function takes two parameters:
1. The name of your configuration file (without the `.yaml` extension)
2. A validation function that you can create using the `validators.zod` helper

#### Defining the configuration once

Instead of giving `loadConfig` a name and a validator, you can describe the configuration as a value with `defineConfig` and use that value everywhere:

```typescript
// config.ts
import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const schema = z.strictObject({
  host: z.string(),
  port: z.number(),
  credentials: z.strictObject({
    username: z.string(),
    password: z.string()
  })
});

// The file name, the schema and the type of the configuration, in one value
export const config = defineConfig('webserver', schema);
```

```typescript
// MyModule.ts
import { AbstractLifeCycleAwareModule, PostInitEvent, on } from '@alliage/lifecycle';
import { ServiceContainer, parameter } from '@alliage/di';
import { config } from './config.js';
import { MyService } from './MyService.js';

export default class MyModule extends AbstractLifeCycleAwareModule {
  // Loads and validates config/webserver.yaml
  provides = [config];

  getEventHandlers() {
    return [
      on(PostInitEvent, (event) => {
        const { port } = event.getServiceContainer().getParameter(config); // port: number
      })
    ];
  }

  registerServices(serviceContainer: ServiceContainer) {
    serviceContainer.registerService('my_service', MyService, [
      parameter(config),                                       // the whole configuration
      parameter(config, (c) => c.port),                        // number
      parameter(config, (c) => c.credentials.username)         // string
    ]);
  }
}
```

In TypeScript, the configuration is typed as what the schema produces, without writing the type or the name a second time: `parameter(config, (c) => c.prot)` does not compile. This is the recommended way for a module to read its own configuration.

Listing the definition in `provides` is what loads the file, and what lets an application that installs the module write `parameter('webserver.port')` with the same type: the name comes from the `alliage-modules.d.ts` file generated in the application. A module that does not extend `AbstractLifeCycleAwareModule` can subscribe the handler itself with `eventManager.on(ConfigLoadEvent, loadConfig(config))`.

The definition also exposes `name`, `schema`, `validator` and `eventHandlers` (the binding of the `ConfigLoadEvent` handler that loads it; `loadConfig(config)` returns such a handler).

### Validating Configuration Files

Validation ensures that users don't input invalid parameters that could break your application. There are two ways to validate a configuration file:

1. Create your own validation function that throws an error if the configuration is invalid
2. Use the built-in `validators.zod` helper with a [Zod](https://zod.dev) schema (Zod 4, to install in your module: `npm install zod`)

For the example above, we used a Zod schema to validate our configuration file. This schema ensures that:
- The configuration is an object
- It has required properties: `host`, `port`, and `credentials`
- Each property has the correct type
- The `credentials` object has required `username` and `password` properties
- There is no unknown property, so a typo in a key is reported instead of being ignored

The configuration stored in the service container is the one returned by the schema: its defaults and transformations are applied. Use `z.strictObject` to reject unknown properties or `z.looseObject` to keep them; a plain `z.object` silently removes them.

In TypeScript, the type of the configuration can be inferred from the schema with `z.infer<typeof schema>`.

When the configuration is invalid, a `ConfigurationSchemaValidationError` is thrown. Its `configPath` property is the path of the file and its `errors` property contains the [Zod issues](https://zod.dev/error-formatting).

### Autocompletion and Validation in the Editor

A module can ship the [JSON Schema](https://json-schema.org) of its configuration file, so that editors complete the keys and highlight the errors while the file is being written. The schema is generated from the Zod schema given to `defineConfig`: there is nothing to write twice.

1. Export the definition from the entry point of your module (`export * from './config.js'`).
2. Run `alliage-config-schemas` after your build. It writes `schemas/<name>.json` next to your built entry point (the `main` of your `package.json`) for every configuration definition it exports:

   ```json
   {
     "scripts": {
       "build": "tsc -p tsconfig.build.json && alliage-config-schemas"
     }
   }
   ```

3. Reference the schema on the first line of the default configuration file your module installs:

   ```yaml
   # yaml-language-server: $schema=../node_modules/my-module/dist/schemas/webserver.json
   host: 127.0.0.1
   port: 8080
   ```

The comment is understood by the [YAML language server](https://github.com/redhat-developer/yaml-language-server) (the YAML extension of VS Code, Neovim, Zed, ...) and by JetBrains IDEs. The path is relative to the `config` folder of the application. All the official modules ship their schema this way; in an application created before they did, add the line at the top of the existing files, for example `# yaml-language-server: $schema=../node_modules/@alliage/webserver/dist/schemas/webserver.json` in `config/webserver.yaml`.

The generated schema describes the file as it is written: a property that has a default value in the Zod schema is optional, and any value can be an [environment variable](#injecting-environment-variables) such as `$(PORT:number?8080)`. Validations that JSON Schema can't express (transformations, custom checks) are only run when the application starts.

To build the schema yourself, `toJSONSchema(schema)` returns it for any Zod schema.

### Injecting Environment Variables

You can make your application configurable through environment variables, which is useful for:
- Hiding sensitive data like passwords or API keys
- Having different configurations based on the execution environment
- And more

To inject environment variables in your configuration file, use the `$(ENV_VARIABLE_NAME)` syntax:

```yaml
# config/webserver.yaml
host: 127.0.0.1
port: 8080
credentials:
  username: '$(WEBSERVER_USERNAME)'
  password: '$(WEBSERVER_PASSWORD)'
```

#### Type Conversion

Since environment variables are always strings, you can convert them to other types using this syntax:

```yaml
# config/webserver.yaml
host: 127.0.0.1
port: '$(WEBSERVER_PORT:number)' # convert to number
use_https: '$(WEBSERVER_USE_HTTPS:boolean)' # convert to boolean
whitelisted_ips: '$(WEBSERVER_WHITELISTED_IPS:array)' # convert to array
credentials: '$(WEBSERVER_CREDENTIALS:json)' # parse as JSON
```

Available conversions:
- `number`: Converts the value to a number using `parseFloat`
- `boolean`: Returns `false` if the value is `""`, `"0"`, or `"false"`, otherwise returns `true`. A variable that is not set stays `undefined`, so that a required option is reported as missing instead of being silently turned off: give it a default (`$(NAME:boolean?false)`) when that is what you want
- `array`: Splits the string into an array of strings using `,` as a separator
- `json`: Parses the value as JSON using `JSON.parse`

#### Default Values

You can provide default values for environment variables that might not be defined using the `?` operator:

```yaml
# config/webserver.yaml
host: '$(WEBSERVER_HOST?127.0.0.1)'
port: '$(WEBSERVER_PORT:number?8080)'
use_https: '$(WEBSERVER_USE_HTTPS:boolean?true)'
whitelisted_ips: '$(WEBSERVER_WHITELISTED_IPS:array?192.168.0.12,192.168.0.25)'
credentials: '$(WEBSERVER_CREDENTIALS:json?{"username": "johndoe", "password": "411!463|20(|(5"})'
```

### Accessing Configuration Parameters

Once loaded, the configuration is injected into the [service container parameters](../di#parameterpath-string--parameters-parameterregistry--any), allowing you to access them in your services:

#### JavaScript Example

```javascript
// MyModule.js
import { AbstractLifeCycleAwareModule } from '@alliage/lifecycle';
import { parameter } from '@alliage/di';
import { MyService } from './MyService.js';

export class MyModule extends AbstractLifeCycleAwareModule {
  // ...

  registerServices(serviceContainer) {
    serviceContainer.registerService('my_service', MyService, [
      parameter('webserver.host'),
      parameter('webserver.port'),
      parameter('webserver.credentials.username'),
      parameter('webserver.credentials.password')
    ]);
  }
}

export default MyModule;
```

#### TypeScript Example

```typescript
// MyModule.ts
import { AbstractLifeCycleAwareModule } from '@alliage/lifecycle';
import { ServiceContainer, parameter } from '@alliage/di';
import { MyService } from './MyService.js';

export class MyModule extends AbstractLifeCycleAwareModule {
  // ...

  registerServices(serviceContainer: ServiceContainer): void {
    serviceContainer.registerService('my_service', MyService, [
      parameter('webserver.host'),
      parameter('webserver.port'),
      parameter('webserver.credentials.username'),
      parameter('webserver.credentials.password')
    ]);
  }
}

export default MyModule;
```

The parameter path starts with the name of your configuration file (without the `.yaml` extension), followed by the tree structure of your configuration.

### Compiling the Configuration for Production

Reading YAML files has a cost when the application starts: the YAML parser has to be loaded, and each file parsed. The module can **compile the configuration files to JavaScript** when the application is built, and reads the compiled files instead of the YAML ones outside of the `development` environment.

| Environment | What is read |
|---|---|
| `development` | `config/<name>.yaml`, always: it is the file you are editing |
| any other (`production`, `staging`…) | `dist/config/<name>.mjs` when it exists, `config/<name>.yaml` otherwise |

An application that was never built therefore starts as it always did. Once it is built, **the compiled files are the ones that count**: outside of development, a change of a YAML file has no effect until the next build.

#### What a Compiled File Looks Like

```yaml
# config/webserver.yaml
host: 127.0.0.1
port: '$(WEBSERVER_PORT:number?8080)'
whitelisted_ips: '$(WEBSERVER_WHITELISTED_IPS:array)'
```

```js
// dist/config/webserver.mjs
export default (env) => ({
  "host": "127.0.0.1",
  "port": env.number("WEBSERVER_PORT", "8080"),
  "whitelisted_ips": env.array("WEBSERVER_WHITELISTED_IPS"),
});
```

Each environment variable placeholder becomes a call of the helper of its type (`env.string`, `env.number`, `env.boolean`, `env.array`, `env.json`), with the name of the variable and its default value. The variables are thus still read **when the application starts**, never when it is built: nothing of the machine that builds ends up in the files, and the same build runs anywhere. The configuration is validated at startup as well, exactly like the YAML version.

A file is compiled as it was loaded by the build: what a listener of [ConfigPreFileParseEvent](#configprefileparseevent) or [ConfigPostFileParseEvent](#configpostfileparseevent) changed is in the compiled file, and these two events are not emitted when a compiled file is read.

#### Compiling

With [@alliage/builder](../builder), add its built-in `config` task to `config/builder.yaml`:

```yaml
# config/builder.yaml
tasks:
  - name: config
    description: Compile the configuration
    params: {}
```

Without it, use the `config_compiler` service, a `ConfigCompiler`, from any process that loaded the YAML files (in the `development` environment, then):

```ts
import { ConfigCompiler } from '@alliage/config-loader';

// `compiler` is the service: instanceOf(ConfigCompiler) as a dependency,
// or serviceContainer.getInstanceOf(ConfigCompiler)
const files = await compiler.compile(); // ['/app/dist/config/webserver.mjs', …]
```

`compile()` writes the compiled version of every configuration file the application loaded from YAML, and returns the paths of the files it wrote. A value that cannot be written in a JavaScript file (a `Date` or a function a listener put in the configuration) is refused with a `ConfigCompilationError`.

#### Changing the Directory

The compiled files are written to and read from `./dist/config`. Like the directory of the YAML files, it is changed by a module listening to [ConfigPreLoadEvent](#configpreloadevent) — the same value is used by the build and by the application, as long as the module is loaded in both:

```ts
import path from 'path';
import { AbstractLifeCycleAwareModule, on } from '@alliage/lifecycle';
import { ConfigPreLoadEvent } from '@alliage/config-loader';

export default class MyModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return [
      on(ConfigPreLoadEvent, (event) => {
        event.setCompiledConfigPath(path.resolve('build/config'));
      }),
    ];
  }
}
```

An [events listener](../events-listener-loader) cannot do it: the listeners of an application are subscribed after its configuration is loaded.

## Events

Each event has its own class, which is what you listen with, in the `getEventHandlers()` of a module or of an [events listener](../events-listener-loader):

```ts
import { on } from '@alliage/lifecycle';
import { ConfigPostFileParseEvent } from '@alliage/config-loader';

getEventHandlers() {
  return [
    on(ConfigPostFileParseEvent, (event) => {
      // `event` is a ConfigPostFileParseEvent: event.getConfig(), event.setConfig()…
    }),
  ];
}
```

The tables below give each class with the name its events are emitted under.

### Configuration Events

| Event class | Name | Description |
|---|---|---|
| [ConfigPreLoadEvent](#configpreloadevent) | `@configuration-loader/CONFIG_EVENTS/PRE_LOAD` | Triggered before loading all configuration files |
| [ConfigLoadEvent](#configloadevent) | `@configuration-loader/CONFIG_EVENTS/LOAD` | Used for registering configuration files and validators |
| [ConfigPreFileLoadEvent](#configprefileloadevent) | `@configuration-loader/CONFIG_EVENTS/PRE_FILE_LOAD` | Triggered before reading a configuration file, YAML or [compiled](#compiling-the-configuration-for-production) |
| [ConfigPreFileParseEvent](#configprefileparseevent) | `@configuration-loader/CONFIG_EVENTS/PRE_FILE_PARSE` | Triggered before parsing YAML content (not for a compiled file) |
| [ConfigPostFileParseEvent](#configpostfileparseevent) | `@configuration-loader/CONFIG_EVENTS/POST_FILE_PARSE` | Triggered after parsing YAML content (not for a compiled file) |
| [ConfigPostEnvVariableInjectionEvent](#configpostenvvariableinjectionevent) | `@configuration-loader/CONFIG_EVENTS/POST_ENV_VARIABLE_INJECTION` | Triggered after injecting environment variables |
| [ConfigPostFileLoadEvent](#configpostfileloadevent) | `@configuration-loader/CONFIG_EVENTS/POST_FILE_LOAD` | Triggered after loading a configuration file into the service container |
| [ConfigPostLoadEvent](#configpostloadevent) | `@configuration-loader/CONFIG_EVENTS/POST_LOAD` | Triggered after loading all configuration files |

#### ConfigPreLoadEvent

- `getConfigPath(): string`: Returns the path of the configuration files folder
- `getCompiledConfigPath(): string`: Returns the path of the folder the [compiled configuration files](#compiling-the-configuration-for-production) are written to and read from
- `getConfigs(): { fileName: string, validator: Function}[]`: Returns the list of configs (usually empty at this point)
- `setConfigPath(path: string): ConfigPreLoadEvent`: Redefines the config files folder path
- `setCompiledConfigPath(path: string): ConfigPreLoadEvent`: Redefines the compiled config files folder path
- `setConfigs(configs: { fileName: string, validator: Function}[]): ConfigPreLoadEvent`: Redefines the configs list

#### ConfigLoadEvent

- `getConfigs(): { fileName: string, validator: Function}[]`: Returns the list of configs
- `setConfigs(configs: { fileName: string, validator: Function}[]): ConfigLoadEvent`: Redefines the configs list
- `addConfig(configs: { fileName: string, validator: Function}): ConfigLoadEvent`: Adds a new config to the list

#### ConfigPreFileLoadEvent

- `getConfigPath(): string`: Returns the path of the folder the file is read from: the one of the YAML files, or the one of the compiled files
- `getFileName(): string`: Returns the name of the config about to be loaded
- `getFilePath(): string`: Returns the path of the config file about to be loaded, a `.yaml` file or a compiled `.mjs` one
- `setFilePath(path: string): ConfigPreFileLoadEvent`: Redefines the config file path

#### ConfigPreFileParseEvent

- `getFileName(): string`: Returns the name of the config about to be parsed
- `getFilePath(): string`: Returns the path of the config file about to be parsed
- `getContent(): string`: Returns the raw content of the config file about to be parsed
- `setContent(content: string): ConfigPreFileParseEvent`: Redefines the raw content of the config file about to be parsed

#### ConfigPostFileParseEvent

- `getFileName(): string`: Returns the name of the parsed config
- `getFilePath(): string`: Returns the path of the parsed config file
- `getConfig(): object`: Returns the parsed content of the config
- `setConfig(config: object): ConfigPostFileParseEvent`: Redefines the parsed content of the config

#### ConfigPostEnvVariableInjectionEvent

- `getFileName(): string`: Returns the name of the config
- `getFilePath(): string`: Returns the path of the config file
- `getConfig(): object`: Returns the content of the config with injected environment variables
- `setConfig(config: object): ConfigPostEnvVariableInjectionEvent`: Redefines the content of the config

#### ConfigPostFileLoadEvent

- `getFileName(): string`: Returns the name of the config that was loaded
- `getFilePath(): string`: Returns the path of the config file that was loaded

#### ConfigPostLoadEvent

- `getConfigs(): string[]`: Returns the names of the configs that were loaded
