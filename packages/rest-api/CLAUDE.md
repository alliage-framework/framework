# @alliage/rest-api

Notes that complement the root `CLAUDE.md`.

- `src/generated/` is **not committed**. It holds the OpenAPI 3.1 schema and its TypeScript types,
  produced by `pnpm --filter @alliage/rest-api download-openapi-schema` (downloads the schema from
  spec.openapis.org and converts it with quicktype). The package neither builds nor passes its
  tests without it. Never edit or commit these files.
- The module works by **reading the TypeScript sources of the application** with `ts-morph`: the
  types of the controllers' actions (params, query, body, returned value, thrown errors) are turned
  into JSON schemas used to validate requests and to generate the OpenAPI specification. Most of
  that logic is in `src/service/metadata-manager.ts` and `src/utils/json-schema.ts`.
- `src/__tests__/fixtures/` contains controllers analysed by the tests. Several are **invalid on
  purpose** (wrong types, unsupported constructs) and they are excluded from ESLint: do not "fix"
  them.
- Unit tests need `__ALLIAGE_REST_API_MODULE_PATH__` to point to `src`; `vitest.config.ts` sets it.
  Some of them compile TypeScript programs and take more than a second each.
- The generated metadata is stored in the application by the build task (`src/task`) and read at
  runtime. Its location is configurable (`metadata.path` in `config/rest-api.yaml`) and defaults to
  `.alliage-rest-api-metadata.json`.
