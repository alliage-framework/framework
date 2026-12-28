# Alliage Service Loader

Simplify your application architecture with automatic import and registration of services.

## Dependencies

- [@alliage/di](../di) - Dependency injection system
- [@alliage/lifecycle](../lifecycle) - Application lifecycle management 
- [@alliage/module-installer](../module-installer) - Module installation utilities
- [@alliage/config-loader](../config-loader) - Configuration management
- [@alliage/logger](../logger) - Logging
- [@alliage/builder](../builder) - Optional: only to [compile the list of services](#compiling-the-list-of-services-for-production) when the application is built

## Installation

```bash
yarn add @alliage/service-loader
```

Or with npm:

```bash
npm install @alliage/service-loader
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/service-loader
```

Otherwise, update your `alliage-modules.json` file by adding:

```json
{
  // ... other modules
  "@alliage/service-loader": {
    "module": "@alliage/service-loader",
    "deps": [
      "@alliage/lifecycle",
      "@alliage/di",
      "@alliage/module-installer",
      "@alliage/config-loader",
      "@alliage/logger"
    ],
    "envs": [],
  }
}
```

## Usage

This module enables you to import and register services automatically without creating dedicated Alliage modules, streamlining your development process.

### Configuration

Upon installation, a `config/services.yaml` file will be created with default settings:

```yaml
basePath: 'src'
paths: ['services/**/*']
exclude: ['services/**/NotAService.*']
```

- `basePath`: The root directory where your application source code resides
- `paths`: Glob patterns that define which files should be treated as services for automatic import and registration
- `exclude`: Glob patterns to exclude files that may match one of the `paths` patterns but should not be treated as services

### Defining a Service

To define a service, follow these rules:

1. The file path must match the patterns defined in `config/services.yaml`
2. The service must be exported as the `default` export
3. The service must be declared using the `Service` decorator

#### JavaScript Example (ES modules)

```javascript
import { Service } from '@alliage/service-loader';
import { service, parameter } from '@alliage/di';

class MyService {
  constructor(otherService, dummyParameter) {
    this.otherService = otherService;
    this.dummyParameter = dummyParameter;
  }

  performAction() {
    // Service implementation
    return `Using ${this.dummyParameter} with ${this.otherService.getName()}`;
  }
}

export default Service('my_service', [
  service('other_service'),
  parameter('parameters.dummy_parameter'),
])(MyService);
```

#### TypeScript Example (ES modules)

```typescript
import { Service } from '@alliage/service-loader';
import { instanceOf, parameter } from '@alliage/di';

import OtherService from './other-service.js';

@Service('my_service', [
  instanceOf(OtherService),
  parameter('parameters.dummy_parameter'),
])
export default class MyService {
  private otherService: OtherService;
  private dummyParameter: string;

  constructor(otherService: OtherService, dummyParameter: string) {
    this.otherService = otherService;
    this.dummyParameter = dummyParameter;
  }

  performAction(): string {
    // Service implementation
    return `Using ${this.dummyParameter} with ${this.otherService.getName()}`;
  }
}
```

In TypeScript, the dependencies are checked against the constructor of the class: there must be one per parameter, in the same order, and of a type the parameter accepts. `instanceOf()` and `allInstancesOf()` know their type, and so does `service()` for the services of the installed modules ([typed names](../di#typed-names)); `parameter()` is accepted for any parameter, so only its position is checked. The services of your own application can be injected by class, as above, or [by name](#typed-names-for-your-services).

```typescript
// Compile error: the constructor expects two dependencies
@Service('my_service', [instanceOf(OtherService)])
export default class MyService {
  constructor(otherService: OtherService, dummyParameter: string) {}
}
```

The `Service` decorator accepts:
- A unique service name (string)
- An array of dependencies (optional)

Once defined, your service will be automatically loaded and registered in the dependency injection container.

### Typed Names for Your Services

In TypeScript, `service('name')` and `getService('name')` only accept the names of services that exist, and know their type. For the services of the installed modules this comes from `alliage-modules.d.ts`; for yours, this module writes a second declaration file, `alliage-services.d.ts`, next to them:

```ts
// src/alliage-services.d.ts (generated, commit it)
export {};

declare module '@alliage/di' {
  interface ServiceRegistry {
    "my_service": InstanceType<typeof import("./services/my-service.js").default>;
    "other_service": InstanceType<typeof import("./services/other-service.js").default>;
  }
}
```

```ts
@Service('my_service', [service('other_service')]) // checked against the constructor
export default class MyService {
  constructor(private otherService: OtherService) {}
}

@Service('wrong', [service('other_servcie')]) // compile error: no such service
```

There is nothing to set up:

- The file is written each time the application starts in the `development` environment (`run`, `build` or `install`), from the services that were just loaded. After adding or renaming a service, restart the application — `--watch` does it for you — or build it.
- It is written in `basePath`, with the services: in `src` when the application runs with `--use-typescript`, which your `tsconfig.json` already includes.
- Commit it, so that a fresh checkout compiles before anything ran. It is only rewritten when its content changes.

A service is typed as the class its file exports by default.

### Compiling the List of Services for Production

Finding the files that match `paths` has a cost when the application starts: the directory has to be searched. The module can **compile the list of these files to a JavaScript file** when the application is built, and reads it instead of searching outside of the `development` environment.

| Environment | How the files are found |
|---|---|
| `development` | By searching `basePath`, always: files come and go while you work |
| any other (`production`, `staging`…) | From `<basePath>/alliage-services.mjs` when it exists, by searching otherwise |

An application that was never built therefore starts as it always did. Once it is built, **the compiled list is the one that counts**: outside of development, a file added since is not loaded until the next build.

#### What the Compiled File Looks Like

```js
// dist/alliage-services.mjs
import * as file0 from "./processes/main.js";
import * as file1 from "./services/greeter.js";

export default [
  ["processes/main.js", file0],
  ["services/greeter.js", file1],
];
```

It imports every file matching `paths` and not `exclude`, as a search would, and sits in the directory it lists: move or copy that directory as a whole. Everything else is unchanged: the services are registered, the [events](#events) emitted and the [logs](#logs) written exactly as when the directory is searched.

#### Compiling

When [@alliage/builder](../builder) is installed, this module gives it a `services` task. Add it to `config/builder.yaml`, **after** what writes the files:

```yaml
# config/builder.yaml
tasks:
  - name: typescript
    description: Compile TypeScript code
    params:
      projectPath: './tsconfig.json'
  - name: services
    description: Compile the list of services
    params:
      basePath: dist
```

`basePath` is the directory the built application loads its services from: the value of `basePath` in `config/services.yaml` once in production, `dist` in an application created from a template. It has to be given: while a TypeScript application is built, its services are loaded from `src`.

Without the builder, use the `service_compiler` service, a `ServiceCompiler`:

```ts
import { ServiceCompiler } from '@alliage/service-loader';

// `compiler` is the service: instanceOf(ServiceCompiler) as a dependency,
// or serviceContainer.getInstanceOf(ServiceCompiler)
const file = await compiler.compile('dist'); // '/app/dist/alliage-services.mjs'
```

`compile()` uses the `paths` and `exclude` of the configuration, with what a listener of [ServiceLoaderBeforeAllEvent](#serviceloaderbeforeallevent) changed, and returns the path of the file it wrote. A directory where nothing matches is refused with a `ServiceCompilationError`, rather than compiled to an application without services.

## Logs

Under the `service-loader` scope:

| Level | Message | Fields |
|---|---|---|
| `debug` | `Service registered` | `name`, `file` |
| `debug` | `File without a service skipped` | `file` |
| `info` | `Services loaded` | `files`, `services` |

A file matching the `paths` whose export is not decorated with `@Service` is imported and skipped: the second line is the place to look when a service "does not exist". `Services loaded` is logged at `debug` during an installation. Shown or not according to the levels of `config/logger.yaml`: see [@alliage/logger](../logger).

## Events

Each event has its own class, which is what you listen with, in the `getEventHandlers()` of a module or of an [events listener](../events-listener-loader):

```ts
import { on } from '@alliage/lifecycle';
import { ServiceLoaderBeforeOneEvent } from '@alliage/service-loader';

getEventHandlers() {
  return [
    on(ServiceLoaderBeforeOneEvent, (event) => {
      // `event` is a ServiceLoaderBeforeOneEvent: event.getName(), event.setDependencies()…
    }),
  ];
}
```

The tables below give each class with the name its events are emitted under.

The module provides several events that allow you to hook into the service loading process.

### Service Loader Events

| Event class | Name | Description |
|---|---|---|
| [ServiceLoaderBeforeAllEvent](#serviceloaderbeforeallevent) | `@service-loader/SERVICE_LOADER_EVENTS/BEFORE_ALL` | Triggered before loading any services |
| [ServiceLoaderBeforeOneEvent](#serviceloaderbeforeoneevent) | `@service-loader/SERVICE_LOADER_EVENTS/BEFORE_ONE` | Triggered before loading a specific service |
| [ServiceLoaderAfterOneEvent](#serviceloaderafteroneevent) | `@service-loader/SERVICE_LOADER_EVENTS/AFTER_ONE` | Triggered after loading a specific service |
| [ServiceLoaderAfterAllEvent](#serviceloaderafterallevent) | `@service-loader/SERVICE_LOADER_EVENTS/AFTER_ALL` | Triggered after loading all services |

#### ServiceLoaderBeforeAllEvent

Available methods for this event:

- `getBasePath(): string` - Returns the base path configured in the configuration file
- `getPaths(): string[]` - Returns the paths configured in the configuration file
- `getExclude(): string[]` - Returns the exclusion patterns configured in the configuration file
- `setPaths(paths: string[]): ServiceLoaderBeforeAllEvent` - Allows modifying the paths to be used
- `setExclude(exclude: string[]): ServiceLoaderBeforeAllEvent` - Allows modifying the exclusion patterns

#### ServiceLoaderBeforeOneEvent

Available methods for this event:

- `getModulePath(): string` - Returns the path of the service file being loaded
- `getName(): string` - Returns the unique name of the service being loaded
- `getConstructor(): any` - Returns the constructor function of the service being loaded
- `getDependencies(): Dependency[]` - Returns the dependencies of the service being loaded
- `setConstructor(constructor: any): ServiceLoaderBeforeOneEvent` - Allows modifying the constructor before registration
- `setDependencies(dependencies: Dependency[]): ServiceLoaderBeforeOneEvent` - Allows modifying the dependencies before registration

#### ServiceLoaderAfterOneEvent

Available methods for this event:

- `getModulePath(): string` - Returns the path of the loaded service file
- `getName(): string` - Returns the unique name of the loaded service
- `getConstructor(): any` - Returns the constructor function of the loaded service
- `getDependencies(): Dependency[]` - Returns the dependencies of the loaded service

#### ServiceLoaderAfterAllEvent

Available methods for this event:

- `getBasePath(): string` - Returns the base path that was used
- `getPaths(): string[]` - Returns the paths that were used
- `getExclude(): string[]` - Returns the exclusion patterns that were used
