---
name: web-rest-api
description: 'The rest-api module: contracts declared with Zod and implemented by controller actions, request/response validation around the adapter events, the OpenAPI schema and Swagger UI, oRPC kept behind the RestEngine interface, the schema of the base specs.'
---

# REST API

`packages/rest-api`. An endpoint is declared once as a **contract** and
implemented by a controller action; the module validates requests and
responses against the contracts and generates the OpenAPI specification from
them. Public API and options: `packages/rest-api/README.md`.

```ts
export const sayHello = defineContract({
  method: 'POST',
  path: '/api/hello/:name',
  params: z.object({ name: z.string() }),
  response: z.object({ message: z.string() }),
});

@Implement(sayHello)
async sayHello({ params }: ActionInput<typeof sayHello>) {
  return { message: `Hello ${params.name}` };
}
```

It used to infer all this from the controllers' TypeScript types (ts-morph, a
metadata file generated at build time, Ajv). That is gone: a contract is a
runtime value, so there is nothing to generate, build or ship.

## Contracts and actions

- `src/contract.ts` — `defineContract` returns what it receives; it only
  exists for type inference. A `Contract` is a plain object: route (`method`,
  `path` in the webserver's syntax), Zod schemas (`params`, `query`, `body`,
  `response`), `status`, `errors` by status code, the OpenAPI operation fields,
  and the `validateInput` / `validateOutput` switches.
- `src/decorations.ts` — `@Implement(contract)` is a standard method
  decorator. When the controller is instantiated it calls `addRoute` with the
  contract's method and path — so the **adapter still routes**, and a contract
  action is an ordinary webserver route — and records which contract the
  handler implements in a `WeakMap`, read back with `getContract(handler)`.
- The decorator's parameter type is what makes TypeScript reject an action
  whose input or returned value does not match the contract. It must **not
  return the method**: typed as the constraint, the returned function is
  rejected by `tsc` (TS1270) for every method that declares fewer parameters.
- **Zod is a peer dependency** here (a plain dependency everywhere else): the
  application writes the schemas this module reads, so both must load the same
  copy.

## At runtime

Everything hangs on the [adapter events](/.agents/context/web/webserver.md#adapter-events):

| Event | The module |
|---|---|
| `PRE_REQUEST` | answers CORS preflight requests when `allowedOrigins` is set |
| `PRE_CONTROLLER` | validates the request → `400` with the errors; prepends the input (`{ params, query, body }`) to the action's arguments |
| `POST_CONTROLLER` | sets the status code and the body from the action's **returned value**, then validates the response |

Both controller handlers start with `getContract(event.getHandler())` and do
nothing for a route that implements no contract. The `PRE_CONTROLLER` one
also does nothing for a response that is already finished: a listener of a
[higher priority](/.agents/context/web/request-pipeline.md#who-listens-to-pre_controller-in-order)
(a guard that refused the request) answered it, the action will not run, and
validating would end in an error for a request nobody waits an answer for —
which the pipeline could only log as `Request failed`.

plus middlewares: JSON body parser, error middleware (turns `HttpError`s and
unknown errors into responses), CORS headers, and the schema middleware
serving Swagger UI and `schema.json` under `schema.path` (`/api/specs`). Each
validation step has its own `PRE_`/`POST_`/`INVALID_` event, emitted only when
the validation actually runs.

- Validation needs the global switch (`validation.*.enable`) **and** the
  contract's (`validateInput` / `validateOutput` not `false`). Without request
  validation the action receives the raw params, query and body.
- A valid response body is replaced by the validated one, which only holds
  what the schema declares.
- An invalid **response** is the server's fault: an `INVALID_RESPONSE` event is
  emitted and an error with the configured status (`500`) replaces it. It is
  **never sent as it is**: validation is also what removes the properties the
  contract does not declare, so letting an invalid response through would
  expose them. `validation.responses.errors.returnErrors` only decides whether
  the error holds the validation errors or `{ message: "Internal error" }`.
- **The JSON body parser has a size limit**, `maxBodySize` (1 MiB when the
  configuration does not set it; the default is applied in the service
  definition because a parameter getter must not return `undefined`). It runs
  before routing, for every request: a body is refused with `413` from its
  `Content-Length` when there is one, and while being read otherwise.
- The schema middleware only answers `schema.path` and what is under
  `schema.path + '/'`, not every path starting with the same characters. It
  streams the Swagger UI files with `pipeline`, which also settles when the
  client goes away — with `pipe`, the middleware never returned and the file
  stayed open.
- With `allowedOrigins`, every response carries `Vary: Origin`.

Two config files: `config/rest-api.yaml` and `config/rest-api-openapi-specs.yaml`
(the static part of the OpenAPI document: `info`, `servers`…; paths are
generated, and the ones of the file win on overlap).

## Logs

Under the `rest-api` scope. The module gets its logger on `PostInitEvent`; the
error middleware and the schema generator take `logger('rest-api')`.

| Level | Message | When |
|---|---|---|
| `debug` | `Request validation failed` | a `400`: the client's mistake, a detail for whoever runs the API |
| `error` | `Response validation failed` | the action does not honour its contract |
| `error` | `Unexpected error` | the error middleware got something that is not an `HttpError`: the client only receives `Internal error`, **this record is where the reason is kept** |
| `debug` | `HTTP error returned` | an `HttpError`, with its status: what the application chose to answer |
| `debug` | `Preflight request answered`, `OpenAPI specification generated` | |

- Validation issues are logged as `{ source, path, message }` only: the other
  properties of an issue can hold the value that was received, which is the
  client's body or what the action returned.
- The line of the request itself, with its status, is the web server's
  ([logs of a request](/.agents/context/web/request-pipeline.md#logs-and-the-branch-of-a-request));
  all of these carry its `requestId`.

## oRPC stays behind an interface

Validation, type coercion of what comes from the URL, and the OpenAPI
generation are done by [oRPC](https://orpc.dev). It is an implementation
detail that must stay replaceable:

- `src/engine/interface.ts` — `RestEngine`, three operations
  (`validateRequest`, `validateResponse`, `generateSpecs`) and the types of
  validation errors. The module and `SchemaGenerator` only know this.
- `src/engine/orpc/` — `ORPCEngine`, registered as the `rest-engine` service.
  It is the **only** place allowed to import `@orpc/*`; an ESLint
  `no-restricted-imports` rule fails anywhere else in the package.
- **Nothing of oRPC is public**: no type of it in an exported signature (check
  `dist/**/*.d.ts` after a change to the engine), no mention in the README,
  the templates or the tutorials. Applications write Alliage contracts.
- The oRPC packages are pinned to one exact version, the same for all.
- Its type declarations reference an optional peer dependency that is not
  installed, hence `skipLibCheck` in `tsconfig.build.json`.

How the engine uses it: one oRPC contract per Alliage contract, with the
`detailed` input structure (`{ params, query, body }`). For validation, two
procedures that return their input, so that request and response can be
validated at two different moments, around the action. For the specification,
the router's keys are `METHOD path`, which is what names the faulty contract
in a generator error.

A path with parameters needs a `params` schema declaring all of them as
required, or the generation throws: OpenAPI has no optional path parameter.

## The schema of the base specs

`src/config/openapi-specs.ts` validates `rest-api-openapi-specs.yaml` with a
hand-maintained Zod schema of the OpenAPI 3.1 document. It only describes what
an application writes by hand (`info`, `servers`, `tags`, `security`, path
items); what the contracts generate is left open (`z.any()`). Every object is a
`z.looseObject`: a `z.object` would strip the specification extensions (`x-…`)
from the document. It used to be downloaded from `spec.openapis.org` and
converted with `quicktype` before each build; the result was 120 lines that
never changed, so it is now plain source and the package builds offline.

## Tests

- The module's unit tests (`src/__tests__/index.test.ts`) use a mock
  `RestEngine`; what oRPC really does is pinned by
  `src/engine/orpc/__tests__/` (coercion, error shapes, the generated
  document). An oRPC upgrade shows up there.
- Unit and integration tests are **not type-checked** (Vitest and `tsx` only
  strip types). The typing of `@Implement` is checked for real by
  `pnpm test:dists rest`, which compiles the template with `tsc`; the
  `@ts-expect-error` lines of `decorations.test.ts` only speak when running
  `tsc -p packages/rest-api/tsconfig.json`.
- This package uses double quotes; match it
  ([formatting](/.agents/context/project/conventions.md#formatting)).

## Related

- [web/webserver.md](/.agents/context/web/webserver.md)
- [web/express-adapter.md](/.agents/context/web/express-adapter.md)
- [distribution/templates.md](/.agents/context/distribution/templates.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
