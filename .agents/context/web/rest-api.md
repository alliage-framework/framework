---
name: web-rest-api
description: 'The rest-api module: metadata extracted from the controllers'' TypeScript types with ts-morph, request/response validation, the OpenAPI schema and Swagger UI, the uncommitted generated schema, the on-purpose invalid fixtures.'
---

# REST API

`packages/rest-api`. It adds nothing to how a controller is written: it reads
the **TypeScript types** of the application's controllers and derives
validation and an OpenAPI specification from them. Public API and options:
`packages/rest-api/README.md`.

```ts
@Post('/api/hello/:name')
async sayHello(request: AbstractRequest<Params, Query, Body>) {
  return { message: `Hello ${request.getParams().name}` };
}
```

`Params`, `Query`, `Body`, the returned type and the errors thrown
(`createHttpError(code, payload)`) are the contract. JSDoc tags on the types
(`@pattern`, …) become JSON schema keywords.

## Metadata

`src/service/metadata-manager.ts` opens the application's TypeScript project
with `ts-morph`, finds the controllers in `metadata.sources`
(`src/controllers/*` by default), and writes for every action its routes, the
JSON schemas of its inputs and outputs, and its status codes to
`metadata.path` (`.alliage-rest-api-metadata.json` by default).

- **When:** by the `rest-generate-schema` build task and the
  `rest:generate-schema` process; and automatically at server start in the
  `development` environment unless `development.disableMetadataGeneration`.
  In production the file is only **read** — so it must be built and shipped.
- Generating needs the application's **sources** and its `tsconfig.json`, so
  it only works where they are present; a production image holding only
  `dist/` relies on the file generated at build time.
- Conversion from TypeScript types to JSON schema is `src/utils/json-schema.ts`.

## At runtime

Everything hangs on the [adapter events](/.agents/context/web/webserver.md#adapter-events):

| Event | The module |
|---|---|
| `SERVER_STARTED` | loads (or generates) the metadata |
| `PRE_REQUEST` | answers CORS preflight requests when `allowedOrigins` is set |
| `PRE_CONTROLLER` | validates params, query and body → `400` with the errors |
| `POST_CONTROLLER` | sets the body from the action's **returned value** and the default status code, then validates the response |

plus middlewares: JSON body parser, error middleware (turns `HttpError`s and
unknown errors into responses), CORS headers, and the schema middleware
serving Swagger UI and `schema.json` under `schema.path` (`/api/specs`). Each
validation step has its own `PRE_`/`POST_`/`INVALID_` event.

An invalid **response** is the server's fault: an `INVALID_RESPONSE` event is
emitted and, by default, the configured status (`500`) is returned without the
details
(`validation.responses.errors.returnErrors`).

Two config files: `config/rest-api.yaml` and `config/rest-api-openapi-specs.yaml`
(the static part of the OpenAPI document: `info`, `servers`…; paths are
generated).

## The generated OpenAPI schema

`src/generated/schemas/v3.1.ts` — the OpenAPI 3.1 meta-schema as a Zod schema
and its type, used to validate `rest-api-openapi-specs.yaml` — is **not
committed**. `pnpm --filter @alliage/rest-api download-openapi-schema`
downloads the JSON schema from `spec.openapis.org`, converts it with
`quicktype --lang typescript-zod`, then turns every `z.object` into
`z.looseObject`: a `z.object` would strip the specification extensions
(`x-…`) from the document. Without it the package
neither builds nor passes its tests, and nothing builds it automatically; CI
runs the command before building. Never edit or commit these files, and keep
the directory out of lint and coverage.

## Tests

- `src/__tests__/fixtures/controllers/` are inputs for the metadata tests.
  Many are **invalid on purpose** (non-literal status codes, actions that are
  not promises…). They are excluded from ESLint; do not fix them.
- The metadata manager locates the `webserver` and `rest-api` packages to
  recognise their types; unit tests point it at `src` through
  `__ALLIAGE_REST_API_MODULE_PATH__`, set in `vitest.config.ts`.
- Tests compile real TypeScript programs: seconds each, hence the 10 s timeout.
- This package uses double quotes; match it
  ([formatting](/.agents/context/project/conventions.md#formatting)).

## Related

- [web/webserver.md](/.agents/context/web/webserver.md)
- [web/express-adapter.md](/.agents/context/web/express-adapter.md)
- [modules/builder.md](/.agents/context/modules/builder.md)
- [distribution/templates.md](/.agents/context/distribution/templates.md)
