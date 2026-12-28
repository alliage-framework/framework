---
sidebar_position: 10
title: Web applications
---

# Web applications

> **The question this page answers:** how does everything you have learned turn into a web server and a REST API?

This page introduces no new mechanism. A web application is made of services, configuration, events and one process: the same pieces, arranged by three more modules.

```bash
npx @alliage/create-app-cli@beta web my-web-app    # a web server
npx @alliage/create-app-cli@beta rest my-api       # a web server and the REST layer
```

## Three modules, three layers

| Module | Role |
|---|---|
| `@alliage/webserver` | Defines what a web server **is** — controllers, routes, middlewares, requests, responses — and what every request goes through. It cannot read HTTP by itself. |
| `@alliage/webserver-express` | An **adapter**: it plugs an HTTP library, [Express](https://expressjs.com), into those definitions. It matches the routes, reads the requests and writes the responses. |
| `@alliage/rest-api` | Adds **contracts**: validation of requests and responses, and the OpenAPI documentation. |

### Why separate the web server from Express?

Your controllers and middlewares are written against `@alliage/webserver`, never against Express. The HTTP library becomes a detail that one module hides: another adapter could replace it without a change in your code, and modules such as `@alliage/rest-api` work with any adapter because they only rely on the definitions. [The path of a request](#the-path-of-a-request) belongs to `@alliage/webserver` too, so it does not change with the adapter either.

It is the [philosophy](./philosophy.md) applied one level up: the module that defines a feature and the module that implements it are two different things.

## Controllers

A controller is a [service](./services.md) that extends `AbstractController`. Its methods become routes with a decorator:

```typescript title="src/controllers/main.ts"
import { Service } from "@alliage/service-loader";
import { AbstractController, AbstractRequest, AbstractResponse, Get } from "@alliage/webserver";

@Service("main_controller")
export default class MainController extends AbstractController {
  @Get("/")
  main(request: AbstractRequest, response: AbstractResponse) {
    response.setBody(`<h1>Welcome on Alliage Web</h1>\n<p>Your ip is: ${request.getIP()}</p>`);
  }
}
```

There is a decorator for each HTTP method (`@Get`, `@Post`, `@Put`, `@Delete`…). An action receives a request and a response that are independent of the adapter. And because a controller is a service, it gets its dependencies like any other:

```typescript
@Service("main_controller", [instanceOf(MessageFactory)])
```

No route file exists anywhere: the web server asks the container for [all the services extending `AbstractController`](./services.md#all-the-services-of-this-kind).

## The web process

A web application is started like any other, by running a [process](./processes.md). `@alliage/webserver` provides one, named `web`:

```bash
yarn alliage:run:dev web
```

```text
[10:42:07.180] INFO: (webserver) Server started {"adapter":"express","port":8080,"host":"localhost","secured":false}
```

It is a long-running process: it starts the HTTP server, sends each request the adapter matched to a route down [the path described below](#the-path-of-a-request), and waits to be shut down. Its settings are in `config/webserver.yaml`:

```yaml title="config/webserver.yaml"
port: 8080
host: localhost
isSecured: false
```

## Middlewares

A middleware is a service that runs for every request, before or after the controllers. It extends `AbstractMiddleware`:

```typescript title="src/middlewares/request-id.ts"
import { Service } from "@alliage/service-loader";
import { AbstractMiddleware, Context, REQUEST_PHASE } from "@alliage/webserver";

@Service("request_id_middleware")
export default class RequestIdMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  apply(context: Context) {
    const requestId = context.getRequest().getHeader("X-Request-Id") ?? "none";

    context.getResponse().setHeader("X-Request-Id", requestId);
  }
}
```

- `getRequestPhase()` says **when** it runs: `PRE_CONTROLLER` or `POST_CONTROLLER`.
- `applyBefore()` and `applyAfter()` return other middleware classes, to **order** it relative to them.
- `handlesErrors()` returning `true` makes it an **error middleware**: it only runs after an action or another middleware threw, and receives the error as the second argument of `apply`.

## The path of a request

```text
request
   │
   ├─ AdapterPreRequestEvent
   ├─ PRE_CONTROLLER middlewares
   ├─ AdapterPreControllerEvent
   ├─ the controller action
   ├─ AdapterPostControllerEvent
   ├─ POST_CONTROLLER middlewares
   └─ AdapterPostRequestEvent
   │
response
```

Every line is a place where you can step in, with a middleware or with an [event listener](./events.md). The events are classes exported by `@alliage/webserver`.

The web server also writes a line for each request once it is answered, with its status and its duration, and gives the request an id that follows it everywhere. The [Logging](./logging.md) page explains how to read it.

## REST APIs: contracts

A controller as written above reads the request and writes the response by hand. For an API, that leaves you to validate the input, document the endpoint, and keep both in sync with the code.

`@alliage/rest-api` replaces that with a **contract**: one declaration of what an endpoint accepts and returns, written with [Zod](https://zod.dev) schemas.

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

A controller action then **implements** the contract:

```typescript title="src/controllers/main.ts"
import { ActionInput, Implement } from "@alliage/rest-api";
import { Service } from "@alliage/service-loader";
import { AbstractController } from "@alliage/webserver";

import { sayHello } from "../contracts/hello.js";

@Service("main_controller")
export default class MainController extends AbstractController {
  @Implement(sayHello)
  async main({ params, query }: ActionInput<typeof sayHello>) {
    return { message: `Hello, ${params.name}!` };
  }
}
```

From that single declaration you get:

| | |
|---|---|
| **Typing** | `params` and `query` are typed from the schemas, and TypeScript rejects an action that does not return what the contract promises — without the action declaring a return type. |
| **Request validation** | An invalid request is answered with a `400` and the list of errors, before your action runs. |
| **Response validation** | What your action returns is checked, and stripped of anything the contract does not declare. |
| **Documentation** | An OpenAPI document and an interactive page, served at `/api/specs`. |

Notice the action: it takes its input as an argument and **returns** a value. It no longer touches the request or the response, which makes it a plain function to unit test.

:::tip[Sharing contracts with a frontend]

A contract made with `defineContract` lives in your application. When a frontend of the same repository should use it too, write it with [oRPC](https://orpc.dev) in a package both sides import — it then needs nothing of Alliage — and convert it with `fromORPCContract(contract)` before giving it to `@Implement`. The [README of the module](https://github.com/alliage-framework/framework/tree/beta/packages/rest-api#sharing-contracts-with-a-frontend-orpc-contracts) tells what such a contract must look like.

:::

### How it is built

`@alliage/rest-api` is the best illustration of the philosophy in the whole framework, because it does all of this **without any special access** to the web server:

- on `AdapterPreControllerEvent`, it validates the request and changes the arguments passed to the action, since that event is [writable](./events.md#events-that-can-be-changed);
- on `AdapterPostControllerEvent`, it reads the returned value, validates it and writes the response;
- it adds a few middlewares for the JSON body, the errors and the documentation page.

Events and services, nothing else. Anything this module does, a module of yours could do.

## What to remember

- `@alliage/webserver` **defines** the web server and the path of a request; an **adapter** such as `@alliage/webserver-express` plugs an HTTP library into it.
- **Controllers** and **middlewares** are services extending a base class; routes are decorators.
- The server is the **`web` process**.
- With `@alliage/rest-api`, a **contract** gives typing, validation and OpenAPI documentation from one declaration.

**Practise it:** the whole [REST API tutorial](../tutorial-rest-api/overview.md).

Next: deciding who may call an action, how often, and what can be answered without running it again.
