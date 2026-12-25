---
name: modules-error-handler
description: 'How uncaught errors are printed, why only the main script installs the handlers, and what the output format means for tests.'
---

# Error handler

`packages/error-handler`: one file. It extends `AbstractModule` and depends on
`di` and `logger` (so it is loaded after them, and after what they depend on).

During the kernel `init` it subscribes to the process's `unhandledRejection`
and `uncaughtException`. An uncaught error is then:

- **logged**, as one `fatal` record `Uncaught error` under the `error-handler`
  scope with the error in a field, when the logger is configured and that
  level is enabled — in production the error is then one JSON line among the
  others, with its type, stack, own properties and causes;
- **printed** to stderr with `chalk` otherwise, as it always was:


```text
DummyError: A dummy error occured        ← class name and message, highlighted
prop1:                                   ← every own property except message and stack
test_prop1
stack trace:
Error: A dummy error occured
    at …
```

- **Only when `is_main_script` is `true`.** The module installer runs nested
  install scripts in the same process
  ([phases](/.agents/context/modules/module-installer.md#phases)); each would
  add another pair of process-wide listeners.
- It **displays** and sets `process.exitCode` to 1, without exiting. Listening
  to these events is what stops Node.js from ending with a failure by itself:
  without the exit code, a failed `build` or `install` printed its error and
  ended with 0, which a CI reads as a success. When the process manager is
  loaded (`run`), its own handlers terminate the process with exit code 1
  ([processes](/.agents/context/modules/processes.md#what-this-implies)). The
  two modules are independent.
- **The printed form is what startup failures get**: the logger is only
  configured at the end of the initialization, so an invalid configuration,
  a missing module or a service that cannot be registered is displayed for
  the person at the terminal. It is also the fallback when the level is
  `silent`: an uncaught error is never swallowed
  ([why](/.agents/context/modules/logging.md#writing-logs-in-a-module)).
- The factory is looked up with `getAllInstancesOf(LoggerFactory)`, which
  returns nothing instead of throwing before the logger registered it.
- A thrown value that is not an `Error` is printed as it is, under
  `An uncaught value was thrown:` (it used to print nothing).
- Own properties are printed, so an error class with public fields documents
  itself; this is what makes validation errors (`ConfigurationSchemaValidationError`,
  `TaskParamsValidationError`) readable in a terminal.
- The output is colored unless colors are disabled. The core integration
  suite asserts on the plain text and forces `FORCE_COLOR=0`
  ([testing](/.agents/context/project/testing.md#integration-tests)).

## Related

- [modules/processes.md](/.agents/context/modules/processes.md)
- [framework/kernel.md](/.agents/context/framework/kernel.md)
