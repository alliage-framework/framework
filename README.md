# Alliage

Monorepo of the [Alliage framework](packages/framework/README.md), gathering what used to live in
separate repositories of the `alliage-framework` organization.

> **Migration in progress.** The sources and their history have been imported, but the workspace is
> not wired yet: each package still carries the manifest, lockfile and CI files of its original
> repository, and nothing can be installed, built or released from the root.

## Layout

| Path | Content | Imported from |
| --- | --- | --- |
| `packages/framework` | `@alliage/framework` | `framework` |
| `packages/{builder,config-loader,di,error-handler,events-listener-loader,lifecycle,module-installer,parameters-loader,process-manager,service-loader}` | Core modules | `core` |
| `packages/{webserver,webserver-express,webserver-sandbox}` | Web modules | `web` |
| `packages/rest-api` | `@alliage/rest-api` | `rest-api` |
| `packages/typescript` | `@alliage/typescript` | `typescript` |
| `packages/sandbox` | `@alliage/sandbox` | `sandbox` |
| `packages/create-app-cli` | `@alliage/create-app-cli` | `create-app-cli` |
| `dists` | Application templates (`standard`, `web`, `rest`) | `dists` |
| `website` | Documentation site | `alliage-framework.github.io` |
| `legacy/{core,web}` | Root tooling, CI and integration tests of the former `core` and `web` workspaces, kept as reference until the workspace is wired | `core`, `web` |

Two core packages were renamed on import to match their npm names: `dependency-injection` became
`di` and `configuration-loader` became `config-loader`.

## Tags

Tags of the imported repositories are namespaced as `<repository>@<version>`, for example
`rest-api@1.0.0-beta.14` or `core@0.1.0-beta.8`. The `v*` tags are those of `@alliage/framework`.
