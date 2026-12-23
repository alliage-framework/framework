# Alliage website

Documentation website of the Alliage framework, published on
[alliage-framework.github.io](https://alliage-framework.github.io). It is built with
[Docusaurus](https://docusaurus.io/).

The pages are in [`docs`](docs) and their order in the sidebar is defined in
[`sidebars.ts`](sidebars.ts).

## Commands

They are run from the root of the repository, after `pnpm install`:

```bash
pnpm website:start   # local development server with live reload
pnpm website:build   # static website in website/build; fails on broken links
```

## Deployment

The **Website** workflow builds the website and pushes it to the `gh-pages` branch of the
`alliage-framework.github.io` repository. It is started by hand, from the `beta` branch: merging a
change does not publish it.
