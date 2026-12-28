# Alliage Module Installer

The Module Installer automates common actions required when installing an Alliage module, including:

- Registering modules in the `alliage-modules.json` file
- Installing module dependencies
- Creating or copying configuration files, and following their defaults from a version to the next
- Checking that everything a project depends on is installed
- Removing a module and what its installation did

## Dependencies

- [@alliage/lifecycle](../lifecycle)

## Installation

```bash
yarn add -D @alliage/module-installer
```

Or with npm:

```bash
npm install --save-dev @alliage/module-installer
```

## Registration

Add the module to your `alliage-modules.json` file:

```json
{
  // ... other modules
  "@alliage/module-installer": {
    "module": "@alliage/module-installer",
    "deps": [
      "@alliage/lifecycle"
    ],
    "envs": ["development"]
  }
}
```

## Usage

After installing an Alliage module package with npm or yarn, you can install it in your Alliage project by running:

```bash
$(npm bin)/alliage-scripts install [package name]
```

The package is resolved from your project, as the framework does to load it. A package that is not an Alliage module is ignored.

| Command | Does |
|---|---|
| `alliage-scripts install <package>` | Installs a module, and the modules it depends on first |
| `alliage-scripts install` | [Installs every module of the project](#installing-every-module-of-the-project) that is not, or not in its current version |
| `alliage-scripts install [package] --check` | [Tells what is not installed](#checking), changes nothing, and fails if anything is not |
| `alliage-scripts install <package> --remove` | [Removes a module](#removing-a-module) and what its installation did |

| Option | Does |
|---|---|
| `--force` | Installs a module again although its version did not change |
| `--yes` / `--no` | Answers every [question](#questions) beforehand |

### Installing every module of the project

Without a package name, the command goes through the `dependencies` and `devDependencies` of your `package.json`, and through what `alliage-modules.json` already registers, and installs every Alliage module it finds there. A module whose version did not change is skipped, so the command can be run after each `npm install`: it only does what is left to do. It also rewrites `alliage-modules.d.ts`.

```bash
npm install @alliage/webserver @alliage/webserver-express
$(npm bin)/alliage-scripts install
```

### Checking

`--check` tells which modules of the project are not installed, or are installed in another version than the one in `node_modules`, and whether `alliage-modules.d.ts` matches `alliage-modules.json`. It follows the dependencies of each module, changes nothing, and exits with the code `1` if anything is to do: it is made for a CI.

```bash
$(npm bin)/alliage-scripts install --check
```

```
@alliage/webserver is not installed
./alliage-modules.d.ts is out of date
Run "alliage-scripts install" to fix it.
```

With a package name, only that module and its dependencies are checked.

### Removing a module

```bash
$(npm bin)/alliage-scripts install @alliage/webserver --remove
npm uninstall @alliage/webserver
```

In that order: the module is removed from the project while its package is still there, as its manifest tells what to undo. The command:

1. refuses to go further if another registered module depends on this one, and names it;
2. [reverts the installation procedures](#reverting-a-procedure) of the module, the last one first: the files it copied are removed, what it merged into other files is taken out;
3. removes its entry from `alliage-modules.json` and rewrites `alliage-modules.d.ts`.

The modules it depends on are left in place: other modules may need them, and they are removed the same way.

If the package is already gone, only the registration is removed, and the command says so. Note that the framework cannot start, this command included, as long as a module registered for the current environment is not installed: remove the module first, then the package.

### Questions

Installing and removing never destroy what you wrote without asking. A question is asked when:

- a file you modified would be overwritten, because the module changed its default file;
- a value of one of your files would be replaced by a module merging a fragment into it;
- a file you modified would be removed with its module.

What you did not touch is not asked about: a default file nobody modified is replaced by the new one, and removed with its module.

The question is asked on the terminal, and `y` or `yes` is the only way to accept. Without a terminal (a `postinstall` script, a CI), the answer is **no**, and the line says so:

```
Overwrite config/webserver.yaml with the new default file? no (no terminal to ask: use --yes or --no)
```

`--yes` and `--no` give the same answer to every question, and no question is asked.

### Manifest

For a package to be recognized as an Alliage module (and therefore installable), its `package.json` must contain a manifest under the `alliageManifest` property.

This manifest contains metadata necessary for automatic installation:

```json
{
  "name": "my-alliage-module",
  "version": "0.1.0",
  // ...
  "alliageManifest": {
    "type": "module",
    "dependencies": [
      "other-alliage-module",
      "another-alliage-module"
    ],
    "environments": ["development"],
    "installationProcedures": {
      // ...
    }
  }
}
```

#### Manifest Properties

Installing a module records two more things in its entry of `alliage-modules.json`: `hash`, which identifies the installed version, and `procedures`, what each [installation procedure](#installation-procedures) needs to remember for the next installation and for the removal. Both are written by the installer: don't edit them.

- **type** (`string`): The module type:
  - `"module"`: A standard Alliage module
  - `"compound"`: An aggregation of multiple modules that won't be registered in `alliage-modules.json`
- **dependencies** (`string[]`): Other modules this module depends on. They must be installed in the project: one that is neither registered nor a resolvable Alliage module stops the installation. List them in the `peerDependencies` (or the `dependencies`) of your `package.json` too: the installer tells when one is missing there, as nothing guarantees it is installed
- **environments** (`string[]`): Environments in which this module will be loaded (leave empty for all environments)
- **installationProcedures** (`object`): Procedures to run during installation (see [Procedures Phase](#procedures-phase))

### Installation Flow

The installation script executes several phases and reloads the kernel between phases to apply changes:

#### Dependencies Phase

The dependencies phase installs each dependency listed in the module's manifest. This ensures that all required modules are properly installed before the module itself. It fails before installing any of them if one is not an Alliage module of the project.

#### Procedures Phase

The procedures phase executes installation procedures as specified in the manifest, one after the other. Procedures can include actions like [copying files](#file-copy-procedure), [merging a fragment into a YAML file](#yaml-merge-procedure), [printing a message](#message-procedure) or any other setup needed for the module to function correctly.

#### Registration Phase

The registration phase automatically adds the module to the `alliage-modules.json` file of the project.

It also rewrites `alliage-modules.d.ts` next to it: a TypeScript declaration file that gives their types to the names of the services and configurations provided by every registered module, so that `service('event_manager')` or `getService('web-process')` are checked and typed in your application ([how it works](../di#typed-names)). Commit it with `alliage-modules.json`, and make sure your `tsconfig.json` includes it. A module registered by a local path is imported by the file that path leads to; after adding one by hand to `alliage-modules.json`, run `alliage-scripts install` to rewrite the file.

### Installation Procedures

Installation procedures are tasks required to make your module usable. These can include:

- Calling a remote API
- Running shell commands
- [Copying files](#file-copy-procedure)
- Any other action not directly related to Alliage's internal functioning

Procedures are defined in the `installationProcedures` property of the manifest:

```json
{
  "name": "my-alliage-module",
  "version": "0.1.0",
  // ...
  "alliageManifest": {
    // ...
    "installationProcedures": {
      "[procedure name]": {
        // [procedure parameters]
      }
    }
  }
}
```

This module includes three built-in procedures ([`copyFiles`](#file-copy-procedure), [`mergeYaml`](#yaml-merge-procedure) and [`message`](#message-procedure)) and provides tools to create custom installation procedures.

### Running Specific Phases

You can run specific installation phases instead of the full process, by giving them after the package name:

```bash
$(npm bin)/alliage-scripts install [package name] procedures
```

This command will only run the "procedures" phase.

You can also run multiple phases in a specific order:

```bash
$(npm bin)/alliage-scripts install [package name] procedures,registration
```

This will run the "procedures" phase followed by the "registration" phase.

#### Creating Custom Installation Procedures

You can create custom installation procedures by implementing the `AbstractInstallationProcedure` class:

**TypeScript Example:**
```typescript
import { execSync } from 'child_process';
import { AbstractInstallationProcedure, Manifest } from '@alliage/module-installer';
import { z } from 'zod';

// We expect a "commands" property in the "installationProcedures"
// of the manifest with an array of strings as its value
const schema = z.array(z.string());

export class ShellProcedure extends AbstractInstallationProcedure {
  // The name of the procedure is the name of its property in the manifest
  getName() {
    return 'commands';
  }

  // Zod schema of the value of this property
  getParamsSchema() {
    return schema;
  }

  proceed(manifest: Manifest<{ commands?: z.infer<typeof schema> }>): void {
    const { commands } = manifest.installationProcedures;
    if (commands) {
      // Execute each command in the array
      commands.forEach((command: string) => {
        execSync(command);
      });
    }
  }
}
```

**JavaScript Example:**
```javascript
import { execSync } from 'child_process';
import { AbstractInstallationProcedure } from '@alliage/module-installer';
import { z } from 'zod';

export class ShellProcedure extends AbstractInstallationProcedure {
  // The name of the procedure is the name of its property in the manifest
  getName() {
    return 'commands';
  }

  getParamsSchema() {
    // We expect a "commands" property in the "installationProcedures"
    // of the manifest with an array of strings as its value
    return z.array(z.string());
  }

  proceed(manifest, _modulePath) {
    const { commands } = manifest.installationProcedures;
    if (commands) {
      // Execute each command in the array
      commands.forEach(command => {
        execSync(command);
      });
    }
  }
}
```

##### State and questions

`proceed()` receives a third argument, the context of the installation:

- `context.state`: what `proceed()` returned the last time this module was installed, if anything. Return whatever your procedure needs to remember (it must be JSON): it is kept in the registration of the module, under the name of the procedure, and given back the next time and when the module is removed.
- `context.confirm(question)`: asks a [question](#questions) and resolves with `true` or `false`. Call it before overwriting or removing anything the user may have written.

##### Reverting a procedure

A procedure that leaves something in the project implements `revert()`, which is called with the same arguments when the module is [removed](#removing-a-module). It does nothing by default.

```typescript
export class EnvFileProcedure extends AbstractInstallationProcedure<typeof schema, string[]> {
  // ...

  async proceed(
    manifest: Manifest<{ envFile?: z.infer<typeof schema> }>,
    _modulePath: string,
    context: InstallationProcedureContext<string[]>,
  ) {
    const added = await addMissingVariables('.env.example', manifest.installationProcedures.envFile);
    // Kept for the removal, with what the previous installations added
    return [...(context.state ?? []), ...added];
  }

  async revert(
    _manifest: Manifest<{ envFile?: z.infer<typeof schema> }>,
    _modulePath: string,
    context: InstallationProcedureContext<string[]>,
  ) {
    if (await context.confirm('Remove the variables of the module from .env.example?')) {
      await removeVariables('.env.example', context.state ?? []);
    }
  }
}
```

After creating your procedure, register it as a service in your module:

**TypeScript Example:**
```typescript
import { AbstractLifeCycleAwareModule } from '@alliage/lifecycle';
import { ServiceContainer } from '@alliage/di';
import { ShellProcedure } from './shell-procedure.js';

export default class MyModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    // ...
  }

  registerServices(serviceContainer: ServiceContainer) {
    serviceContainer.registerService('shell_procedure', ShellProcedure, []);
  }
}
```

**JavaScript Example:**
```javascript
import { AbstractLifeCycleAwareModule } from '@alliage/lifecycle';
import { ShellProcedure } from './shell-procedure.js';

export default class MyModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    // ...
  }

  registerServices(serviceContainer) {
    serviceContainer.registerService('shell_procedure', ShellProcedure, []);
  }
}
```

Now other modules can use your installation procedure in their manifest:

```json
{
  "name": "my-alliage-module",
  "version": "0.1.0",
  // ...
  "alliageManifest": {
    // ...
    "installationProcedures": {
      "commands": [
        "tsc --init",
        "cp tsconfig.json tsconfig.prod.json",
        "cp tsconfig.json tsconfig.test.json"
      ]
    }
  }
}
```

#### File Copy Procedure

The module installer includes a built-in procedure for copying files from your module to the project:

```json
{
  "name": "my-alliage-module",
  "version": "0.1.0",
  // ...
  "alliageManifest": {
    // ...
    "installationProcedures": {
      "copyFiles": [
        // source (relative to module's path) - destination (relative to project's path)
        ["base-files/config.yaml", "config/my-module.yaml"]
      ]
    }
  }
}
```

This configuration copies `base-file/config.yaml` from the module directory to `config/my-module.yaml` in the project.

The source path supports wildcards and globbing patterns.

Both paths must be relative and cannot contain `..`: a module only copies files from its own directory into the project's. A manifest declaring anything else is refused.

A destination that already exists is kept: your configuration is never replaced by a default one. The procedure remembers which default file each destination was installed from, which tells, when a new version of the module changes that default:

| Your file | Does |
|---|---|
| is still the previous default | it is replaced by the new default |
| was modified | the differences are shown and you are [asked](#questions) whether to overwrite it |

The question is asked once for a given default file, not at each installation. A file installed before this was recorded (by an older version of the installer, or which was there before the module) is kept without a question.

When the module is removed, a file that is still its default one is removed; any other one, and a directory, only if you accept.

#### YAML Merge Procedure

A module can add what it needs to a YAML file of the project, typically the configuration file of another module:

```json
{
  "alliageManifest": {
    // ...
    "installationProcedures": {
      "mergeYaml": {
        "config/builder.yaml": {
          "tasks": [{ "name": "typescript", "params": { "projectPath": "./tsconfig.json" } }]
        }
      }
    }
  }
}
```

Each key is a file of the project (a relative path, without `..`, ending with `.yaml` or `.yml`), each value the fragment to merge into it:

- a key that is missing is added, with everything under it;
- the items of a list that are not in the file's list are appended to it;
- a value that is there and different is only replaced if you [accept](#questions);
- everything else stays as it is written, comments included.

A file that does not exist is skipped, and tried again at the next installation: list the module the file belongs to in your `dependencies` when you rely on it. A fragment is merged once: as long as it does not change, the following installations leave the file alone, so what you removed does not come back.

When the module is removed, what is still as the fragment says is taken out of the file, and the values it replaced are put back. What you changed since is left alone.

#### Message Procedure

Prints a message once the module is installed, for what the installation cannot do by itself:

```json
{
  "alliageManifest": {
    // ...
    "installationProcedures": {
      "message": "Set the MONGODB_URL environment variable before starting the application."
    }
  }
}
```

## Events

Each event has its own class, which is what you listen with, in the `getEventHandlers()` of a module or of an [events listener](../events-listener-loader):

```ts
import { on } from '@alliage/lifecycle';
import { InstallationPhaseStartEvent } from '@alliage/module-installer';

getEventHandlers() {
  return [
    on(InstallationPhaseStartEvent, (event) => {
      // `event` is a InstallationPhaseStartEvent: event.getManifest(), event.setManifest()…
    }),
  ];
}
```

The tables below give each class with the name its events are emitted under.

### Installation Events

| Event class | Name | Description |
|---|---|---|
| [InstallationPhasesInitEvent](#installationphasesinitevent) | `@module-installer/EVENTS/BEFORE_COPY_ALL` | Triggered at the beginning of installation, allows defining available and default phases |
| [InstallationSchemaValidationEvent](#installationschemavalidationevent) | `@module-installer/EVENTS/SCHEMA_VALIDATION` | Triggered before manifest validation |
| [InstallationPhaseStartEvent](#installationphasestartevent) | `@module-installer/EVENTS/PHASE_START` | Triggered before an installation phase |
| [InstallationPhaseEndEvent](#installationphaseendevent) | `@module-installer/EVENTS/PHASE_END` | Triggered after an installation phase |
| [ModuleUninstalledEvent](#moduleuninstalledevent) | `@module-installer/EVENTS/UNINSTALLED` | Triggered once a module is removed |

#### InstallationPhasesInitEvent

This event provides:

- `getAvailablePhases(): string[]`: Returns available installation phases
- `getDefaultPhases(): string[]`: Returns default phases (used when not explicitly defined in install script arguments)
- `getEnv(): string`: Returns the current environment
- `setAvailablePhases(phases: string[]): InstallationPhasesInitEvent`: Redefines available phases
- `setDefaultPhases(phases: string[]): InstallationPhasesInitEvent`: Redefines default phases

#### InstallationSchemaValidationEvent

This event provides:

- `getModuleName(): string`: Returns the name of the module being installed
- `getCurrentPhase(): string`: Returns the installation phase about to execute, or `removal` (the exported `REMOVAL_PHASE`) when the manifest is validated to remove the module
- `getNextPhases(): string[]`: Returns the list of phases to execute afterward
- `getManifest(): object`: Returns the manifest content of the module being installed
- `getExtendedPropertiesSchemas(): object`: Gets the `installationProcedures` property validation schema
- `getEnv(): string`: Returns the current environment
- `setExtendedPropertiesSchemas(schema: object): InstallationSchemaValidationEvent`: Redefines the `installationProcedures` property validation schema

#### InstallationPhaseStartEvent

This event provides:

- `getModuleName(): string`: Returns the name of the module being installed
- `getModulePath(): string`: Returns the path of the module being installed
- `getPackageInfo(): object`: Returns the content of the module's `package.json` file
- `getManifest(): object`: Returns the content of the module's manifest
- `getCurrentPhase(): string`: Returns the installation phase about to execute
- `getNextPhases(): string[]`: Returns the list of phases to execute afterward
- `getEnv(): string`: Returns the current environment
- `setManifest(manifest: object): InstallationPhaseStartEvent`: Redefines the module's manifest
- `setCurrentPhase(phase: string): InstallationPhaseStartEvent`: Redefines the installation phase about to execute
- `setNextPhases(phases: string[]): InstallationPhaseStartEvent`: Redefines the phases to execute afterward

#### InstallationPhaseEndEvent

This event provides:

- `getModuleName(): string`: Returns the name of the module being installed
- `getModulePath(): string`: Returns the path of the module being installed
- `getPackageInfo(): object`: Returns the content of the module's `package.json` file
- `getManifest(): object`: Returns the content of the module's manifest
- `getCurrentPhase(): string`: Returns the installation phase that was executed
- `getNextPhases(): string[]`: Returns the list of phases to execute afterward
- `getEnv(): string`: Returns the current environment

#### ModuleUninstalledEvent

This event provides:

- `getModuleName(): string`: Returns the name the module was registered under
- `getEnv(): string`: Returns the current environment

### File Copy Events

| Event class | Name | Description |
|---|---|---|
| [FileCopyBeforeCopyAllEvent](#filecopybeforecopyallevent) | `@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/BEFORE_COPY_ALL` | Triggered before the file copy procedure executes |
| [FileCopyAfterCopyAllEvent](#filecopyaftercopyallevent) | `@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/AFTER_COPY_ALL` | Triggered after the file copy procedure completes |
| [FileCopyBeforeCopyFileEvent](#filecopybeforecopyfileevent) | `@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/BEFORE_COPY_FILE` | Triggered before a specific file is copied |
| [FileCopyAfterCopyFileEvent](#filecopyaftercopyfileevent) | `@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/AFTER_COPY_FILE` | Triggered after a specific file is copied |

#### FileCopyBeforeCopyAllEvent

This event provides:

- `getModulePath(): string`: Returns the path of the module being installed
- `getFilesToCopy(): [string, string][]`: Returns the list of files to copy
- `setModulePath(path: string): FileCopyBeforeCopyAllEvent`: Redefines the module path
- `setFilesToCopy(filesToCopy: [string, string][]): FileCopyBeforeCopyAllEvent`: Redefines the list of files to copy

#### FileCopyAfterCopyAllEvent

This event provides:

- `getModulePath(): string`: Returns the path of the module being installed
- `getCopiedFiles(): [string, string][]`: Returns the list of files that were copied

#### FileCopyBeforeCopyFileEvent

This event provides:

- `getModulePath(): string`: Returns the path of the module being installed
- `getSourceFile(): string`: Returns the absolute path of the source file
- `getDestination(): string`: Returns the absolute path of the destination
- `setSourceFile(path: string): FileCopyBeforeCopyFileEvent`: Redefines the path of the source file
- `setDestination(path: string): FileCopyBeforeCopyFileEvent`: Redefines the path of the destination

#### FileCopyAfterCopyFileEvent

This event provides:

- `getModulePath(): string`: Returns the path of the module being installed
- `getSourceFile(): string`: Returns the absolute path of the source file
- `getDestination(): string`: Returns the absolute path of the destination
