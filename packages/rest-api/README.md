# Alliage REST API

This module turns Alliage Webserver controllers into a REST API. Each endpoint is declared once as a **contract** — its route, what it accepts, what it returns — and implemented in a controller. The module validates the requests and the responses against the contracts and generates the OpenAPI specification from them.

## What you can achieve (key features)

- Contract-first endpoints: one declaration, written with [Zod](https://zod.dev) schemas, drives the routing, the validation and the documentation.
- Type-safe controllers: an action receives the validated input of its contract and must return what the contract declares.
- Typed integration tests: the contracts give [@alliage/webserver-sandbox](../webserver-sandbox) a method for each endpoint, so that a test cannot send what an endpoint does not accept.
- Contracts shared with a frontend: a contract written with [oRPC](https://orpc.dev), in a package that knows nothing of Alliage, is implemented like any other.
- Built-in validation for path parameters, query strings, request bodies and response bodies.
- OpenAPI specification and Swagger UI generated from the contracts.
- Customizable CORS policy.
- A command dumping the OpenAPI specification.
- Fine-grained configuration options and events.

## Foundational dependencies

This module builds upon several other Alliage packages:

- `@alliage/webserver`: For handling HTTP requests and responses, and defining controllers.
- `@alliage/config-loader`: For loading module configurations.
- `@alliage/service-loader`: For service registration and dependency injection.
- `@alliage/process-manager`: For the `rest:dump-schema` command.
- `@alliage/logger`: For telling what the API does and why a request failed.

It also needs [`zod`](https://zod.dev) (version 4), with which the contracts are written. It is a peer dependency: install it in your application.

## Getting started: Installation and registration

Let's get your project set up to use `@alliage/rest-api`.

### Installation

Add the module to your project using your preferred package manager:

```bash
yarn add @alliage/rest-api zod
```

Or with npm:

```bash
npm install @alliage/rest-api zod
```

### Registration

To integrate the module and its dependencies into your Alliage application, run the following command at the root of your project:

```bash
npx alliage-scripts install @alliage/rest-api
```

This command handles the necessary setup to make the module available within your application's lifecycle.

## Building your first API endpoint: A step-by-step guide

An endpoint is made of two things: a **contract** that describes it and an **action** — a method of a controller — that implements it.

### 1. Declare a contract

A contract is a plain declaration made with `defineContract`. Put it wherever you like; a `src/contracts` folder keeps them apart from the code that implements them.

```typescript
// src/contracts/greet.ts
import { defineContract } from "@alliage/rest-api";
import { z } from "zod";

export const greet = defineContract({
  method: "POST",
  path: "/api/greet/:name",
  summary: "Greets someone",
  params: z.object({
    name: z.string().regex(/^[a-zA-Z]+$/).describe("The name of the person to greet."),
  }),
  query: z.object({
    language: z.enum(["fr", "en"]).default("en"),
  }),
  body: z.object({
    age: z.number().min(0).describe("The age of the user."),
  }),
  response: z.object({
    message: z.string(),
  }),
});
```

The path uses the syntax of `@alliage/webserver`: dynamic segments are denoted with a colon (`:name`).

### 2. Implement it in a controller

A controller extends `AbstractController` from `@alliage/webserver` and is registered as a service, so that it can have dependencies. An **action** is a property of the controller: a function given to `implement` with its contract. There is no `@Get()` or `@Post()` to add, the route comes from the contract.

```typescript
// src/controllers/greet-controller.ts
import { implement } from "@alliage/rest-api";
import { Service } from "@alliage/service-loader";
import { AbstractController } from "@alliage/webserver";

import { greet } from "../contracts/greet.js";

@Service("greet_controller")
export default class GreetController extends AbstractController {
  greet = implement(this, greet, async ({ params, query, body }) => {
    if (query.language === "fr") {
      return { message: `Bonjour ${params.name}, vous avez ${body.age} ans.` };
    }
    return { message: `Hello ${params.name}, you are ${body.age} years old.` };
  });
}
```

`implement(this, contract, action)` takes the controller the action belongs to, the contract, and the action itself. **The action declares no type**: everything comes from the contract.

- Its first argument is its **input**: the `params`, the `query` and the `body` of the request, validated and typed by the contract.
- The request and the response of `@alliage/webserver` come next (`(input, request: AbstractRequest, response: AbstractResponse)`), for what a contract does not describe: headers, cookies…
- The **returned value** becomes the body of the response. TypeScript refuses an action that does not return what its contract declares: a missing property, a wrong type, a value an enum does not have.
- Write the action as an arrow function: `this` is then the controller, with its dependencies.
- The decorators of the other modules go above the property, as they go above a method: `@Guard` of [@alliage/guard](../guard), `@Throttle` of [@alliage/throttler](../throttler), `@CacheResponse` of [@alliage/response-cache](../response-cache), and those you make with [`defineRouteMetadata`](../webserver#route-metadata).

  ```typescript
  @Guard(AuthenticatedGuard)
  @CacheResponse({ ttl: 60000 })
  greet = implement(this, greet, async ({ params }) => {
    // ...
  });
  ```

#### With a decorator

If you prefer your actions to be methods, the `@Implement` decorator does the same:

```typescript
import { ActionInput, Implement } from "@alliage/rest-api";

@Service("greet_controller")
export default class GreetController extends AbstractController {
  @Implement(greet)
  async greet({ params, query, body }: ActionInput<typeof greet>) {
    return { message: `Hello ${params.name}, you are ${body.age} years old.` };
  }
}
```

A method that does not fit its contract is refused the same way, but **TypeScript cannot type a method from its decorator**, so the method says more:

- its input is declared: `ActionInput<typeof contract>`;
- its return type is declared too when the response has an enum, a literal or a tuple — `Promise<ActionOutput<typeof contract>>` — because TypeScript infers `{ kind: "rocky" }` as `{ kind: string }` and the decorator then refuses it; so is the one of a method that only throws, `Promise<never>`.

That is all: the endpoint is routed, validated and documented.

## Contracts

`defineContract` accepts:

| Property | Description |
| --- | --- |
| `method` | HTTP method: `"GET"`, `"POST"`, `"PUT"`, `"PATCH"`, `"DELETE"`… |
| `path` | Path of the route, in the syntax of `@alliage/webserver` (`/api/users/:id`). |
| `params` | Schema of the path parameters. |
| `query` | Schema of the query string. |
| `body` | Schema of the request body. |
| `response` | Schema of the response body. |
| `status` | Status code of the successful response. Default: `200`. |
| `responseDescription` | Description of the successful response in the OpenAPI specification. |
| `errors` | Errors the action can throw, by status code (see [Errors](#errors)). |
| `summary`, `description`, `tags`, `operationId` | Fields of the OpenAPI operation. `operationId` defaults to the name of the action: the property it is assigned to, or the method. |
| `validateInput`, `validateOutput` | Set to `false` to skip the validation of the request or of the response for this action. |

Only `method` and `path` are required.

### Request validation

A request that does not match the `params`, `query` and `body` schemas of its contract is answered with a `400` status code and the list of what is wrong, by part of the request. A request that another module has already answered when its turn comes — one a guard of [@alliage/guard](../guard) refused, for example — is not validated: whoever may not send a request learns nothing about what it should hold.

```json
[
  {
    "source": "body",
    "errors": [
      {
        "code": "invalid_type",
        "expected": "number",
        "message": "Invalid input: expected number, received string",
        "path": ["age"]
      }
    ]
  }
]
```

`source` is `params`, `query` or `body`; each error has a `message`, the `path` of the invalid value inside its source, and the details the schema gives.

Things to know:

- **Path parameters and query strings are text.** The values of a request are converted to the type the contract expects, when they can be, before being validated: `z.number()` accepts `?page=2`, `z.boolean()` accepts `?active=true`. The same goes for the body, where `"2"` is accepted for a number. Arrays are written `?tags[]=a&tags[]=b` in a query string.
- **Only what the contract declares reaches the action.** Unknown properties are removed, and a part without a schema is `undefined` in the input.
- **Every parameter of the path must be declared** in `params`, as a required property: this is what OpenAPI expects, and the specification cannot be generated otherwise.
- Use `.describe()`, `.default()`, `.min()`, `.regex()`… on the schemas: they are both validated and documented.

### Response validation

When the contract has a `response` schema, what the action returns is validated against it, and only what the schema declares is sent: a property you forgot to remove (a password hash…) does not leak.

A response that does not match is the server's fault, not the client's. It is never sent: what the schema does not declare would leave with it. An `INVALID_RESPONSE` event is emitted and the client receives an error (`500` and `{ "message": "Internal error" }` by default); see [`validation`](#validation) to choose the status code and to return the validation errors.

### Errors

Throw an error made with `createHttpError(statusCode, payload)` to answer with something else than the successful response: the payload becomes the body. Declare these errors in the contract to document them:

```typescript
import { createHttpError, defineContract } from "@alliage/rest-api";

export const login = defineContract({
  method: "POST",
  path: "/api/login",
  body: z.object({ email: z.string(), password: z.string() }),
  response: z.object({ token: z.string() }),
  errors: {
    401: {
      description: "The credentials are incorrect.",
      schema: z.object({ message: z.string() }),
    },
  },
});
```

```typescript
login = implement(this, login, async ({ body }) => {
  if (body.email !== "admin@acme.com" || body.password !== "qwerty") {
    throw createHttpError(401, { message: "Wrong credentials" });
  }
  return { token: "ACCESS_TOKEN" };
});
```

Any other error is answered with a `500` status code and an `Internal error` message (with the details of the error in the `development` environment).

## Sharing contracts with a frontend: oRPC contracts

A contract made with `defineContract` lives in your Alliage application. In a monorepo where a frontend calls the API, you may prefer the contracts to live in a package of their own, which both sides import, and which must not depend on Alliage.

Write them there as [oRPC](https://orpc.dev) contracts — the package only needs `@orpc/contract` and `zod` — and convert them with `fromORPCContract` in the application:

```typescript
// packages/contracts/src/greet.ts: shared with the frontend
import { oc } from "@orpc/contract";
import { z } from "zod";

export const greet = oc
  .route({
    method: "POST",
    path: "/api/greet/{name}",
    inputStructure: "detailed",
    summary: "Greets someone",
  })
  .errors({
    FORBIDDEN: { message: "This person cannot be greeted." },
  })
  .input(
    z.object({
      params: z.object({ name: z.string() }),
      query: z.object({ language: z.enum(["fr", "en"]).default("en") }),
      body: z.object({ age: z.number().min(0) }),
    })
  )
  .output(z.object({ message: z.string() }));
```

```typescript
// src/controllers/greet-controller.ts: in the Alliage application
import { fromORPCContract, implement } from "@alliage/rest-api";
import { Service } from "@alliage/service-loader";
import { AbstractController } from "@alliage/webserver";
import { greet as greetContract } from "@acme/contracts";

@Service("greet_controller")
export default class GreetController extends AbstractController {
  greet = implement(this, fromORPCContract(greetContract), async ({ params, body }) => {
    return { message: `Hello ${params.name}, you are ${body.age} years old.` };
  });
}
```

What `fromORPCContract` returns is a contract like the ones of `defineContract`: it is typed, validated and documented the same way, and the frontend can call it with an oRPC client made from the very same declaration.

| oRPC | Contract |
| --- | --- |
| `method` of the route (`POST` when it has none) | `method` |
| `path` of the route, required: `/api/users/{id}` | `path`: `/api/users/:id` |
| `params`, `query` and `body` of the input | `params`, `query`, `body` |
| output | `response` |
| `successStatus`, `successDescription` | `status`, `responseDescription` |
| `summary`, `description`, `tags`, `operationId` | the same |
| each error | an entry of `errors` under its status — its own, or the one oRPC gives its code (`NOT_FOUND` is `404`) — with its `message` as `description` and its `data` as `schema` |

A contract that cannot be converted faithfully is refused with an error naming it, when the file of the controller is loaded:

- **The schemas must be Zod ones**, as for any contract of this module.
- **A contract with an input needs `inputStructure: "detailed"`**, and its input must be a `z.object` of `params`, `query` and `body`: this is what an action receives. `oc.$route({ inputStructure: "detailed" })` gives a builder that sets it for every contract. A `headers` schema is not supported: read the headers from the request, the second argument of the action.
- `outputStructure: "detailed"`, wildcard parameters (`{+path}`) and two errors of the same status are not supported.

The `deprecated` and `spec` options of the route are ignored. As the result is a plain object, the options oRPC has no word for are added with a spread: `{ ...fromORPCContract(greetContract), validateOutput: false }`.

**The body of an error is the payload given to `createHttpError`**, as for any contract, and not the envelope of oRPC (`{ defined, code, status, message, data }`). An oRPC client therefore gets an error with the right `status`, and the payload in `error.data.body`; give its link a `customErrorResponseBodyDecoder` to turn the payload into the typed errors of the contract.

## Testing: typed requests with the sandbox

[@alliage/webserver-sandbox](../webserver-sandbox#typed-requests) runs your application for a test and sends it real requests. Give it your contracts through `routesOf` and it has a method for each of them, named after the contract and checked by the compiler:

```typescript
import { routesOf } from "@alliage/rest-api";
import { Sandbox } from "@alliage/sandbox";
import { WebserverSandbox } from "@alliage/webserver-sandbox";

import * as contracts from "../../src/contracts/greet.js";

const sandbox = new Sandbox({ scenarioPath: __dirname });
const webserverSandbox = new WebserverSandbox(sandbox, routesOf(contracts));

it("should greet in french", async () => {
  const res = await webserverSandbox.routes.greet({
    params: { name: "Jean" },
    query: { language: "fr" },
    body: { age: 42 },
  });

  // `res.data` is typed by the `response` schema of the contract
  expect(res.data.message).toEqual("Bonjour Jean, vous avez 42 ans.");
});
```

- `routesOf` returns the contracts it receives: the sandbox reads the method and the path of each in them, and their type tells the compiler what each endpoint accepts and returns.
- A method has the name its contract is exported under. `routesOf` takes a module exporting contracts, or any object of contracts — to gather several files, or to name a contract made with `fromORPCContract`: `routesOf({ ...users, ...items, greet: fromORPCContract(greetContract) })`. What is not a contract in it is ignored.
- The compiler refuses a method no contract has, a missing or mistyped parameter, query or body, and knows the type of the response.
- What a test sends is what the schemas **accept** (a property with a `.default()` is optional), and what it receives what the `response` schema returns.
- To test how the application answers an **invalid** request, which the compiler refuses by design, use `getClient()` of the sandbox.

## Understanding and customizing your OpenAPI schema

An OpenAPI schema is a language-agnostic definition of your REST API. `@alliage/rest-api` generates its `paths` from the contracts your controllers implement — a contract nobody implements is not documented — and takes everything else from a configuration file.

### Global OpenAPI specification settings (`rest-api-openapi-specs.yaml`)

For top-level OpenAPI fields like API info, servers, global components (schemas, security schemes), and tags, `@alliage/rest-api` uses a dedicated YAML file, typically `config/rest-api-openapi-specs.yaml`.

**Key Features:**

1.  **Global API Information**: Define title, version, description, contact, license.
2.  **Server Definitions**: Specify API server URLs.
3.  **Reusable Components**: Define global schemas, responses, parameters, etc., in `components`.
4.  **Path Merging**: Paths defined in `rest-api-openapi-specs.yaml` are merged with the ones generated from the contracts, and replace them on overlap. Often, `paths: {}` is enough.

**Example (`rest-api-openapi-specs.yaml`):**

```yaml
# config/rest-api-openapi-specs.yaml
openapi: 3.0.3
info:
  title: My Awesome API Title
  description: >-
    This is a longer description of what your API does.
    It can span multiple lines.
  contact:
    name: API Support Team
    url: https://www.example.com/support
    email: support@example.com
  license:
    name: MIT
    url: https://opensource.org/licenses/MIT
  version: "1.2.3"
servers:
  - url: http://localhost:3000/api/v1
    description: Development server
  - url: https://production.example.com/api/v1
    description: Production server
tags:
  - name: Users
    description: Operations related to user management.
  - name: Products
    description: Access to product information.
components:
  securitySchemes:
    ApiKeyAuth:
      type: apiKey
      in: header
      name: X-API-KEY
  schemas:
    GenericError:
      type: object
      properties:
        statusCode:
          type: integer
        message:
          type: string
        errorCode:
          type: string
          nullable: true
paths: {}
```
Populate this file according to the [OpenAPI Specification](https://swagger.io/specification/). The generated document is always an OpenAPI **3.1** one, whatever the `openapi` field of this file says.

### Accessing your generated OpenAPI schema

`@alliage/rest-api` provides two main ways to get the schema:

#### 1. Via HTTP endpoint

If enabled in `rest-api.yaml` (see Configuration section, under `schema.enable` and `schema.path`), a Swagger UI is served at `schema.path` — `/api/specs` by default — and the schema itself at `schema.path` + `/schema.json`.

If your app runs at `http://localhost:8080`, access the schema with:

```bash
curl http://localhost:8080/api/specs/schema.json
```

**Configuration Snippet (`rest-api.yaml`):**

```yaml
schema:
  enable: true
  path: /api/specs # Defines the URL endpoint
```

#### 2. Using the `rest:dump-schema` command

A process writes the schema to the standard output, useful for CI/CD or static docs.

```bash
npx alliage-scripts run rest:dump-schema > openapi.json
```

## Configuring the `@alliage/rest-api` module (`rest-api.yaml`)

The module's behavior is controlled by a `rest-api.yaml` file in your configuration directory. It manages the exposure of the schema, validation and CORS.

```yaml
schema:
  enable: true
  path: /api/specs
maxBodySize: 1048576
validation:
  requests:
    enable: true
  responses:
    enable: true
    errors:
      returnErrors: false
      statusCode: 500
allowedOrigins:
  - origin: "http://acme.com"
    headers: ["X-Custom-Header-1", "X-Custom-Header-2"]
    methods: ["GET", "POST", "PUT", "DELETE"]
    maxAge: 4800
```

### Key configuration areas

#### `schema`
Controls the HTTP exposure of the OpenAPI schema.

- `enable` (boolean): If `true`, the Swagger UI and the schema are available via HTTP. Default: `true`.
- `path` (string): URL path of the Swagger UI (e.g., `/api/specs`); the schema is at `<path>/schema.json`.

They are served to anyone who can reach the server, in every environment, and describe your whole API. Turn `enable` off where that is not wanted, with an environment variable for instance: `enable: $(API_DOCS:boolean?false)`.

#### `maxBodySize`
Size, in bytes, above which the JSON body of a request is refused with a `413` error (`{ "message": "Payload too large" }`), before it is read when the request announces it. Optional. Default: `1048576` (1 MiB).

The body is read before the request reaches a controller, whatever the route: without a limit, a single request could exhaust the memory of the server. Raise it only as far as your largest legitimate request needs.

#### `validation`
Configures request and response validation.

- `requests`:
  - `enable` (boolean): If `true`, validates the incoming requests (path parameters, query, body) against their contract. Default: `true`.
- `responses`:
  - `enable` (boolean): If `true`, validates what the actions return against their contract. Default: `true`.
  - `errors`:
    - `returnErrors` (boolean): An invalid response is always replaced by an error. If `true`, its body holds the validation errors, which helps during development; if `false`, it only holds `{ "message": "Internal error" }`. Default: `false`.
    - `statusCode` (number): HTTP status of that error. Default: `500`.

Validation can also be skipped for one action with the `validateInput: false` and `validateOutput: false` options of its contract. Both switches must be on for a validation to happen: a contract cannot turn on what the configuration turns off.

#### `allowedOrigins` (CORS configuration)
Defines Cross-Origin Resource Sharing policy. Array of origin rule objects.

- `origin` (string): Allowed origin, compared as it is with the `Origin` header of the request (e.g., `"http://acme.com"`).
- `methods` (array of strings): Allowed HTTP methods (e.g., `["GET", "POST"]`).
- `headers` (array of strings): Allowed request headers.
- `maxAge` (number, optional): `Access-Control-Max-Age` header value (seconds).

When origins are configured, every response carries `Vary: Origin`, so that a shared cache does not serve the response made for one origin to another.
  If empty/undefined, CORS is disabled.

## Logs

Under the `rest-api` scope:

| Level | Message | Fields |
|---|---|---|
| `debug` | `Request validation failed` | the `method` and `path` of the contract, and the `issues` |
| `error` | `Response validation failed` | the `method` and `path` of the contract, and the `issues` |
| `error` | `Unexpected error` | the `error` |
| `debug` | `HTTP error returned` | `status` |
| `debug` | `Preflight request answered` | `origin` |
| `debug` | `OpenAPI specification generated` | `contracts`, `durationMs` |

- **`Unexpected error` is where to look for a `500`.** The client of an error that is not an `HttpError` only receives `Internal error`; the error itself, with its stack, is in this record.
- An issue is logged as its `source` (`params`, `query`, `body`), its `path` and its `message`, never the value that was sent or returned.
- Each of these records carries the `requestId` of its request, like the `Request handled` line that [@alliage/webserver](../webserver#logs) logs with the status.

Shown or not according to the levels of `config/logger.yaml`: see [@alliage/logger](../logger).

## Listening to the API lifecycle: Events

The `@alliage/rest-api` module emits several events throughout its processes, particularly around request/response validation, error handling, and schema generation. You can listen to these events to hook into these lifecycle moments for logging, custom modifications, or other advanced behaviors.

Each event has its own class, which is what you listen with, in the `getEventHandlers()` of a module or of an [events listener](../events-listener-loader):

```ts
import { on } from '@alliage/lifecycle';
import { RestAPIPreErrorEvent } from '@alliage/rest-api';

getEventHandlers() {
  return [
    on(RestAPIPreErrorEvent, (event) => {
      // `event` is a RestAPIPreErrorEvent: event.getError(), event.setBody()…
    }),
  ];
}
```

The table below gives each class with the name its events are emitted under.

### REST API events

| Event class | Name | Description |
|---|---|---|
| `RestAPIPreValidateRequestEvent` | `@rest-api/REST_API_EVENTS/PRE_VALIDATE_REQUEST` | Triggered before validating an incoming request. |
| `RestAPIInvalidRequestEvent` | `@rest-api/REST_API_EVENTS/INVALID_REQUEST` | Triggered if an incoming request fails validation. |
| `RestAPIPostValidateRequestEvent` | `@rest-api/REST_API_EVENTS/POST_VALIDATE_REQUEST` | Triggered after an incoming request has been successfully validated. |
| `RestAPIPreValidateResponseEvent` | `@rest-api/REST_API_EVENTS/PRE_VALIDATE_RESPONSE` | Triggered before validating an outgoing response. |
| `RestAPIInvalidResponseEvent` | `@rest-api/REST_API_EVENTS/INVALID_RESPONSE` | Triggered if an outgoing response fails validation. |
| `RestAPIPostValidateResponseEvent` | `@rest-api/REST_API_EVENTS/POST_VALIDATE_RESPONSE` | Triggered after an outgoing response has been successfully validated. |
| `RestAPIPreErrorEvent` | `@rest-api/REST_API_EVENTS/PRE_ERROR` | Triggered before an error is processed and sent to the client. (Writable) |
| `RestAPIPostErrorEvent` | `@rest-api/REST_API_EVENTS/POST_ERROR` | Triggered after an error has been processed and sent to the client. |
| `RestAPIPreGenerateSchemaEvent` | `@rest-api/REST_API_EVENTS/PRE_GENERATE_SCHEMA` | Triggered before the OpenAPI schema is generated from the contracts. (Writable) |
| `RestAPIPostGenerateSchemaEvent` | `@rest-api/REST_API_EVENTS/POST_GENERATE_SCHEMA` | Triggered after the OpenAPI schema has been generated. (Writable) |

#### `RestAPIPreValidateRequestEvent`

This event is triggered just before the validation logic for an incoming request's parameters, query, and body is executed. It is not writable.
Available methods for this event:

- `getContract(): Contract` - Returns the contract of the action being processed.
- `getRequest(): AbstractRequest` - Returns the current request object.

#### `RestAPIInvalidRequestEvent`

This event is triggered when an incoming request fails validation against its contract. It is not writable.
Available methods for this event:

- `getContract(): Contract` - Returns the contract of the action.
- `getRequest(): AbstractRequest` - Returns the current request object.
- `getErrors(): ValidationErrors[]` - Returns an array of validation errors.

#### `RestAPIPostValidateRequestEvent`

This event is triggered after an incoming request has successfully passed all validation checks. It is not writable.
Available methods for this event:

- `getContract(): Contract` - Returns the contract of the action.
- `getRequest(): AbstractRequest` - Returns the current request object.

#### `RestAPIPreValidateResponseEvent`

This event is triggered before the validation logic for an outgoing response body is executed against the `response` schema of the contract. It is not writable.
Available methods for this event:

- `getContract(): Contract` - Returns the contract of the action.
- `getResponse(): AbstractResponse` - Returns the current response object.

#### `RestAPIInvalidResponseEvent`

This event is triggered if an outgoing response body fails validation. It is not writable.
Available methods for this event:

- `getContract(): Contract` - Returns the contract of the action.
- `getResponse(): AbstractResponse` - Returns the current response object.
- `getErrors(): ValidationErrors[]` - Returns an array of validation errors.

#### `RestAPIPostValidateResponseEvent`

This event is triggered after an outgoing response has successfully passed validation. It is not writable.
Available methods for this event:

- `getContract(): Contract` - Returns the contract of the action.
- `getResponse(): AbstractResponse` - Returns the current response object.

#### `RestAPIPreErrorEvent`

This event is triggered when an error occurs during request processing, before the error response is finalized and sent to the client. This event is **writable**, allowing modification of the HTTP status code and response body of the error.
Available methods for this event:

- `getRequest(): AbstractRequest` - Returns the current request object.
- `getError(): Error` - Returns the original error object that was thrown.
- `getCode(): number` - Returns the current HTTP status code for the error response.
- `getBody(): JSONObject` - Returns the current body for the error response.
- `setCode(code: number): this` - Sets a new HTTP status code for the error response.
- `setBody(body: JSONObject): this` - Sets a new body for the error response.

#### `RestAPIPostErrorEvent`

This event is triggered after the error response has been constructed and sent to the client. It is not writable.
Available methods for this event:

- `getRequest(): AbstractRequest` - Returns the current request object.
- `getError(): Error` - Returns the original error object.
- `getCode(): number` - Returns the HTTP status code that was used for the error response.
- `getBody(): JSONObject` - Returns the body that was sent in the error response.

#### `RestAPIPreGenerateSchemaEvent`

This event is triggered before the OpenAPI schema is generated. This event is **writable**, allowing to change which contracts are documented, and how.
Available methods for this event:

- `getContracts(): Contract[]` - Returns the contracts the controllers implement.
- `setContracts(contracts: Contract[]): this` - Replaces the contracts the schema is generated from.

#### `RestAPIPostGenerateSchemaEvent`

This event is triggered after the OpenAPI schema has been generated. This event is **writable**, allowing modification of the final schema before it's used or served.
Available methods for this event:

- `getContracts(): Contract[]` - Returns the contracts the schema was generated from.
- `getSchema(): OpenApiSpecs` - Returns the generated OpenAPI schema.
- `setSchema(schema: OpenApiSpecs): this` - Allows replacing the generated OpenAPI schema.

The validation events (`PRE_VALIDATE_*`, `INVALID_*`, `POST_VALIDATE_*`) are only emitted when the validation happens: not when it is turned off, nor — for the response — when the contract has no `response` schema.

## Migrating from the versions that inferred the schema from TypeScript types

Up to `1.0.0-beta.14`, the module read the TypeScript types and the JSDoc of the controllers to build the schema. It now relies on contracts, which changes how an endpoint is written and removes the build step:

| Before | Now |
| --- | --- |
| `@Get("/path")`, `@Post("/path")`… on the action | `method` and `path` of the contract, and the action given to `implement` (or `@Implement(contract)` on a method) |
| `AbstractRequest<Params, Query, Body>` types | `params`, `query` and `body` schemas of the contract |
| `request.getParams()`, `getQuery()`, `getBody()` | the first argument of the action: `{ params, query, body }` |
| Return type of the action | `response` schema of the contract |
| JSDoc tags on the types (`@pattern`, `@minimum`, `@default`…) | Zod (`.regex()`, `.min()`, `.default()`, `.describe()`…) |
| `@summary`, `@description`, `@tags`, `@operationId` | properties of the same name in the contract |
| `@defaultStatusCode` | `status` |
| `@returns` | `responseDescription` |
| `@validateInput false`, `@validateOutput false` | `validateInput: false`, `validateOutput: false` |
| A JSDoc comment above `throw createHttpError(...)` | `errors` of the contract |
| `metadata` and `development` sections of `rest-api.yaml` | removed: delete them, the configuration is rejected otherwise |
| `rest-generate-schema` task in `builder.yaml`, `rest:generate-schema` process, `.alliage-rest-api-metadata.json` | removed: nothing has to be generated or shipped anymore |
| `rest-metadata-manager`, `rest-validator` services | removed |
| `getMetadata()` on the events | `getContract()`, and `getContracts()` / `setContracts()` on the schema generation events |

What also changes at runtime:

- the errors of a `400` response are Zod issues (`message`, `path`, `code`…) instead of Ajv errors, in the same `[{ source, errors }]` envelope;
- the generated document is an OpenAPI 3.1 one;
- the properties a `response` schema does not declare are removed from the response;
- the value returned by an action that does not implement a contract is no longer used as the body of the response.
