---
sidebar_position: 4
---

# Creating the MongoDB service

In this section, we'll create a service that will handle MongoDB connections and provide access to collections.

:::info[The concept behind this step]
[Services and dependency injection](../concepts/services.md) explains how the container builds a service and its dependencies.
:::

## Installing MongoDB driver

First, install the official MongoDB driver:

```bash
npm install mongodb
```

## Creating the service

Create `src/mongodb-service.ts`:

```typescript
import { MongoClient } from "mongodb";
import { Config } from "./config";

export class MongoDBService {
  private client: MongoClient;

  constructor(private config: Config) {
    this.client = new MongoClient(
      `mongodb://${this.config.host}:${this.config.port}`,
      {
        auth: {
          username: this.config.username,
          password: this.config.password,
        },
      }
    );
  }

  async connect() {
    await this.client.connect();
  }

  async close() {
    await this.client.close();
  }

  getCollection(name: string) {
    return this.client.db(this.config.database).collection(name);
  }
}
```

## Choosing when to connect and disconnect

The connection must be open before the application starts working, and closed when it stops. Two events mark those moments:

- **`RUN_EVENTS.PRE_RUN`**, from `@alliage/lifecycle`, is emitted just before the `run` script does its work.
- **`PROCESS_EVENTS.POST_TERMINATE`**, from `@alliage/process-manager`, is emitted once the process that was run has been terminated, whatever the reason: it finished, it failed, or it was interrupted.

:::caution[Why not `RUN_EVENTS.POST_RUN`?]
It looks like the natural counterpart of `PRE_RUN`, but it is never reached in an application that runs processes: the process manager ends the command itself as soon as the process is terminated, so that the exit code reflects its result. `POST_TERMINATE` is the last event emitted before the program exits.
:::

Listening to an event of the process manager makes it a dependency of our module. Install it:

```bash
npm install --save-dev @alliage/process-manager
```

and declare it in your `package.json`, both as a peer dependency and in the manifest, so that it is loaded before our module:

```json
{
  // ... other fields ...
  "peerDependencies": {
    "@alliage/di": "^x.y.z",
    "@alliage/framework": "^x.y.z",
    "@alliage/lifecycle": "^x.y.z",
    "@alliage/config-loader": "^x.y.z",
    "@alliage/process-manager": "^x.y.z"
  },
  "alliageManifest": {
    "type": "module",
    "dependencies": [
      "@alliage/di",
      "@alliage/lifecycle",
      "@alliage/config-loader",
      "@alliage/process-manager"
    ],
    "installationProcedures": {
      "copyFiles": [
        ["base-files/config.yaml", "config/mongodb.yaml"]
      ]
    }
  }
}
```

## Integrating the service

Update `src/index.ts` to register the service and manage its lifecycle:

```typescript
import { AbstractLifeCycleAwareModule, RUN_EVENTS, LifeCycleRunEvent } from "@alliage/lifecycle";
import { defineService, parameter } from "@alliage/di";
import { PROCESS_EVENTS } from "@alliage/process-manager";
import { config } from "./config.js";
import { MongoDBService } from "./mongodb-service.js";

export default class MongoDBModule extends AbstractLifeCycleAwareModule {
  private mongodbService?: MongoDBService;

  // The MongoDB service and its configuration: the module registers what is listed here
  provides = [
    config,
    defineService("mongodb-service", MongoDBService, [parameter(config)]),
  ];

  getEventHandlers() {
    return {
      [RUN_EVENTS.PRE_RUN]: this.handlePreRun,
      [PROCESS_EVENTS.POST_TERMINATE]: this.handlePostTerminate,
    };
  }

  // Connect to MongoDB when the application starts
  handlePreRun = async (event: LifeCycleRunEvent) => {
    this.mongodbService = event.getServiceContainer().getInstanceOf(MongoDBService);
    await this.mongodbService.connect();
  };

  // Close the connection when the process has been terminated
  handlePostTerminate = async () => {
    await this.mongodbService?.close();
  };
}

export * from "./config.js";
export * from "./mongodb-service.js";
```

The handlers are arrow-function properties so that `this` is still the module when the event manager calls them. The module keeps the service it connected: the event of the process manager describes the process, and does not carry the service container.

## Using the service

Now other modules can use the MongoDB service by injecting it into their services or processes. Here's an example:

```typescript
import { instanceOf } from "@alliage/di";
import { Service } from "@alliage/service-loader";
import { MongoDBService } from "mongodb-module";

@Service('my_service', [instanceOf(MongoDBService)])
export class MyService {
  constructor(private readonly mongodbService: MongoDBService) {}

  async findDocuments() {
    const collection = this.mongodbService.getCollection('my_collection');
    return collection.find({}).toArray();
  }
}
```

The service can also be injected by its name. Because the module lists it in `provides`, installing the module in an application adds it to the generated `alliage-modules.d.ts`, and `service("mongodb-service")` and `getService("mongodb-service")` are typed as `MongoDBService` there, without repeating the type:

```typescript
import { service } from "@alliage/di";
import { Service } from "@alliage/service-loader";
import type { MongoDBService } from "mongodb-module";

@Service('my_service', [service("mongodb-service")])
export class MyService {
  constructor(private readonly mongodbService: MongoDBService) {}
}
```

In the next section, we'll add integration tests to ensure our module works correctly. 