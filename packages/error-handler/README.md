# Alliage Error Handler

A robust module for gracefully displaying exceptions in your Alliage applications.

## Overview

The Error Handler module captures uncaught exceptions and unhandled promises. It reports them through [@alliage/logger](../logger) once the application is initialized, and displays them with rich formatting and detailed context before that, to simplify debugging.

## Dependencies

- [@alliage/di](../di)
- [@alliage/logger](../logger)

## Installation

```bash
yarn add @alliage/error-handler
```

Or with npm:

```bash
npm install @alliage/error-handler
```

## Registration

### Using the Module Installer (Recommended)

If you have [@alliage/module-installer](../module-installer) already installed, simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/error-handler
```

### Manual Registration

Alternatively, update your `alliage-modules.json` file by adding this entry:

```json
{
  // ... other modules
  "@alliage/error-handler": {
    "module": "@alliage/error-handler",
    "deps": ["@alliage/di", "@alliage/logger"],
    "envs": []
  }
}
```

## How It Works

Once installed and registered, the Error Handler works automatically without any additional configuration. It enhances error reporting by displaying:

- Error type (class name)
- Error message
- Complete stack trace
- Any custom properties added to the error object

## Creating Custom Errors

When developing Alliage modules, consider creating custom error classes with additional context to make debugging easier.

### JavaScript Example

```js
// customErrors.js
export class HttpError extends Error {
  constructor(status, body) {
    super('An HTTP error occurred');
    this.name = 'HttpError'; // Class name for better identification
    this.status = status;
    this.body = body;
  }
}

// Usage example
import { HttpError } from './customErrors.js';

// This error will be caught and displayed with the status and body properties
throw new HttpError(404, 'Resource not found');
```

### TypeScript Example

```ts
// customErrors.ts
export class HttpError extends Error {
  status: number;
  body: string;

  constructor(status: number, body: string) {
    super('An HTTP error occurred');
    this.name = 'HttpError'; // Class name for better identification
    this.status = status;
    this.body = body;
  }
}

// Usage example
import { HttpError } from './customErrors.js';

// This error will be caught and displayed with the status and body properties
throw new HttpError(404, 'Resource not found');
```

## Error Display Format

When an uncaught error occurs, the Error Handler formats the output to clearly show all available information:

- The error type and message displayed with a red background
- All custom properties listed with their values
- Complete stack trace for identifying the error source

This makes debugging significantly easier, especially for complex applications with custom error types.

A value that is thrown without being an `Error` is displayed as it is.

## With the logger

Once the logger is configured, which happens at the end of the initialization, an uncaught error is logged instead of being displayed: one record of level `fatal` under the `error-handler` scope, with the message `Uncaught error` and the error in the `error` field (its type, message, stack, custom properties and causes).

```text
{"level":"fatal","time":"2026-01-02T03:04:05.678Z","scope":"error-handler","error":{"type":"HttpError","message":"An HTTP error occurred","stack":"…","status":404,"body":"Resource not found"},"message":"Uncaught error"}
```

It then goes where the other logs go, in their format: one JSON line for a log collector in production, a readable block with `format: pretty`.

The display described above is still what you get:

- for an error that happens **during the initialization** (an invalid configuration file, a module that cannot be loaded), which is before the logger knows where to write;
- when the logger would not write the record, because the level of `config/logger.yaml` is `silent`.

An uncaught error is therefore always reported, one way or the other.

## Exit code

An uncaught error makes the command end with a failure (exit code `1`), so that a script or a CI pipeline running `alliage-scripts build` or `alliage-scripts install` stops when one of them fails.
