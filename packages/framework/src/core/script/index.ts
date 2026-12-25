import path from 'path';
import { createRequire } from 'module';

import { Kernel, ModuleMap } from '../kernel/index.js';
import { Arguments } from '../utils/cli.js';
import { pathToFileURL } from 'url';

const LOCAL_MODULE_PATTERN = /^\.{0,2}\//;

/**
 * Resolves a module from the project's root (the current working directory) rather than from the
 * framework's own location, as the latter is not always able to see the project's dependencies
 * (ex: when the framework is symlinked or installed with a strict package manager).
 */
function resolveFromProject(moduleName: string) {
  try {
    const projectRequire = createRequire(path.resolve('./package.json'));
    return pathToFileURL(projectRequire.resolve(moduleName)).href;
  } catch {
    return moduleName;
  }
}

/**
 * A module given by its path. Node.js imports neither a directory nor a file without its
 * extension: what the path leads to is resolved the way `require` does (the file itself, with an
 * extension if it has none, the `main` of the `package.json` of a directory, or its index).
 */
function resolveLocalModule(modulePath: string) {
  const absolutePath = path.resolve(modulePath);
  try {
    return pathToFileURL(createRequire(import.meta.url).resolve(absolutePath)).href;
  } catch {
    return pathToFileURL(absolutePath).href;
  }
}

export interface ModulesDefinition {
  [key: string]: {
    module: string;
    deps: string[];
    envs?: string[];
  };
}

export abstract class AbstractScript {
  private kernel: Kernel | undefined;

  public constructor(private primitiveContainerData: Record<string, unknown>) {}

  public async init(env?: string) {
    this.kernel = await this.loadKernel(this.primitiveContainerData, env);
  }

  private async loadKernel(primitiveContainerData: Record<string, unknown>, env?: string) {
    const modulesDefinition: ModulesDefinition = (
      await import(pathToFileURL(path.resolve('./alliage-modules.json')).href, {
        with: {
          type: 'json',
        },
      })
    ).default;

    // Only what the kernel will instantiate is imported, so that the rest does not have to be
    // installed (ex: the development-only modules in production): the modules of the environment
    // and, whatever their own environments, the dependencies of those.
    const selected = new Set<string>();
    const select = (name: string) => {
      const def = modulesDefinition[name];
      // A dependency that is not registered is left to the kernel, which reports it
      if (def && !selected.has(name)) {
        selected.add(name);
        def.deps.forEach(select);
      }
    };
    for (const [name, { envs = [] }] of Object.entries(modulesDefinition)) {
      if (env === undefined || envs.length === 0 || envs.includes(env)) {
        select(name);
      }
    }

    const loadedModules = await Promise.all(
      Object.entries(modulesDefinition)
        .filter(([name]) => selected.has(name))
        .map(async ([name, def]) => {
          const module = await import(
            LOCAL_MODULE_PATTERN.test(def.module)
              ? resolveLocalModule(def.module)
              : resolveFromProject(def.module)
          );
          return [name, [module.default, def.deps, def.envs ?? []]] as const;
        }),
    );

    const modules: ModuleMap = loadedModules.reduce((acc, [name, [module, deps, envs]]) => {
      return {
        ...acc,
        [name]: [module, deps, envs],
      };
    }, {});

    return new Kernel(modules, primitiveContainerData);
  }

  protected getKernel() {
    if (!this.kernel) {
      throw new Error('Script not initialized');
    }
    return this.kernel;
  }

  public async execute(_args?: Arguments, env?: string) {
    await this.init(env);
  }
}

export interface ScriptConstructor {
  new (primitiveContainerData: Record<string, unknown>): AbstractScript;
}
