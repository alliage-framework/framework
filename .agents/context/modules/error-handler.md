---
name: modules-error-handler
description: 'How uncaught errors are printed, why only the main script installs the handlers, and what the output format means for tests.'
---

# Error handler

`packages/error-handler`: one file, no dependency on other modules (it extends
`AbstractModule` and has an empty manifest `dependencies`).

During the kernel `init` it subscribes to the process's `unhandledRejection`
and `uncaughtException` and prints the error to stderr with `chalk`:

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
- Own properties are printed, so an error class with public fields documents
  itself; this is what makes validation errors (`ConfigurationSchemaValidationError`,
  `TaskParamsValidationError`) readable in a terminal.
- The output is colored unless colors are disabled. The core integration
  suite asserts on the plain text and forces `FORCE_COLOR=0`
  ([testing](/.agents/context/project/testing.md#integration-tests)).

## Related

- [modules/processes.md](/.agents/context/modules/processes.md)
- [framework/kernel.md](/.agents/context/framework/kernel.md)
