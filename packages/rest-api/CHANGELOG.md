## 1.0.0-beta.15 (2026-12-28)

### 🚀 Features

- **webserver:** accept route decorators on an action held by a property ([aa23eb7](https://github.com/alliage-framework/framework/commit/aa23eb7))
- **rest-api:** add implement(), which types an action from its contract ([b48fb65](https://github.com/alliage-framework/framework/commit/b48fb65))
- **rest-api:** let an action return the response of its contract without declaring it ([2c2a205](https://github.com/alliage-framework/framework/commit/2c2a205))
- **rest-api:** give the contracts to the webserver sandbox with routesOf ([f1030d2](https://github.com/alliage-framework/framework/commit/f1030d2))
- **webserver-sandbox:** expose a method for each route, named after it ([debca6f](https://github.com/alliage-framework/framework/commit/debca6f))
- **rest-api:** type the requests of the webserver sandbox with the contracts ([ada3b03](https://github.com/alliage-framework/framework/commit/ada3b03))
- **rest-api:** convert oRPC contracts with fromORPCContract ([0d32a1b](https://github.com/alliage-framework/framework/commit/0d32a1b))
- **service-loader:** type the names of the services of the application ([0c1e109](https://github.com/alliage-framework/framework/commit/0c1e109))
- **module-installer:** type the names of the modules registered by a path ([027f924](https://github.com/alliage-framework/framework/commit/027f924))
- **service-loader:** add the services build task, which compiles the list of services ([387ed04](https://github.com/alliage-framework/framework/commit/387ed04))
- **service-loader:** compile the list of services to JavaScript for production ([7b95434](https://github.com/alliage-framework/framework/commit/7b95434))
- **builder:** add the config task, which compiles the configuration ([bd07699](https://github.com/alliage-framework/framework/commit/bd07699))
- **config-loader:** compile the configuration to JavaScript for production ([d09298d](https://github.com/alliage-framework/framework/commit/d09298d))
- **queue:** declare jobs once and type both sides ([c0fadeb](https://github.com/alliage-framework/framework/commit/c0fadeb))
- **queue-nats:** add the NATS JetStream adapter of the queue ([0142345](https://github.com/alliage-framework/framework/commit/0142345))
- **queue-rabbitmq:** add the RabbitMQ adapter of the queue ([59c9fac](https://github.com/alliage-framework/framework/commit/59c9fac))
- **queue:** add the queue module and its BullMQ adapter ([535f8d3](https://github.com/alliage-framework/framework/commit/535f8d3))
- **response-cache:** leave the requests with credentials out of the cache by default ([6852552](https://github.com/alliage-framework/framework/commit/6852552))
- **response-cache:** add the response cache module ([749902d](https://github.com/alliage-framework/framework/commit/749902d))
- **throttler:** add the throttler module ([6de796e](https://github.com/alliage-framework/framework/commit/6de796e))
- **guard:** add the guard module ([abf6f2c](https://github.com/alliage-framework/framework/commit/abf6f2c))
- **cache:** add the cache module ([54859bf](https://github.com/alliage-framework/framework/commit/54859bf))
- **webserver:** let a PRE_CONTROLLER listener answer, and decorators describe a route ([3bc6a7a](https://github.com/alliage-framework/framework/commit/3bc6a7a))
- **lifecycle:** give listeners a priority ([7734039](https://github.com/alliage-framework/framework/commit/7734039))
- ⚠️  **webserver-sandbox:** know the server is started from its port ([b44b885](https://github.com/alliage-framework/framework/commit/b44b885))
- ⚠️  **webserver:** own the request pipeline and narrow the adapter contract ([edfe651](https://github.com/alliage-framework/framework/commit/edfe651))
- ⚠️  install a whole project, check it, remove modules, and follow their default files ([747f219](https://github.com/alliage-framework/framework/commit/747f219))
- ⚠️  log what the web modules do, with an id for each request ([f4c28a3](https://github.com/alliage-framework/framework/commit/f4c28a3))
- ⚠️  log what the core modules do, and add the logger to the templates ([8d566fc](https://github.com/alliage-framework/framework/commit/8d566fc))
- **logger:** add the logger module ([370f792](https://github.com/alliage-framework/framework/commit/370f792))
- **di:** add branches and the derived dependency ([c9092ab](https://github.com/alliage-framework/framework/commit/c9092ab))
- ⚠️  remove the name-based event API and the enums of event names ([d730d41](https://github.com/alliage-framework/framework/commit/d730d41))
- ⚠️  declare the events of the web modules once, with defineEvent ([f5e770e](https://github.com/alliage-framework/framework/commit/f5e770e))
- ⚠️  declare the events of the core modules once, with defineEvent ([8ef613b](https://github.com/alliage-framework/framework/commit/8ef613b))
- **lifecycle:** type events from their class and declare them once ([114a319](https://github.com/alliage-framework/framework/commit/114a319))
- **website:** redesign the home page, the navigation and the theme ([#21](https://github.com/alliage-framework/framework/pull/21))
- **builder:** export the events of the shell task ([4113cc0](https://github.com/alliage-framework/framework/commit/4113cc0))
- ⚠️  **config-loader:** ship a JSON Schema of every configuration file for editors ([#13](https://github.com/alliage-framework/framework/pull/13))
- ⚠️  **di:** type service names from what the installed modules provide ([#10](https://github.com/alliage-framework/framework/pull/10))
- declare configurations once and type their parameters ([#9](https://github.com/alliage-framework/framework/pull/9))
- **di:** check service dependencies against constructor parameters ([a4f2a09](https://github.com/alliage-framework/framework/commit/a4f2a09))
- ⚠️  **rest-api:** declare endpoints as contracts instead of inferring them from types ([ab5ffac](https://github.com/alliage-framework/framework/commit/ab5ffac))
- ⚠️  validate configurations, task params and manifests with Zod 4 ([755da6b](https://github.com/alliage-framework/framework/commit/755da6b))
- **create-app-cli:** fetch the distributions from the monorepo ([881442c](https://github.com/alliage-framework/framework/commit/881442c))

### 🩹 Fixes

- **ci:** read the client id of the release app from the variables ([901dbac](https://github.com/alliage-framework/framework/commit/901dbac))
- **ci:** push a release as the release app of the organization ([09ca597](https://github.com/alliage-framework/framework/commit/09ca597))
- **ci:** push a release with a token that may write to the protected branch ([34cb0d9](https://github.com/alliage-framework/framework/commit/34cb0d9))
- **ci:** let the Release workflow version without publishing ([87c549f](https://github.com/alliage-framework/framework/commit/87c549f))
- **rest-api:** do not validate a request another listener already answered ([aabecfa](https://github.com/alliage-framework/framework/commit/aabecfa))
- **framework:** load a module registered by the path of a directory ([cd6cbc3](https://github.com/alliage-framework/framework/commit/cd6cbc3))
- **framework:** make an argument with a falsy default value optional ([915d6a5](https://github.com/alliage-framework/framework/commit/915d6a5))
- **di:** reset a service whose instantiation failed ([63d3fd3](https://github.com/alliage-framework/framework/commit/63d3fd3))
- **lifecycle:** unsubscribe the right listener ([1cf5cc4](https://github.com/alliage-framework/framework/commit/1cf5cc4))
- **dists:** install the module installer in production ([295504d](https://github.com/alliage-framework/framework/commit/295504d))
- **framework:** do not import the modules the environment excludes ([92713b8](https://github.com/alliage-framework/framework/commit/92713b8))
- **dists:** do not fail the install script on an argument that is not a package name ([62c3693](https://github.com/alliage-framework/framework/commit/62c3693))
- **create-app-cli:** clone the templates in a new private directory and upgrade simple-git ([8a45fdf](https://github.com/alliage-framework/framework/commit/8a45fdf))
- **typescript:** exit with the status of the command run with --use-typescript ([225392d](https://github.com/alliage-framework/framework/commit/225392d))
- ⚠️  **config-loader:** do not read a boolean environment variable that is not set as false ([6ab296c](https://github.com/alliage-framework/framework/commit/6ab296c))
- **module-installer:** refuse copyFiles paths leaving the module or the project ([47902cd](https://github.com/alliage-framework/framework/commit/47902cd))
- **process-manager:** terminate a process only once ([51968ea](https://github.com/alliage-framework/framework/commit/51968ea))
- **error-handler:** end with a failure after an uncaught error ([362d9ac](https://github.com/alliage-framework/framework/commit/362d9ac))
- ⚠️  **rest-api:** limit the size of JSON bodies and never send an invalid response ([22894f5](https://github.com/alliage-framework/framework/commit/22894f5))
- **webserver:** honour applyBefore and applyAfter whatever is registered between two middlewares ([797dbb3](https://github.com/alliage-framework/framework/commit/797dbb3))
- **webserver-express:** let native middlewares refuse a request and stop keeping requests in memory ([10d80ea](https://github.com/alliage-framework/framework/commit/10d80ea))
- **typescript:** make the base tsconfig compatible with standard decorators ([c42b5be](https://github.com/alliage-framework/framework/commit/c42b5be))

### 🔥 Performance

- **module-installer:** load glob only when files are copied ([9b64e89](https://github.com/alliage-framework/framework/commit/9b64e89))
- **module-installer:** load the YAML parser only when a file is merged ([6bcd9b1](https://github.com/alliage-framework/framework/commit/6bcd9b1))

### ⚠️  Breaking Changes

- **webserver-sandbox:** the web process no longer writes "Webserver started - ([b44b885](https://github.com/alliage-framework/framework/commit/b44b885))

  Listening on: <port>" on the standard output; listen to
  AdapterServerStartedEvent, or read the "Server started" log.
  WebserverSandbox.start() rejects with a ServerExitedError, not a
  TimeoutExceededError, when the application exits before listening.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JaDe9MfnTreP5CBZZ1
- **webserver:** AbstractAdapter.initialize(), start(), stop() and ([edfe651](https://github.com/alliage-framework/framework/commit/edfe651))

  getNativeServer() are replaced by createRequestListener(); the server is
  available from AdapterServerInitializedEvent. A middleware handles errors
  only when handlesErrors() returns true: add `handlesErrors = () => true`
  to the middlewares whose apply() takes the error. The adapter name given
  to actions, contexts and events is "express" instead of
- `AbstractInstallationProcedure.proceed()` is typed with ([747f219](https://github.com/alliage-framework/framework/commit/747f219))

  the whole manifest and receives a context as third argument. The
  constructor of ModuleInstallerModule takes no argument anymore. An
  installation fails when a dependency of the manifest is neither
  registered nor an Alliage module that can be resolved. A default file
  that was not modified is replaced when its module changes it. The
  manifest of @alliage/typescript needs a module installer that knows
  `mergeYaml` and `message`, and an application whose `typescript` build
  task differs from the default one gets the default one added to its
  config/builder.yaml, once.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JdHeaZ5PpCg8najBHH
- the constructors of ExpressAdapter, WebProcess, ([f4c28a3](https://github.com/alliage-framework/framework/commit/f4c28a3))

  ErrorMiddleware and SchemaGenerator take a logger (or the logger factory
  for the adapter, before the environment). An application using these
  modules must have @alliage/logger installed and registered.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JbhtJmdY9bne6ZVQvE
- an application using one of these modules must install ([8d566fc](https://github.com/alliage-framework/framework/commit/8d566fc))

  and register @alliage/logger (`alliage-scripts install` does it as a
  dependency). The builder no longer prints `Running task: …` on the
  standard output: tasks are logged on the standard error.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JbhtJmdY9bne6ZVQvE
- events are subscribed and emitted through their class. ([d730d41](https://github.com/alliage-framework/framework/commit/d730d41))

  `{ [PROCESS_EVENTS.PRE_EXECUTE]: handler }` becomes
  `[on(PreExecuteEvent, handler)]`, `eventManager.on(NAME, listener)`
  becomes `eventManager.on(EventClass, listener)` and
  `eventManager.emit(event.getType(), event)` becomes
  `eventManager.emit(event)`. The enums of event names, the EventHandlers
  and LifeCycleEventHandlers types, AbstractLifeCycleEvent and
  AbstractEvent.getParams() are removed. The LifeCycle*Event classes become
  types, and the `args` field of the payload of the lifecycle events is
  renamed `arguments`, after its getter.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JaCo4EZYs5yq3FWhbj
- the events of webserver and rest-api are created with ([f5e770e](https://github.com/alliage-framework/framework/commit/f5e770e))

  their payload as an object, `new AdapterPreRequestEvent({ request,
  response, adapter })`, instead of positional arguments, and no longer
  have a getParams() static method.
  Listening to these events by name keeps working.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JaCo4EZYs5yq3FWhbj
- the events of these six modules are created with their ([8ef613b](https://github.com/alliage-framework/framework/commit/8ef613b))

  payload as an object, `new PreExecuteEvent({ process, args, env })`,
  instead of positional arguments, and no longer have a getParams() static
  method. The abstract classes they extended (AbstractConfigEvent,
  AbstractConfigPostFileParseEvent, AbstractFileCopyEvent,
  AbstractConfigureEvent, AbstractExecuteEvent, AbstractTerminateEvent) are
  removed. The `eventHandlers` of a configuration definition is a list of
  bindings instead of a map by event name. The `payload` field of
  TerminateEventPayload is renamed `signalPayload`, after its getter.
  Listening to these events by name keeps working.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JaCo4EZYs5yq3FWhbj
- **config-loader:** "$(NAME:boolean)" stays undefined when NAME is not set ([6ab296c](https://github.com/alliage-framework/framework/commit/6ab296c))

  and has no default, instead of being false: a required option is reported
  as missing. Use "$(NAME:boolean?false)" to keep the previous behaviour.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JcDASTKGSTBZxXWxGF
- **rest-api:** a response that does not match its contract is no longer ([22894f5](https://github.com/alliage-framework/framework/commit/22894f5))

  sent as it is when "validation.responses.errors.returnErrors" is false. It
  is replaced by an error with the configured status code; "returnErrors" only
  decides whether that error holds the validation errors.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JcDASTKGSTBZxXWxGF
- **config-loader:** in TypeScript, service(name) and getService(name) no ([#13](https://github.com/alliage-framework/framework/pull/13))

  longer accept a name that is not in the ServiceRegistry, and
  getService<T>() no longer takes a type argument. Applications need
  alliage-modules.d.ts in their tsconfig `include`.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JdDhD31LW2QcktToDp
  * feat(config-loader): ship a JSON Schema of every configuration file for editors
  Each module with a configuration now generates dist/schemas/<name>.json at
  build time with alliage-config-schemas, from the Zod schema it already gives
  defineConfig, and its default file references it with a yaml-language-server
  comment. Editors complete and check config/*.yaml; environment variable
  placeholders are accepted wherever a value is.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JbjjBTmYPNVgKjTHya
  * feat: load configurations from provides and reject unknown parameter names
  Modules list their defineConfig values in provides instead of subscribing
  loadConfig(config) themselves, so the generated alliage-modules.d.ts types
  their parameter names in applications. A parameter name the registry does
  not declare is now a compile error, like a service name.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JdDhD31LW2QcktToDp
  * feat(di): check service dependencies against constructor parameters
  Dependency descriptors carry the type of the value they inject, and
  registerService and @Service require one dependency per constructor
  parameter, in order and of a compatible type. instanceOf, allInstancesOf,
  getInstanceOf and getAllInstancesOf accept abstract classes and infer
  their result, which removes the `as Constructor` casts in the modules.
  service(name) and parameter(path) stay untyped (any) until names are
  typed from what the modules provide.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JaZZTppAsj2rP5de4H
  ---------
  Co-authored-by: Claude <noreply@anthropic.com>"
  M	.agents/context/README.md
  M	.agents/context/distribution/templates.md
  M	.agents/context/modules/configuration.md
  M	.agents/skills/add-config-option/SKILL.md
  M	dists/rest/config/builder.yaml
  M	dists/rest/config/parameters.yaml
  M	dists/rest/config/rest-api-openapi-specs.yaml
  M	dists/rest/config/rest-api.yaml
  M	dists/rest/config/services.yaml
  M	dists/rest/config/webserver-express.yaml
  M	dists/rest/config/webserver.yaml
  M	dists/standard/config/builder.yaml
  M	dists/standard/config/parameters.yaml
  M	dists/standard/config/services.yaml
  M	dists/web/config/builder.yaml
  M	dists/web/config/parameters.yaml
  M	dists/web/config/services.yaml
  M	dists/web/config/webserver-express.yaml
  M	dists/web/config/webserver.yaml
  M	integration-tests/core/main-scenario/__snapshots__/index.test.ts.snap
  M	packages/builder/base-files/config.yaml
  M	packages/builder/package.json
  M	packages/config-loader/README.md
  A	packages/config-loader/bin/config-schemas.js
  M	packages/config-loader/package.json
  A	packages/config-loader/src/__tests__/fixtures/dummy-package/package.json
  A	packages/config-loader/src/__tests__/fixtures/dummy-package/src/index.ts
  M	packages/config-loader/src/__tests__/helpers.test.ts
  A	packages/config-loader/src/__tests__/json-schema.test.ts
  M	packages/config-loader/src/helpers.ts
  M	packages/config-loader/src/index.ts
  A	packages/config-loader/src/json-schema.ts
  M	packages/parameters-loader/base-files/config.yaml
  M	packages/parameters-loader/package.json
  M	packages/rest-api/base-files/main-config.yaml
  M	packages/rest-api/base-files/openapi-specs-config.yaml
  M	packages/rest-api/package.json
  M	packages/rest-api/src/index.ts
  M	packages/service-loader/base-files/config.yaml
  M	packages/service-loader/package.json
  M	packages/webserver-express/base-files/config.yaml
  M	packages/webserver-express/package.json
  M	packages/webserver/base-files/config.yaml
  M	packages/webserver/package.json
  M	website/docs/tutorial-module/configuration.md
  M	website/docs/tutorial-module/distribution.md
- **di:** in TypeScript, service(name) and getService(name) no ([#10](https://github.com/alliage-framework/framework/pull/10))

  longer accept a name that is not in the ServiceRegistry, and
  getService<T>() no longer takes a type argument. Applications need
  alliage-modules.d.ts in their tsconfig `include`.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JdDhD31LW2QcktToDp
  * feat: load configurations from provides and reject unknown parameter names
  Modules list their defineConfig values in provides instead of subscribing
  loadConfig(config) themselves, so the generated alliage-modules.d.ts types
  their parameter names in applications. A parameter name the registry does
  not declare is now a compile error, like a service name.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JdDhD31LW2QcktToDp
  * feat(di): check service dependencies against constructor parameters
  Dependency descriptors carry the type of the value they inject, and
  registerService and @Service require one dependency per constructor
  parameter, in order and of a compatible type. instanceOf, allInstancesOf,
  getInstanceOf and getAllInstancesOf accept abstract classes and infer
  their result, which removes the `as Constructor` casts in the modules.
  service(name) and parameter(path) stay untyped (any) until names are
  typed from what the modules provide.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JaZZTppAsj2rP5de4H
  ---------
  Co-authored-by: Claude <noreply@anthropic.com>"
  M	.agents/context/README.md
  M	.agents/context/architecture/application-anatomy.md
  M	.agents/context/distribution/templates.md
  M	.agents/context/modules/configuration.md
  M	.agents/context/modules/dependency-injection.md
  M	.agents/context/modules/module-anatomy.md
  M	.agents/context/modules/module-installer.md
  M	.agents/context/modules/typescript.md
  M	.agents/context/project/conventions.md
  M	.agents/skills/add-config-option/SKILL.md
  M	.agents/skills/add-module/SKILL.md
  M	.agents/skills/update-templates/SKILL.md
  A	dists/rest/alliage-modules.d.ts
  A	dists/standard/alliage-modules.d.ts
  A	dists/web/alliage-modules.d.ts
  M	packages/builder/src/__tests__/index.test.ts
  M	packages/builder/src/index.ts
  M	packages/config-loader/README.md
  M	packages/config-loader/src/index.ts
  M	packages/di/README.md
  M	packages/di/src/__tests__/dependencies.test-d.ts
  M	packages/di/src/__tests__/dependencies.test.ts
  M	packages/di/src/__tests__/parameters.test-d.ts
  M	packages/di/src/__tests__/service-container.test.ts
  A	packages/di/src/__tests__/service-registry.test-d.ts
  M	packages/di/src/dependencies.ts
  M	packages/di/src/service-container.ts
  M	packages/events-listener-loader/src/index.ts
  M	packages/lifecycle/README.md
  M	packages/lifecycle/src/__tests__/module.test.ts
  M	packages/lifecycle/src/index.ts
  M	packages/lifecycle/src/module.ts
  M	packages/module-installer/README.md
  M	packages/module-installer/src/__tests__/index.test.ts
  A	packages/module-installer/src/__tests__/modules-types.test.ts
  M	packages/module-installer/src/index.ts
  A	packages/module-installer/src/modules-types.ts
  M	packages/parameters-loader/src/__tests__/index.test.ts
  M	packages/parameters-loader/src/index.ts
  M	packages/process-manager/README.md
  M	packages/process-manager/src/index.ts
  M	packages/rest-api/src/__tests__/index.test.ts
  M	packages/rest-api/src/index.ts
  M	packages/service-loader/README.md
  M	packages/service-loader/src/__tests__/index.test.ts
  M	packages/service-loader/src/decorators/__tests__/index.test-d.ts
  M	packages/service-loader/src/index.ts
  M	packages/typescript/README.md
  M	packages/typescript/base-files/tsconfig.json
  M	packages/typescript/integration-tests/main-scenario/__snapshots__/index.test.ts.snap
  M	packages/typescript/src/__tests__/index.test.ts
  M	packages/typescript/src/index.ts
  M	packages/webserver-express/src/__tests__/index.test.ts
  M	packages/webserver-express/src/index.ts
  M	packages/webserver/src/__tests__/index.test.ts
  M	packages/webserver/src/index.ts
  M	website/docs/tutorial-module/configuration.md
  M	website/docs/tutorial-module/mongodb-service.md
- **rest-api:** controllers must implement contracts; the `@Get`/`@Post` ([ab5ffac](https://github.com/alliage-framework/framework/commit/ab5ffac))

  decorators, `AbstractRequest<Params, Query, Body>` types and JSDoc tags are no
  longer read. Removed: the `rest:generate-schema` process, the
  `rest-generate-schema` build task, the `metadata` and `development` sections
  of `rest-api.yaml`, the `rest-metadata-manager` and `rest-validator` services,
  and `getMetadata()` on the events (replaced by `getContract()` /
  `getContracts()`). Validation errors are Zod issues instead of Ajv errors, the
  generated document is OpenAPI 3.1, and `zod` is now a peer dependency. See the
  migration section of the package README.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JeXM8U5cUabnyXWUHy
- `validators.jsonSchema` is removed; use `validators.zod` ([755da6b](https://github.com/alliage-framework/framework/commit/755da6b))

  with a Zod 4 schema. The exported `schema` of each module is a Zod schema.
  `AbstractTask.getParamsSchema()`,
  `AbstractInstallationProcedure.getParamsSchema()` and
  `InstallationSchemaValidationEvent` take Zod schemas instead of JSON
  schemas. The `errors` of `ConfigurationSchemaValidationError`,
  `TaskParamsValidationError` and `ManifestValidationError` are Zod issues
  instead of Ajv errors.
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018GW1JdMQJngx6PgZEzgUrL

### ❤️ Thank You

- Boris Lebon
- Boris LEBON
- Claude

# [1.0.0-beta.14](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.13...v1.0.0-beta.14) (2025-06-21)


### Bug Fixes

* **swagger-ui:** redirect when no trailing slash ([#14](https://github.com/alliage-framework/rest-api/issues/14)) ([b56bfd8](https://github.com/alliage-framework/rest-api/commit/b56bfd890c8a3a8f6845f30860f07731ea12a061))

# [1.0.0-beta.13](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.12...v1.0.0-beta.13) (2025-06-21)


### Features

* add Swagger UI ([#13](https://github.com/alliage-framework/rest-api/issues/13)) ([cbce304](https://github.com/alliage-framework/rest-api/commit/cbce30443daa63ac9e9be1ea0ff39f2507e6915c))

# [1.0.0-beta.12](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.11...v1.0.0-beta.12) (2025-06-04)


### Features

* fix pipeline ([1a3e403](https://github.com/alliage-framework/rest-api/commit/1a3e40390814cedc4682443527c802efab00f67f))

# [1.0.0-beta.11](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.10...v1.0.0-beta.11) (2025-02-26)


### Bug Fixes

* convert union types to oneOf instead of anyOf ([#11](https://github.com/alliage-framework/rest-api/issues/11)) ([c53c3c2](https://github.com/alliage-framework/rest-api/commit/c53c3c2cbc00a42f9a5809656e821845d6e60883))

# [1.0.0-beta.10](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.9...v1.0.0-beta.10) (2023-09-06)


### Bug Fixes

* request phase of the CORS middleware ([#10](https://github.com/alliage-framework/rest-api/issues/10)) ([b86e330](https://github.com/alliage-framework/rest-api/commit/b86e3306a2f97e4e1c0a33889f7c87e7a6ce94aa))

# [1.0.0-beta.9](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.8...v1.0.0-beta.9) (2023-09-05)


### Bug Fixes

* allowed origins management ([#9](https://github.com/alliage-framework/rest-api/issues/9)) ([91c886b](https://github.com/alliage-framework/rest-api/commit/91c886bb860eb76edb4b96e3542b18c092c4e3a2))

# [1.0.0-beta.8](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.7...v1.0.0-beta.8) (2023-08-29)


### Features

* add operationId and the rest:dump-schema process ([#8](https://github.com/alliage-framework/rest-api/issues/8)) ([60f20e0](https://github.com/alliage-framework/rest-api/commit/60f20e002725cfe9a19afbb87c873508bec70e09))

# [1.0.0-beta.7](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.6...v1.0.0-beta.7) (2023-08-22)


### Features

* fix openapi schema and handles responses descriptions ([#7](https://github.com/alliage-framework/rest-api/issues/7)) ([31d56db](https://github.com/alliage-framework/rest-api/commit/31d56db8f562ea83790006c12646ccd09e723fda))

# [1.0.0-beta.6](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.5...v1.0.0-beta.6) (2023-06-26)


### Bug Fixes

* handle unknown source file in json schema conversion ([#6](https://github.com/alliage-framework/rest-api/issues/6)) ([e7a5c12](https://github.com/alliage-framework/rest-api/commit/e7a5c120db76cc2c9146765e5e9cdc29bf1f41a6))

# [1.0.0-beta.5](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.4...v1.0.0-beta.5) (2023-06-23)


### Bug Fixes

* json schema converter ([#5](https://github.com/alliage-framework/rest-api/issues/5)) ([c7437d1](https://github.com/alliage-framework/rest-api/commit/c7437d105d04d0bc27b26d9eab91539e6f91cab2))

# [1.0.0-beta.4](https://github.com/alliage-framework/rest-api/compare/v1.0.0-beta.3...v1.0.0-beta.4) (2023-06-03)


### Bug Fixes

* openapi schema ([#4](https://github.com/alliage-framework/rest-api/issues/4)) ([758d7fb](https://github.com/alliage-framework/rest-api/commit/758d7fb233473e9c47522168bc722ba6c817cf6b))
