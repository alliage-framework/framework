---
sidebar_position: 2
title: 'Project setup'
---

# Setup and project structure

Initialize your Alliage REST API project and understand the generated architecture.

:::info[The concept behind this step]
[Web applications](../concepts/web.md) explains the three modules behind this template: the web server, its Express adapter and the REST layer.
:::

## Create your project

Start by generating a new Alliage REST API project using the CLI:

```bash
npx @alliage/create-app-cli@beta rest my-meal-api
cd my-meal-api
```

This creates a complete project structure optimized for REST API development.

## Understanding the project structure

The Alliage CLI generates a comprehensive project with everything you need:

```
my-meal-api/
├── .gitignore                       # Git ignore patterns
├── .scripts/install.js              # Installation script
├── alliage-modules.json             # Module configuration
├── config/                          # Configuration files
│   ├── builder.yaml                 # Build configuration
│   ├── logger.yaml                  # Logging configuration
│   ├── parameters.yaml              # Application parameters
│   ├── rest-api-openapi-specs.yaml # OpenAPI specification config
│   ├── rest-api.yaml               # REST API configuration
│   ├── services.yaml               # Service registration
│   ├── webserver-express.yaml     # Express adapter config
│   └── webserver.yaml             # Webserver configuration
├── integration-tests/              # Integration test setup
├── package.json                    # Dependencies and scripts
├── src/
│   ├── contracts/                 # The contracts of your endpoints
│   │   └── hello.ts               # Sample contract
│   └── controllers/               # Your API controllers
│       ├── __tests__/main.test.ts # Unit tests
│       └── main.ts                # Sample controller
├── tsconfig.json                  # TypeScript configuration
└── vitest.config.ts              # Test configuration
```

## Key architecture concepts

### Contracts: what your endpoints look like

Every endpoint starts with a **contract**: a declaration of its route, of what it accepts and of what it returns, written with [Zod](https://zod.dev) schemas. Here's the generated sample contract:

```typescript title="src/contracts/hello.ts"
import { defineContract } from "@alliage/rest-api";
import { z } from "zod";

export const sayHello = defineContract({
  method: "GET",
  path: "/api/hello/:name",
  summary: "Says hello to someone",
  params: z.object({
    name: z.string().regex(/^[a-zA-Z]+$/),
  }),
  query: z.object({
    lang: z.enum(["en", "fr"]).optional(),
  }),
  response: z.object({
    message: z.string(),
  }),
});
```

**Key concepts about contracts:**

- **Route**: `method` and `path` say which requests the endpoint answers
- **Input**: one schema for each part of the request:
  - **Route parameters** (`:name` in the URL) in `params`
  - **Query parameters** (`?lang=en`) in `query`
  - **Request body** (JSON payload) in `body`
- **Output**: `response` describes what the endpoint returns
- **Single source of truth**: Alliage validates the requests and the responses against the contract, and documents the endpoint from it

### Controllers: your API endpoints

Controllers implement the contracts. Here's what the generated sample controller looks like:

```typescript title="src/controllers/main.ts"
import { implement } from "@alliage/rest-api";
import { Service } from "@alliage/service-loader";
import { AbstractController } from "@alliage/webserver";

import { sayHello } from "../contracts/hello.js";

@Service("main_controller")
export default class MainController extends AbstractController {
  main = implement(this, sayHello, async ({ params, query }) => {
    const { lang = "en" } = query;

    return {
      message: translations[lang].message(params.name),
    };
  });
}
```

**Key concepts about Alliage controllers:**

- **Controller Class**: Extends `AbstractController`
- **Service Registration**: `@Service("main_controller")` registers the controller in the DI container
- **Contract Implementation**: `implement(this, sayHello, ...)` makes a function answer the route of the contract, as a property of the controller
- **Type-Safe Input**: the function receives the validated `params`, `query` and `body` of the request, typed from the contract without you declaring anything
- **Checked Return Value**: the function must return what the `response` of the contract declares (automatically serialized to JSON)

### Configuration system

Alliage uses YAML configuration files that support environment variables:

```yaml title="config/parameters.yaml"
# Example configuration with environment variable support
database:
  url: $(DATABASE_URL?sqlite://local.db)
  
api:
  port: $(PORT?8080)
```

### Automatic OpenAPI generation

Your contracts automatically generate OpenAPI documentation. No manual specification writing needed!

## Install dependencies

```bash
yarn install
```

## Test your setup

Start the development server:

```bash
yarn alliage:run:dev web
```

Visit these URLs to verify everything works:

- **API Endpoint**: http://localhost:8080/api/hello/John
- **OpenAPI Documentation**: http://localhost:8080/api/specs

Expected response from the API:
```json
{
  "message": "Hello, John!"
}
```

## Development features

The development setup includes:

- **🔥 Hot Reload**: Automatically restarts when you change files
- **📚 Live Documentation**: OpenAPI specs update as you modify your contracts
- **🧪 Test Suite**: Run tests with `yarn test:unit`
- **🔍 Type Checking**: Full TypeScript support with strict checking

## Project scripts

Your `package.json` includes these useful scripts:

- `alliage:run:dev [process]`: Runs your application in development mode
- `alliage:run [process]`: Runs your application in production mode
- `alliage:build`: Builds your application
- `alliage:install [package]`: Executes an Alliage module installation procedures
- `test:unit`: Runs the unit tests
- `test:integration`: Runs the integration tests

## Next steps

Now that you have a working Alliage REST API project, let's build our meal pairing functionality by creating a dedicated controller.

**[Create your first controller →](/docs/tutorial-rest-api/meal-pairing-controller)** 