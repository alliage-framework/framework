---
sidebar_position: 3
---

# Adding configuration management

In this section, we'll add configuration capabilities to our module. This will allow users to customize MongoDB connection settings in their Alliage applications.

:::info[The concept behind this step]
[Configuration](../concepts/configuration.md) shows the same mechanism from the point of view of an application, and [Modules](../concepts/modules.md#adding-a-module) what happens when a module is installed.
:::

## Installing dependencies

First, let's install the required dependencies:

```bash
npm install --save-dev @alliage/config-loader
npm install zod
```

Update your `package.json` to include `@alliage/config-loader` as a peer dependency:

```json
{
  // ... other fields ...
  "peerDependencies": {
    "@alliage/di": "^x.y.z",
    "@alliage/framework": "^x.y.z",
    "@alliage/lifecycle": "^x.y.z",
    "@alliage/config-loader": "^x.y.z"
  }
}
```

## Creating the configuration schema

Create `src/config.ts` to define the configuration schema:

```typescript
import { defineConfig } from "@alliage/config-loader";
import { z } from "zod";

// Name of the configuration file
export const CONFIG_NAME = "mongodb";

// Zod schema for MongoDB configuration.
// "strictObject" rejects the properties that are not listed here.
export const schema = z.strictObject({
  host: z.string(),
  port: z.number(),
  username: z.string(),
  password: z.string(),
  database: z.string(),
});

// The configuration itself: its file name, its schema and its type
export const config = defineConfig(CONFIG_NAME, schema);

// TypeScript type inferred from the schema
export type Config = z.infer<typeof schema>;
```

`defineConfig` returns a value that stands for the configuration. The module uses it to load the file, and later to read the configuration with the type the schema produces, so the schema is the only place where the configuration is described.

## Updating the module

Update `src/index.ts` to load and validate the configuration:

```typescript
import { AbstractLifeCycleAwareModule } from "@alliage/lifecycle";
import { ServiceContainer } from "@alliage/di";
import { config } from "./config.js";

export default class MongoDBModule extends AbstractLifeCycleAwareModule {
  // What the module brings: listing the configuration loads and validates its file
  provides = [config];

  registerServices(container: ServiceContainer) {
    // We'll add services in the next section
  }
}

export * from "./config.js";
```

## Adding default configuration

Create a `base-files` directory and add a default configuration file:

```bash
mkdir base-files
```

Create `base-files/config.yaml` with default values:

```yaml
# yaml-language-server: $schema=../node_modules/mongodb-module/dist/schemas/mongodb.json
host: $(MONGODB_HOST?localhost)
port: $(MONGODB_PORT?27017)
username: $(MONGODB_USERNAME?admin)
password: $(MONGODB_PASSWORD?admin)
database: $(MONGODB_DATABASE?test)
```

This configuration uses Alliage's variable substitution syntax `$(ENV_VAR?default_value)` to allow easy configuration through environment variables.

The first line points editors to the JSON Schema of the file, which gives autocompletion and error highlighting to whoever edits `config/mongodb.yaml` in an application. You don't write that schema: `alliage-config-schemas`, a command provided by `@alliage/config-loader`, generates it from the Zod schema of every configuration your module exports. Run it at the end of the `build` script of your `package.json`:

```json
{
  "scripts": {
    "build": "tsc -p tsconfig.json && alliage-config-schemas"
  }
}
```

## Understanding the alliageManifest

The `alliageManifest` section in `package.json` is a crucial part of any Alliage module. It tells the Alliage framework how to handle your module during installation and runtime. Let's break down each part:

```json
{
  "alliageManifest": {
    "type": "module",
    "dependencies": [
      "@alliage/di",
      "@alliage/lifecycle",
      "@alliage/config-loader"
    ],
    "installationProcedures": {
      "copyFiles": [
        ["base-files/config.yaml", "config/mongodb.yaml"]
      ]
    }
  }
}
```

### The manifest structure

1. **`type: "module"`**
   - This indicates that your package is an Alliage module
   - It helps Alliage identify and properly load your module in the application

2. **`dependencies`**
   - Lists other Alliage modules that your module depends on
   - These modules must be loaded before your module
   - In our case:
     - `@alliage/di`: For dependency injection capabilities
     - `@alliage/lifecycle`: For lifecycle event handling
     - `@alliage/config-loader`: For configuration management
   - A module goes in this list as soon as yours uses its services, listens to its events or needs its configuration loaded. We will add one more in the next section.
   - Each of them is also one of your `peerDependencies`, as set above: the installer warns when the manifest names a module the package does not declare.

3. **`installationProcedures`**
   - Defines actions to perform when your module is installed
   - The `copyFiles` array lists the files to copy into the user's project, as `[from, to]` pairs
   - Files are copied from your module's package to the user's project structure
   - In our example:
     - `base-files/config.yaml` → `config/mongodb.yaml`: Provides default configuration
     - This ensures users have a working configuration file after installation

### Why this matters

When a user installs your module using npm, Alliage will:
1. Update the `alliage-modules.json` automatically
2. Copy the configuration file to the user's project
3. Make the module ready to use with minimal manual setup

Now our module can load and validate configuration from YAML files. In the next section, we'll create the MongoDB service that will use this configuration. 