# Alliage create-app CLI

CLI to create [Alliage](https://github.com/alliage-framework/framework) applications from one of
the [available distributions](https://github.com/alliage-framework/framework/tree/beta/dists).

## Usage

```bash
npx @alliage/create-app-cli@beta <dist> <directory>
```

- `dist`: name of the distribution to use (`standard`, `web` or `rest`)
- `directory`: directory in which the project must be created

For example:

```bash
npx @alliage/create-app-cli@beta rest my-api
```

The distribution is fetched from the Alliage repository, copied in the directory, then its
dependencies are installed with the first package manager available among `yarn`, `bun`, `pnpm` and
`npm`.

## Options

| Option         | Default                                              | Description                                              |
| -------------- | ---------------------------------------------------- | -------------------------------------------------------- |
| `--repoUrl`    | `https://github.com/alliage-framework/framework.git` | Git repository containing the distributions              |
| `--branch`     | `beta`                                               | Branch of the repository to use                          |
| `--distsPath`  | `dists`                                              | Directory of the repository containing the distributions |
| `--tempDir`    | `<os temp dir>/create-alliage-app`                   | Directory in which the repository is temporarily cloned  |
| `--no-install` |                                                      | Do not install the dependencies                          |

To use your own distributions, point `--repoUrl` to your repository and set `--distsPath` to the
directory containing them (`.` if they are at its root).
