# Alliage Dependency Injection

A powerful, flexible dependency injection module for Alliage applications that automates service instantiation and dependency management.

## Installation

```bash
# Using yarn
yarn add @alliage/di

# Using npm
npm install @alliage/di
```

## Registration

Add the module to your `alliage-modules.json` file:

```json
{
  // ... other modules
  "@alliage/di": {
    "module": "@alliage/di",
    "deps": [],
    "envs": []
  }
}
```

## Usage

Once installed and registered, this module automatically injects a `service_container` object into the `PrimitiveContainer` that your event handlers receive (provided your module has a dependency on `@alliage/di`):

### JavaScript Example

```js
// my-module.js
import { AbstractModule } from '@alliage/framework';

export default class MyFirstModule extends AbstractModule {
  getKernelEventHandlers() {
    return {
      init: this.onInit,
    };
  }

  onInit = async (args, env, container) => {
    // Access the ServiceContainer
    const serviceContainer = container.get('service_container');
    
    // Use it to register and retrieve services
    // ...
  };
}
```

### TypeScript Example

```ts
// my-module.ts
import { AbstractModule, Arguments, PrimitiveContainer } from '@alliage/framework';
import { ServiceContainer } from '@alliage/di';

export default class MyFirstModule extends AbstractModule {
  public getKernelEventHandlers() {
    return {
      init: this.onInit,
    };
  }

  onInit = async (args: Arguments, env: string, container: PrimitiveContainer) => {
    // Access the ServiceContainer with type information
    const serviceContainer = container.get('service_container') as ServiceContainer;
    
    // Use it to register and retrieve services
    // ...
  };
}
```

## Service Container API

The service container manages service registration, instantiation, and dependency resolution, automatically providing services with their required dependencies.

### `registerService(name: string, constructor: Constructor, dependencies: Dependency[])`

Registers a new service with the container.

#### Parameters:

- **name** (`string`): A unique identifier for your service
- **constructor** (`Constructor`): The service class
- **dependencies** (`Dependency[]`): Dependencies to inject into the constructor, one per parameter and in the same order. It can be omitted when the constructor has no required parameter.

In TypeScript the list is checked against the constructor: a missing, extra, misplaced or mistyped dependency does not compile.

```ts
class UserRepository {
  constructor(dbService: DatabaseService, tableName: string) {}
}

// OK
serviceContainer.registerService('user_repository', UserRepository, [
  instanceOf(DatabaseService),
  parameter('tables.users'),
]);

// Compile errors: wrong order, then a missing dependency
serviceContainer.registerService('user_repository', UserRepository, [
  parameter('tables.users'),
  instanceOf(DatabaseService),
]);
serviceContainer.registerService('user_repository', UserRepository, [instanceOf(DatabaseService)]);
```

`instanceOf()` and `allInstancesOf()` know the type they resolve to, and so does `service()`, from the [`ServiceRegistry`](#typed-names). `parameter()` is typed from the [`ParameterRegistry`](#typed-names) in the same way.

#### JavaScript Example:

```js
import { service } from '@alliage/di';

class DatabaseService {
  constructor(config) {
    this.config = config;
    // Initialize database connection
  }

  query(sql) {
    // Run query against database
  }
}

class UserRepository {
  constructor(dbService) {
    this.dbService = dbService;
  }

  findById(id) {
    return this.dbService.query(`SELECT * FROM users WHERE id = ${id}`);
  }
}

// Register services
serviceContainer.registerService(
  'database_service',
  DatabaseService,
  [service('config_service')]
);

serviceContainer.registerService(
  'user_repository',
  UserRepository,
  [service('database_service')]
);
```

#### TypeScript Example:

```ts
import { instanceOf, parameter } from '@alliage/di';

interface Config {
  host: string;
  port: number;
  username: string;
  password: string;
}

class DatabaseService {
  private config: Config;

  constructor(config: Config) {
    this.config = config;
    // Initialize database connection
  }

  query(sql: string): any {
    // Run query against database
  }
}

class UserRepository {
  private dbService: DatabaseService;

  constructor(dbService: DatabaseService) {
    this.dbService = dbService;
  }

  findById(id: number): any {
    return this.dbService.query(`SELECT * FROM users WHERE id = ${id}`);
  }
}

// Register services
serviceContainer.registerService(
  'database_service',
  DatabaseService,
  [parameter('database')]
);

serviceContainer.registerService(
  'user_repository',
  UserRepository,
  [instanceOf(DatabaseService)]
);
```

### `register(definition: ServiceDefinition)`

Registers the service described by a definition created with [`defineService`](#defineservicename-string-constructor-class-dependencies-dependency). This is what happens to every definition a module lists in its `provides` property; call it yourself only from a module that does not extend `AbstractLifeCycleAwareModule`.

```ts
serviceContainer.register(defineService('user_repository', UserRepository, [instanceOf(DatabaseService)]));
```

### `addService(name: string, service: object)`

Registers an already instantiated service with the container.

#### Parameters:

- **name** (`string`): A unique identifier for your service
- **service** (`object`): The service instance

#### Example:

```ts
import { LoggerService } from './LoggerService.js';

// Create a service instance manually
const logger = new LoggerService('debug');

// Add the existing instance to the container
serviceContainer.addService('logger', logger);
```


### `setParameter(name: string, value: string|boolean|number|object|array)`

Sets a parameter value in the container.

#### Parameters:

- **name** (`string`): A unique parameter name
- **value** (`string|boolean|number|object|array`): The parameter value

#### Example:

```ts
// Set various parameter types
serviceContainer.setParameter('api_key', 'abc123xyz');
serviceContainer.setParameter('debug_mode', true);
serviceContainer.setParameter('timeout', 30000);
serviceContainer.setParameter('allowed_origins', ['localhost', 'example.com']);
serviceContainer.setParameter('database', {
  host: 'localhost',
  port: 5432,
  credentials: {
    username: 'admin',
    password: 'secure_password'
  }
});
```

### `getService(name: string)`

Retrieves a service by its name.

#### Parameters:

- **name** (`string`): The service name

#### JavaScript Example:

```js
// Get the user repository service
const userRepository = serviceContainer.getService('user_repository');

// Use the service
const user = userRepository.findById(42);
```

#### TypeScript Example:

```ts
// The type comes from the name: no type argument
const eventManager = serviceContainer.getService('event_manager'); // EventManager

// Does not compile: no installed module provides a service of that name
serviceContainer.getService('event_manger');
```

Only the names of the [`ServiceRegistry`](#typed-names) are accepted. A service that is not in it, such as one your application declares with `@Service`, is looked up by its class with `getInstanceOf`.

### `getInstanceOf(ctor: Class)`

Finds and returns a service that is an instance of the specified constructor.

#### Parameters:

- **ctor** (`Class`): A class to match, which can be abstract

#### JavaScript Example:

```js
import { Repository } from './Repository.js';

// Get the first service that extends Repository
const repository = serviceContainer.getInstanceOf(Repository);
```

#### TypeScript Example:

```ts
import { Repository } from './Repository.js';

// Get the first service that extends Repository
// The type is inferred: repository is a Repository
const repository = serviceContainer.getInstanceOf(Repository);
```

### `getAllInstancesOf(ctor: Class)`

Returns all services that are instances of the specified constructor.

#### Parameters:

- **ctor** (`Class`): A class to match, which can be abstract

#### JavaScript Example:

```js
import { Repository } from './Repository.js';

// Get all services that extend Repository
const repositories = serviceContainer.getAllInstancesOf(Repository);

// Use them
repositories.forEach(repo => {
  console.log(repo.constructor.name);
});
```

#### TypeScript Example:

```ts
import { Repository } from './Repository.js';

// Get all services that extend Repository
// The type is inferred: repositories is a Repository[]
const repositories = serviceContainer.getAllInstancesOf(Repository);

// Use them
repositories.forEach(repo => {
  console.log(repo.constructor.name);
});
```

### `getParameter(path: string)`

Retrieves a parameter value by path, or by [definition](#by-definition). In TypeScript, the value is [typed](#typed-parameters).

#### Parameters:

- **path** (`string`): Path to the parameter value

#### JavaScript Example:

```js
// Get a simple parameter
const apiKey = serviceContainer.getParameter('api_key');

// Get a nested parameter
const dbUsername = serviceContainer.getParameter('database.credentials.username');

// Get an array item
const firstAllowedOrigin = serviceContainer.getParameter('allowed_origins[0]');
```

#### TypeScript Example:

```ts
// A parameter declared in the ParameterRegistry is typed
const environment = serviceContainer.getParameter('environment'); // string

// A parameter that is not declared needs its type given explicitly
const apiKey = serviceContainer.getParameter<string>('api_key');

// Get a nested parameter
const dbUsername = serviceContainer.getParameter<string>('database.credentials.username');

// Get an array item
const firstAllowedOrigin = serviceContainer.getParameter<string>('allowed_origins[0]');
```

### `getDependency(dependency: Dependency)`

Resolves and returns a dependency.

#### Parameters:

- **dependency** (`Dependency`): A dependency specification

#### JavaScript Example:

```js
import { service, parameter, instanceOf, allInstancesOf } from '@alliage/di';
import { Repository } from './Repository.js';

// Get different kinds of dependencies
const logger = serviceContainer.getDependency(service('logger'));
const apiKey = serviceContainer.getDependency(parameter('api_key'));
const repository = serviceContainer.getDependency(instanceOf(Repository));
const allRepositories = serviceContainer.getDependency(allInstancesOf(Repository));
```

#### TypeScript Example:

```ts
import { service, parameter, instanceOf, allInstancesOf } from '@alliage/di';
import { Repository } from './Repository.js';

// Get different kinds of dependencies with type information
const eventManager = serviceContainer.getDependency(service('event_manager'));
const apiKey = serviceContainer.getDependency<string>(parameter('api_key'));
// instanceOf() and allInstancesOf() carry their type: no type argument needed
const repository = serviceContainer.getDependency(instanceOf(Repository));
const allRepositories = serviceContainer.getDependency(allInstancesOf(Repository));
```

### `freeze()`

Freezes the service container, preventing further modifications to registered services and parameters.

#### Example:

```ts
// Register all services and parameters
// ...

// Freeze the container to prevent further modifications
serviceContainer.freeze();

// This would throw an error:
// serviceContainer.registerService('new_service', NewService, []);
```

## Dependency Types

The `@alliage/di` module provides different types of dependencies that can be injected into your services.

### `service(name: string)`

Creates a dependency reference to a service by name. In TypeScript the name must be one of the [`ServiceRegistry`](#typed-names), and the dependency carries the type of the service: `service('event_manager')` is a `ServiceDependency<EventManager>`. For a service that is not in the registry, use `instanceOf()`.

### `instanceOf(constructor: Class)`

Creates a dependency reference to a service by constructor type. It will match any service instance or subclass of the specified constructor, which can be an abstract class.

### `allInstancesOf(constructor: Class)`

Similar to `instanceOf`, but retrieves all matching services as an array.

### `parameter(path: string | (parameters: ParameterRegistry) => any)`

Creates a dependency reference to a parameter by path or using a custom getter function.

The path can be either:
- A string path like `'database.credentials.username'`
- A function that receives all parameters and returns the desired value

`parameter(definition)` and `parameter(definition, select)` do the same from a [parameter definition](#by-definition).

### `derived(source: Dependency, derive: (source) => any)`

Creates a dependency whose value is computed from another dependency, **each time it is injected**. The source is resolved as usual (a service is still built once), then `derive` is called with it: every service listing the dependency receives its own result.

```ts
import { derived, instanceOf } from '@alliage/di';

// Each repository gets its own client, out of the one pool
serviceContainer.registerService('user_repository', UserRepository, [
  derived(instanceOf(ConnectionPool), (pool) => pool.getClient('users')),
]);
```

The argument of `derive` is typed from the source, and the dependency from what `derive` returns. Use it when a shared service must hand each of its consumers something made for it; for everything else, inject the service itself.

### `defineService(name: string, constructor: Class, dependencies: Dependency[])`

Describes a service as one value: its name, its class and its dependencies, which are checked against the constructor exactly as [`registerService`](#registerservicename-string-constructor-constructor-dependencies-dependency) checks them. A module lists its definitions in its `provides` property:

```ts
import { AbstractLifeCycleAwareModule, EventManager } from '@alliage/lifecycle';
import { defineService, instanceOf } from '@alliage/di';

import { DatabaseService } from './database-service.js';

export default class DatabaseModule extends AbstractLifeCycleAwareModule {
  provides = [defineService('database_service', DatabaseService, [instanceOf(EventManager)])];
}
```

The base class registers them, and the list is the only place where the name, the class and the dependencies of the service are written: the applications that install the module get `'database_service'` typed as `DatabaseService` from it (see [Typed names](#typed-names)).

### Types

Every descriptor is a `Dependency<T>`, where `T` is the type of the value that will be injected. `Class<T>` is any class, abstract or not, whose instances are `T`. Two helper types are exported for code that builds lists of dependencies:

- `DepsFor<ConstructorParameters<typeof MyService>>`: the list a constructor requires
- `Injected<Dependencies>`: the values a list injects

## Branches

A service is a single instance, shared by everything that runs: two requests handled at the same time use the same object. What must differ between them is kept in a `BranchState`, a value that follows the execution instead of the object holding it.

```ts
import { BranchState, fork } from '@alliage/di';

export class CurrentUser {
  private user = new BranchState<string | undefined>(undefined);

  set(user: string) {
    this.user.set(user);
  }

  get() {
    return this.user.get();
  }
}
```

```ts
await Promise.all([
  fork(async () => {
    currentUser.set('ada');
    await handle(); // every service called from here reads 'ada'
  }),
  fork(async () => {
    currentUser.set('linus');
    await handle(); // …and from here, 'linus'
  }),
]);

currentUser.get(); // undefined: nothing was set outside the branches
```

### `fork(callback: () => R): R`

Runs `callback` in a new branch and returns what it returns. The branch covers everything the callback starts, through every `await`, timer and callback. It starts with the values of the branch it is forked from, and what is set inside never reaches that branch or the ones running beside it.

### `new BranchState(initialValue)`

- `get()` returns the value of the current branch.
- `set(value)` replaces it for the current branch and the branches forked from it afterwards. Outside any branch, it replaces the value for the whole process.

Things to know:

- Give `set` a new value rather than changing the current one in place: a branch shares its values with its forks until one of them sets its own.
- A callback that was registered outside a branch (an event listener added at startup, for example) runs outside it, whoever triggers it.
- The value travels implicitly. When a function argument does the job, prefer it; a branch is for what would otherwise have to be passed through every call.

## Typed names

`ServiceRegistry` and `ParameterRegistry` are two interfaces that map the names an application can use to their types. `service(name)` and `getService(name)` only accept the names of the first one and take their type from it.

Nobody writes into them by hand. Each time a module is installed, `@alliage/module-installer` writes an `alliage-modules.d.ts` file next to `alliage-modules.json`, which fills the registries with what every registered module lists in its `provides` property:

```ts
// alliage-modules.d.ts (generated, commit it)
import type { ParametersOf, ServicesOf } from '@alliage/di';
import type Module0 from '@alliage/lifecycle';
import type Module1 from '@alliage/webserver';

declare module '@alliage/di' {
  interface ServiceRegistry extends ServicesOf<Module0>, ServicesOf<Module1> {}
  interface ParameterRegistry extends ParametersOf<Module0>, ParametersOf<Module1> {}
}
```

So the names depend on the modules registered in the project, not on what a file happens to import:

```ts
service('event_manager'); // ServiceDependency<EventManager>
serviceContainer.getService('web-process'); // WebProcess
service('event_manger'); // compile error
```

Things to know:

- **The file must be part of your TypeScript project.** The `tsconfig.json` copied by `@alliage/typescript` includes it; in an older project add `"alliage-modules.d.ts"` to `include`. Without it, no service name compiles.
- **Inside a module the registry is empty** (it only holds `service_container`): a module does not know which other modules an application registers. Refer to a service by its class there: `instanceOf(EventManager)`, `getInstanceOf(EventManager)`.
- **The services of your application are in the registry too**, through a second generated file. In the development environment, `@alliage/service-loader` writes `alliage-services.d.ts` next to your services (in `src`), with the name and the class of each `@Service`: `service('message_factory')` and `getService('message_factory')` are checked and typed like the names of the modules. Restart the application (which `--watch` does by itself) or build it after adding a service, and commit the file ([details](../service-loader#typed-names-for-your-services)).
- **Parameter names follow the same rules.** The configuration of every installed module is in the `ParameterRegistry` (`parameter('webserver.port')`), and a name that is not is a compile error. The content of `config/parameters.yaml` is free-form, so every `parameters.…` path compiles; [describe it](../parameters-loader#typing-your-parameters) to get its types. A parameter you set yourself with `setParameter()` is declared like a service, in `interface ParameterRegistry`.
- **A module of your application, registered by a path, is in `alliage-modules.d.ts` like the others** once `alliage-scripts install` has rewritten the file. One rule comes with it: in its own `provides`, such a module gives its dependencies by class (`instanceOf(EventManager)`) or by definition (`parameter(config)`), never by name. A name there makes the registry depend on itself: TypeScript reports `TS7022` on `provides`, and no service name of the project compiles until it is fixed.
- What a module registers imperatively in `registerServices()` is not in the generated files. To use such a service by name, declare it yourself in any source file:

  ```ts
  declare module '@alliage/di' {
    interface ServiceRegistry {
      message_factory: MessageFactory;
    }
  }
  ```
- The registry is the same for every environment: a service of a development-only module is accepted in code that runs in production.

### Typed parameters

In TypeScript, a parameter can carry its type in two ways.

#### By definition

A `ParameterDefinition<T>` is a value that names a parameter and tells the compiler its type. `defineConfig()` of [`@alliage/config-loader`](../config-loader#defining-the-configuration-once) returns one for a configuration file.

```ts
import { config } from './config.js'; // defineConfig('database', schema)

parameter(config);                               // ParameterDependency<{ host: string; port: number }>
parameter(config, (database) => database.port);  // ParameterDependency<number>
serviceContainer.getParameter(config).host;      // string
parameter(config, (database) => database.prot);  // compile error
```

#### By name

`ParameterRegistry` is an interface that maps parameter names to their types. A path that starts with a name it declares is typed, nested values included:

```ts
parameter('environment');                        // ParameterDependency<string>
serviceContainer.getParameter('environment');    // string
parameter('environment.name');                   // compile error: no such path
```

On its own it only declares `environment`. In an application, the generated `alliage-modules.d.ts` adds the configuration of every installed module (see [Typed names](#typed-names)), so `parameter('webserver.port')` is a number. A name it does not declare is a compile error: pass the type yourself (`getParameter<string>('api_key')`), declare the name, or use the getter form. `ParameterValue<'some.path'>` gives the type of a path.

In both forms, optional values lose their `undefined`: reading a parameter that is not set throws an `UnknownParameterError` instead of returning.

## Complete Example

Here's how to use the dependency injection module in a complete example:

### JavaScript Example

```js
import { AbstractModule } from '@alliage/framework';
import { service, parameter, instanceOf } from '@alliage/di';

// Define services
class ConfigService {
  constructor(environment) {
    this.environment = environment;
    this.config = this.loadConfig(environment);
  }

  loadConfig(env) {
    // Load configuration based on environment
    return {
      database: {
        host: env === 'production' ? 'prod-db.example.com' : 'localhost',
        port: 5432
      }
    };
  }

  get(path) {
    // Get configuration value by path
    return path.split('.').reduce((obj, key) => obj[key], this.config);
  }
}

class DatabaseService {
  constructor(configService) {
    this.config = configService;
    // Initialize DB connection using config
  }

  query(sql) {
    // Execute query
    console.log(`Running query on ${this.config.get('database.host')}`);
  }
}

export default class MyModule extends AbstractModule {
  getKernelEventHandlers() {
    return {
      init: this.onInit,
    };
  }

  onInit = async (args, env, container) => {
    const serviceContainer = container.get('service_container');
    
    // Register services
    serviceContainer.registerService(
      'config_service',
      ConfigService,
      [parameter('environment')]
    );
    
    serviceContainer.registerService(
      'database_service',
      DatabaseService,
      [service('config_service')]
    );
    
    // Use services
    const dbService = serviceContainer.getService('database_service');
    dbService.query('SELECT * FROM users');
    
    // Freeze the container
    serviceContainer.freeze();
  };
}
```

### TypeScript Example

```ts
import { AbstractModule, Arguments, PrimitiveContainer } from '@alliage/framework';
import { ServiceContainer, service, parameter, instanceOf } from '@alliage/di';

// Define services with types
class ConfigService {
  private environment: string;
  private config: Record<string, any>;

  constructor(environment: string) {
    this.environment = environment;
    this.config = this.loadConfig(environment);
  }

  private loadConfig(env: string): Record<string, any> {
    // Load configuration based on environment
    return {
      database: {
        host: env === 'production' ? 'prod-db.example.com' : 'localhost',
        port: 5432
      }
    };
  }

  get(path: string): any {
    // Get configuration value by path
    return path.split('.').reduce((obj, key) => obj[key], this.config);
  }
}

class DatabaseService {
  private config: ConfigService;

  constructor(configService: ConfigService) {
    this.config = configService;
    // Initialize DB connection using config
  }

  query(sql: string): void {
    // Execute query
    console.log(`Running query on ${this.config.get('database.host')}`);
  }
}

export default class MyModule extends AbstractModule {
  public getKernelEventHandlers() {
    return {
      init: this.onInit,
    };
  }

  onInit = async (args: Arguments, env: string, container: PrimitiveContainer) => {
    const serviceContainer = container.get('service_container') as ServiceContainer;
    
    // Register services
    serviceContainer.registerService(
      'config_service',
      ConfigService,
      [parameter('environment')]
    );
    
    serviceContainer.registerService(
      'database_service',
      DatabaseService,
      [instanceOf(ConfigService)]
    );
    
    // Use services
    const dbService = serviceContainer.getInstanceOf(DatabaseService);
    dbService.query('SELECT * FROM users');
    
    // Freeze the container
    serviceContainer.freeze();
  };
}
```