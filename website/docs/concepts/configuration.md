---
sidebar_position: 5
title: Configuration
---

# Configuration

> **The question this page answers:** where do the settings of an application live, and how do they reach the code?

## The principle: settings are not code

A port number, an API URL, a list of supported languages: these values change between your machine, the test server and production, while the code stays the same. Alliage keeps them in YAML files, in the `config/` folder, and hands them to the classes that need them.

## One file per module

Each module that can be configured owns one file, named after it:

```text
config/
├── builder.yaml        # @alliage/builder
├── logger.yaml         # @alliage/logger
├── parameters.yaml     # @alliage/parameters-loader (yours)
├── services.yaml       # @alliage/service-loader
└── webserver.yaml      # @alliage/webserver (web templates)
```

You do not create these files: [installing a module](./modules.md#adding-a-module) copies its default configuration into `config/`. From then on the file belongs to your application, and you edit it freely.

All of them are loaded by the same module, `@alliage/config-loader`, during the [initialization](./lifecycle.md#the-initialization-step-by-step).

### Files are validated at startup

Each module describes the shape of its file with a schema. When the application starts, every file is checked against it, and the application **refuses to start** if one of them is invalid:

```yaml title="config/services.yaml"
basePath: dist
path:              # a typo: the option is "paths"
  - "services/**/*"
```

A missing option, a value of the wrong type or a misspelled name is an error that names the file and the option. It is not silently ignored, so a configuration mistake cannot hide until the day the option matters.

A few files are open by design and accept keys their module does not know: `parameters.yaml`, which is yours, and the ones of the web server.

:::tip[Completion in your editor]
The first line of each configuration file points to a JSON Schema shipped with the module:

```yaml
# yaml-language-server: $schema=../node_modules/@alliage/webserver/dist/schemas/webserver.json
```

Editors that support the YAML language server (VS Code, JetBrains IDEs, Neovim…) use it to complete and check the file as you type.
:::

## Your own settings: `parameters.yaml`

`config/parameters.yaml` is the file reserved for your application. Its structure is entirely up to you:

```yaml title="config/parameters.yaml"
greeting:
  defaultLanguage: en
  messages:
    en: "Hello, {name}!"
    fr: "Bonjour {name} !"
```

## From a file to a constructor

Once loaded, each file becomes a **parameter** of the service container, named after the file. A service asks for a value with the `parameter` dependency and a path:

```typescript title="src/services/message-factory.ts"
import { parameter } from "@alliage/di";
import { Service } from "@alliage/service-loader";

@Service("message_factory", [
  parameter("parameters.greeting.messages"),
  parameter("parameters.greeting.defaultLanguage"),
])
export default class MessageFactory {
  constructor(
    private readonly messages: Record<string, string>,
    private readonly defaultLanguage: string,
  ) {}
}
```

The path starts with the name of the file (`parameters`), then follows the keys of the YAML. The same works for the configuration of any module: `parameter("webserver.port")` is the port of the web server.

Note what the class looks like: it receives two plain values. It does not know that a YAML file exists, which keeps it as easy to test as any other service:

```typescript
new MessageFactory({ en: "Hi {name}" }, "en");
```

:::info[Typing your parameters]
`parameters.yaml` is free-form, so its values are untyped by default. You can describe your file once, in a declaration file of your application:

```typescript title="src/parameters.d.ts"
declare module "@alliage/parameters-loader" {
  interface ApplicationParameters {
    greeting: { defaultLanguage: string; messages: Record<string, string> };
  }
}
```

and read it through the definition the module exports, with a function that selects the value:

```typescript
import { parameter } from "@alliage/di";
import { config as parameters } from "@alliage/parameters-loader";

parameter(parameters, (p) => p.greeting.defaultLanguage); // a string
```

The description is trusted: the file itself is only checked to be an object. The configuration of the other modules needs nothing of the sort, it is typed from their schema.
:::

## Values that depend on where the application runs

Secrets and machine-specific values do not belong in a file that is committed. Any value of any configuration file can be read from an **environment variable** instead:

```yaml title="config/parameters.yaml"
api:
  url: "$(API_URL)"
  timeout: "$(API_TIMEOUT:number?3000)"
  debug: "$(API_DEBUG:boolean?false)"
```

The syntax is `$(NAME:type?default)`:

| Part | Meaning |
|---|---|
| `NAME` | The environment variable to read |
| `:type` | Optional. `string` (the default), `number`, `boolean`, `array` (comma-separated values) or `json` |
| `?default` | Optional. The value used when the variable is not set |

Two rules to keep in mind:

- The placeholder must be the **whole value**. `"http://$(HOST)/api"` is not replaced.
- A required option whose variable is missing, with no default, fails the validation at startup. Again, loudly and early.

You have already seen this syntax: `config/services.yaml` uses it to choose between `src` and `dist`.

## What configuration is not

Configuration describes *values*. It does not wire services together and it does not contain logic: those belong in the code, where TypeScript can check them. If you feel the need for a condition in a YAML file, it is usually a sign that a service should make that decision.

## What to remember

- Each module has **one YAML file** in `config/`, copied there when the module is installed.
- Files are **validated at startup**; an unknown or invalid option stops the application.
- **`parameters.yaml`** is for your own settings.
- A service receives a value with **`parameter("<file>.<path>")`**, and stays unaware of the file.
- **`$(NAME:type?default)`** reads a value from the environment.

**Practise it:** [External configuration](../tutorial/external-configuration.md) in the CLI tutorial.

Next: how modules, and your own services, talk to each other.
