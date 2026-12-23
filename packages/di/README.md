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

`instanceOf()` and `allInstancesOf()` know the type they resolve to. `service()` and `parameter()` do not, and are accepted for any parameter: only their position is checked.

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
import { service } from '@alliage/di';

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
  [service('config_service')]
);

serviceContainer.registerService(
  'user_repository',
  UserRepository,
  [service('database_service')]
);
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
// Get the user repository service with type information
const userRepository = serviceContainer.getService<UserRepository>('user_repository');

// Use the service
const user = userRepository.findById(42);
```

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

// A parameter that is not declared is typed `any`; give its type explicitly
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
import { LoggerService } from './LoggerService.js';

// Get different kinds of dependencies with type information
const logger = serviceContainer.getDependency<LoggerService>(service('logger'));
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

Creates a dependency reference to a service by name.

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

### Types

Every descriptor is a `Dependency<T>`, where `T` is the type of the value that will be injected. `Class<T>` is any class, abstract or not, whose instances are `T`. Two helper types are exported for code that builds lists of dependencies:

- `DepsFor<ConstructorParameters<typeof MyService>>`: the list a constructor requires
- `Injected<Dependencies>`: the values a list injects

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

`environment` is the only name it declares for now. A name it does not declare stays usable and is typed `any`, so pass the type yourself (`getParameter<string>('api_key')`) or let the constructor of your service give it. `ParameterValue<'some.path'>` gives the type of a path.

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
      [service('config_service')]
    );
    
    // Use services
    const dbService = serviceContainer.getService<DatabaseService>('database_service');
    dbService.query('SELECT * FROM users');
    
    // Freeze the container
    serviceContainer.freeze();
  };
}
```