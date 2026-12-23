# @alliage/create-app-cli

Notes that complement the root `CLAUDE.md`.

- Unlike every other package, this one is **CommonJS** (no `"type": "module"`, relative imports
  without extension). It is not an Alliage module and has no `alliageManifest`.
- `src/index.ts` only parses the arguments; the logic is in `src/create-app.ts` so that it can be
  tested. The tests create a real temporary git repository: `git` must be available.
- By default it fetches the `dists` directory of the `beta` branch of this repository with a sparse
  shallow clone. Whatever is in `dists/<name>` and `dists/.common` on that branch is what users
  get, as soon as it is pushed, without any release of this package.
- Changing the default `--repoUrl`, `--branch` or `--distsPath` only reaches users once a new
  version of this package is published.
