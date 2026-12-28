---
name: web-rest-api
description: 'The rest-api module: contracts declared with Zod and implemented by controller actions, request/response validation around the adapter events, the OpenAPI schema and Swagger UI, oRPC kept behind the RestEngine interface, contracts converted from oRPC ones with fromORPCContract, routesOf giving the webserver sandbox a typed method for each contract, the schema of the base specs.'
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

sayHello = implement(this, sayHello, async ({ params }) => ({
  message: `Hello ${params.name}`,
}));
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
- `src/decorations.ts` — the two ways to make an action of a contract, which
  do the same thing (`register`): `addRoute` on the controller with the
  contract's method and path — so the **adapter still routes**, and a
  contract action is an ordinary webserver route — and the contract of the
  handler recorded in a `WeakMap`, read back with `getContract(handler)`.
- **`implement(this, contract, action)` is the default**, in the templates,
  the README and the tutorials: the action is an arrow function held by a
  property of the controller, and **declares no type**. An argument of a call
  is typed by the compiler from the parameter it is given to, so the input
  and what is returned both come from the contract, literals included.
  `NoInfer<Action<C>>` on that parameter is what makes it work: `C` is then
  inferred from the contract alone, and the action checked against the
  result. Without it the returned literals are widened while `C` is still
  being inferred, and an enum of the response is refused.
- **`@Implement(contract)` is the same for a method**, for those who prefer
  methods. A decorator cannot type what it decorates: the compiler types a
  class member before it looks at its decorators. Tried, and all refused
  with an implicit `any` on the parameter: a method decorator, a field
  decorator on an arrow function, a property and a method declared by a base
  class. So a method declares its input (`ActionInput<typeof contract>`),
  and its return type where the compiler would infer a wider one than the
  contract's: `{ kind: "rocky" }` is `{ kind: string }` once returned, a
  tuple an array, and a method that only throws returns `void`.
- **The decorator refuses what does not fit exactly**, at the maintainer's
  request. It accepted for a while the widened form of the response
  (`Inferred<ActionOutput<C>>`), so that a method never declared its return
  type; a wrong value of an enum then only failed at runtime, and
  `implement` made the concession pointless.
- The decorator's parameter type is what makes TypeScript reject a method
  whose input or returned value does not match the contract. It must **not
  return the method**: typed as the constraint, the returned function is
  rejected by `tsc` (TS1270) for every method that declares fewer parameters.
- **The decorators of the other modules need a method**: route metadata
  (`@Guard`, `@Throttle`, `@CacheResponse`,
  [webserver](/.agents/context/web/webserver.md)) is attached by a method
  decorator, which a property cannot carry. An action with one of them is
  written with `@Implement`; `integration-tests/web` has one.
- **The default `operationId` is the name of the action**: `handler.name`
  for a method, and for a function given to `implement`, which has no name,
  the property of the controller that holds it (`SchemaGenerator`).
- A property the response does not declare is not a compile error, with
  either way: response validation is what removes it.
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
- **No type of oRPC is public**: none in an exported signature (check
  `dist/**/*.d.ts` after a change to the engine). This is not only about
  replacing it: its declarations import `@opentelemetry/api`, which
  applications do not have, so one oRPC type in ours breaks the build of
  every application compiled without `skipLibCheck`, whatever it uses.
- **Its name is public in one place**, `fromORPCContract`
  ([below](#contracts-written-with-orpc)) and its section of the README. No
  mention in the templates or the tutorials: applications write Alliage
  contracts, or convert theirs to one.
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

## Contracts written with oRPC

`src/engine/orpc/from-contract.ts` — `fromORPCContract(procedure)`, exported
by the package, turns an oRPC contract procedure into a `Contract`. It exists
for monorepos: a `defineContract` contract can only live where Alliage is
installed, while an oRPC one lives in a package the frontend imports too, and
gives it a typed client. Naming oRPC in the public API is a deliberate
exception, asked for by the maintainer: the function is the only door, and
what it returns is an ordinary contract — nothing downstream (`@Implement`,
the events, the engine) knows where it came from.

- **It only reads the contract** (`procedure["~orpc"]`: route, schemas, error
  map); the result goes through the same engine as any contract. Replacing
  oRPC as the engine would leave this file as the only user of
  `@orpc/contract`.
- **Its parameter is a structural type declared in the file** (`ORPCContract`:
  the few fields that are read), not oRPC's `AnyContractProcedure`, for the
  reason above. It also accepts a contract built with another copy or version
  of `@orpc/contract` — the shared package has its own. That a real `oc`
  contract fits it, and that the schemas are inferred from it, is what the
  `expectTypeOf` lines of the unit test check.
- **An input needs `inputStructure: "detailed"`**, a `z.object` of `params`,
  `query`, `body`. In oRPC's default `compact` structure, where a value goes
  depends on the path and the method, which its types do not carry (`Route` is
  not a type parameter of `ContractProcedure`): `ActionInput` could not be
  typed. `detailed` is also exactly what an action receives.
- **What cannot be converted faithfully throws**, when the controller's file
  is loaded, with the contract's method and path: no path, a `{+wildcard}`
  parameter, a compact or non-object input, an input key other than the three
  parts (`headers`: dropping it would silently drop its validation), the
  `detailed` output structure, a schema that is not a Zod one, two errors of
  the same status (`errors` is keyed by status). `deprecated`, `spec` and
  `meta` only decorate the document and are ignored.
- **Errors**: the status and the default message of a code come from
  `new ORPCError(code, item)`, which is how oRPC resolves them
  (`NOT_FOUND` → `404`, `Not Found`); that avoids depending on `@orpc/client`
  for its table. `data` becomes `schema`: the body of an error stays the
  payload given to `createHttpError`, **not oRPC's error envelope**. An oRPC
  client gets the status and the payload in `error.data.body`, and needs a
  `customErrorResponseBodyDecoder` on its link for typed errors. Sending the
  envelope instead would be a change of the error middleware, not of this
  function.
- `instanceof z.ZodType` holds across copies of Zod 4 (it checks traits, not
  the prototype), so the shared package may have its own copy of Zod too.
- The integration scenario (`integration-tests/rest-api`) imports `@orpc/*`
  — it plays the application and its frontend, calling the action with a
  client made from the same contract (`OpenAPILink`, hence its `@orpc/client`
  dev dependency). It is outside the package, so the lint rule does not
  concern it.

## Typed tests

`routesOf(contracts)` (`src/contract.ts`) gives the contracts to a
[`WebserverSandbox`](/.agents/context/sandbox/webserver-sandbox.md#typed-requests),
whose `routes` then have a method per contract, named after it and typed by
it:

```ts
new WebserverSandbox(sandbox, routesOf(contracts))
  .routes.sayHello({ params: { name: 'Jean' }, body: { age: 42 } });
```

- **It returns what it receives**, like `defineContract`: the sandbox reads
  the `method` and the `path` in the contracts themselves. All it adds is the
  return type, `RoutesOf<T>`: for each contract of `T`, by its name, a
  definition (`method`, `path`) whose `'~route'` property — optional, never
  set — holds what a client sends (`z.input` of `params`, `query`, `body`)
  and receives (`z.output` of `response`). The sandbox infers the types of
  its methods from there.
- It is a function, not only a type, because the sandbox needs the contracts
  at runtime anyway: a type utility alone meant giving them twice
  (`WebserverSandbox<RoutesOf<typeof c>>(sandbox, c)`).
- **It does not import the sandbox's types**: the sandbox is a test helper,
  not a dependency of this module, not even a `devDependency` now that the
  integration suite is outside the package. The two shapes agree
  structurally, `'~route'` included, and the integration scenario is where a
  disagreement shows.
- A part without a schema has no key, which is what makes the sandbox refuse
  it in a call. What is not a contract in `T` is left out of the type (a
  schema exported next to the contracts), not of the value.
- Keyed by name, it needs nothing of the path at the type level: a contract of
  `fromORPCContract`, whose path is a plain `string`, is typed like the
  others. (Keyed by `METHOD path`, as a first version was, it was not, and
  `defineContract` needed a `const` type parameter.)
- The test imports the contracts **as values**, so it loads what they import
  (`@alliage/rest-api`, `zod`): nothing an application's test cannot resolve.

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
  document, and what `fromORPCContract` reads of a contract built with `oc`).
  An oRPC upgrade shows up there.
- **What the compiler accepts and refuses for an action is pinned by
  `src/__tests__/implement.test-d.ts`**, a
  [type-level test](/.agents/context/project/testing.md#unit-tests) that
  `pnpm test:unit` compiles, for both ways: what `implement` infers and
  refuses, and what a method of `@Implement` must declare.
- The other unit tests and the integration tests are **not type-checked**
  (Vitest and `tsx` only strip types). The typing of `@Implement` is also
  checked by `pnpm test:dists rest`, which compiles the template with `tsc`; the
  `@ts-expect-error` lines of `decorations.test.ts` and the `expectTypeOf`
  ones of `from-contract.test.ts` only speak when running
  `tsc -p packages/rest-api/tsconfig.json`, after a build. That is also what
  checks `routesOf` (`contract.test.ts`). The typed requests of the
  integration scenario are checked by `tsc -p integration-tests/rest-api`,
  after a build too: the suite depends on the module, so its test and the
  contracts of its scenario import it by its name like an application does.
  Its `tsconfig.json` maps `@alliage/sandbox` to the copy of the suite for
  `integration-tests/helpers.ts`, which sits outside every package.
- **The integration suite is `integration-tests/rest-api`**
  ([why not in the package](/.agents/context/project/testing.md#integration-tests)).
  Its scenario installs the module for real, then adds its CORS rules to the
  default file. A describe that needs another configuration writes it and
  starts a server of its own. Its controllers use `implement`, but
  `MainController`, which keeps the decorator so that both are run by a real
  application; `RestApiEventsListener` traces the ten events
  and uses the writable ones on a route of its own (`/api/stock`, tagged
  `internal`: an error of the application answered with a `503`, and a
  contract left out of the documentation).
- **Without request validation, nothing is converted either**: an action
  gets `params.id` as the string of the URL. The scenario's `getItem`
  answers `404` for `/api/items/1` in that configuration, which is the
  module doing what it says.
- This package uses double quotes; match it
  ([formatting](/.agents/context/project/conventions.md#formatting)).

## Related

- [web/webserver.md](/.agents/context/web/webserver.md)
- [web/express-adapter.md](/.agents/context/web/express-adapter.md)
- [distribution/templates.md](/.agents/context/distribution/templates.md)
- [modules/configuration.md](/.agents/context/modules/configuration.md)
