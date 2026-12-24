---
sidebar_position: 11
title: 'Production & customization'
---

# Production and customization

Learn how to build your API for production, understand the build system, and customize your OpenAPI documentation.

:::info[The concept behind this step]
[Environments and the build](../concepts/environments-and-build.md) explains the `production` environment, the build tasks and the difference between `src/` and `dist/`.
:::

## Building for production

When you're ready to deploy your API, Alliage provides a comprehensive build system that prepares your application for production environments.

### Build your application

Use the build command to compile and optimize your application:

```bash
yarn alliage:build
```

This command runs the tasks of `config/builder.yaml`. With the default configuration, it compiles your TypeScript sources into JavaScript, in the `dist/` directory, which is what the production environment runs.

### Understanding the build configuration

The build process is controlled by the `config/builder.yaml` file, which defines a list of tasks to be executed:

```yaml title="config/builder.yaml"
tasks:
  - name: typescript
    description: Compile TypeScript code
    params:
      projectPath: './tsconfig.json'
```

This configuration runs one task:
- **`typescript`**: Compiles your TypeScript code into JavaScript using the settings in `tsconfig.json`.

Nothing has to be generated for the REST API itself: the contracts are part of your code, so the compiled application knows how to validate requests and how to document itself.

### Adding custom build tasks

You can add custom steps to your build process using the `shell` task. For example, the following task creates a compressed `tar` archive of the project after the build is complete:

```yaml title="config/builder.yaml"
tasks:
  - name: typescript
    description: Compile TypeScript code
    params:
      projectPath: './tsconfig.json'
  - name: shell
    description: Create a deployment archive
    params:
      cmd: tar -czf deployment.tar.gz dist/ config/ package.json alliage-modules.json
```

## Getting your OpenAPI schema

Alliage provides multiple ways to access your API's OpenAPI schema:

### Method 1: Live endpoint (development)

During development, access the live schema via HTTP:

```bash
# Get the complete OpenAPI schema
curl http://localhost:8080/api/specs/schema.json

# Save schema to file
curl http://localhost:8080/api/specs/schema.json > openapi-schema.json

# View in browser with interactive UI
open http://localhost:8080/api/specs
```

This endpoint provides:
- **Live schema** reflecting current code state
- **Real-time updates** as you modify your contracts

### Method 2: Command-line export

For production builds and CI/CD pipelines, use the dump command:

```bash
# Export schema to stdout
yarn alliage:run:dev rest:dump-schema

# Save to specific file
yarn alliage:run:dev rest:dump-schema > api-schema.json

# Generate multiple formats
yarn alliage:run:dev rest:dump-schema > openapi.json
npx swagger-codegen generate -i openapi.json -l typescript-axios -o ./sdk
```

### Using the schema in CI/CD

```yaml title=".github/workflows/api-docs.yml"
name: Generate API Documentation

on:
  push:
    branches: [main]

jobs:
  docs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '18'
          
      - name: Install dependencies
        run: yarn install
        
      - name: Generate OpenAPI schema
        run: yarn alliage:run:dev rest:dump-schema > openapi.json
        
      - name: Generate SDK
        run: npx swagger-codegen generate -i openapi.json -l typescript-axios -o ./client-sdk
        
      - name: Deploy documentation
        run: |
          npx redoc-cli build openapi.json --output docs/index.html
          aws s3 sync docs/ s3://api-docs-bucket/
```

## Customizing OpenAPI documentation

Enhance your API documentation by customizing the OpenAPI specification:

### Basic configuration

Update `config/rest-api-openapi-specs.yaml` to customize your API documentation:

```yaml title="config/rest-api-openapi-specs.yaml"
# OpenAPI specification customization
info:
  title: "Meal Pairing API"
  description: |
    An intelligent API that suggests cocktail pairings for meals based on 
    cuisine type, ingredients, and flavor profiles.
    
    ## Features
    - Smart meal-to-cocktail pairing algorithm
    - Real-time data from TheMealDB and TheCocktailDB
    - Type-safe validation with clear error messages
    - Comprehensive testing coverage
    
  version: "1.0.0"
  contact:
    name: "API Support"
    url: "https://example.com/support"
    email: "support@example.com"
  license:
    name: "MIT"
    url: "https://opensource.org/licenses/MIT"

# Server configuration
servers:
  - url: "http://localhost:8080"
    description: "Development server"
  - url: "https://api.example.com"
    description: "Production server"
  - url: "https://staging-api.example.com"
    description: "Staging server"

# External documentation
externalDocs:
  description: "Complete API Documentation"
  url: "https://docs.example.com/meal-pairing-api"
```

## Next steps

Now that you've learned how to build and customize your API, let's wrap things up.

**[Conclusion →](/docs/tutorial-rest-api/conclusion)**
