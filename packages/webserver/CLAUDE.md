# @alliage/webserver

Notes that complement the root `CLAUDE.md`.

- This package only defines abstractions (`AbstractController`, `AbstractMiddleware`,
  `AbstractRequest`, `AbstractResponse`, `AbstractAdapter`). It does not listen to any port by
  itself: an adapter module does, `@alliage/webserver-express` being the only one. A change of
  these abstractions usually requires a matching change in `webserver-express`, in
  `webserver-sandbox` and in `rest-api`.
- Routes are declared with standard (TC39) decorators (`@Get('/')`, `@Post(...)`…) defined in
  `src/controller/decorations.ts`. They rely on `context.addInitializer`, which legacy
  (`experimentalDecorators`) decorators do not have.
- Some tests import `@alliage/webserver` by its own name; `vitest.config.ts` aliases it to
  `src/index.ts`, so those tests run against the sources and not against `dist`.
- The three packages `webserver`, `webserver-express` and `webserver-sandbox` are always released
  together with the same version (release group `web`).
- Their cross-package integration tests are in `integration-tests/web` at the repository root.
