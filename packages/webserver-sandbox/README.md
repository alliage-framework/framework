# Alliage Webserver Sandbox

Tool to perform integration tests on Alliage webserver applications.

## Description

`@alliage/webserver-sandbox` extends the [`@alliage/sandbox`](../sandbox) package to provide specialized testing capabilities for Alliage webserver applications. It allows you to:

- Start and stop webserver instances in isolated sandbox environments
- Make HTTP requests to the server, checked by the compiler against the routes of the application when you give them ([typed requests](#typed-requests))
- Perform end-to-end integration tests on web applications
- Check that a webserver adapter does what the webserver module expects from it ([adapter conformance](#adapter-conformance))

## Installation

```bash
npm install --save-dev @alliage/webserver-sandbox
# or
yarn add -D @alliage/webserver-sandbox
```

## Usage

### Basic Example

```typescript
import { Sandbox } from '@alliage/sandbox';
import { WebserverSandbox } from '@alliage/webserver-sandbox';

async function runWebserverTests() {
  // Create a base sandbox instance
  const sandbox = new Sandbox({
    scenarioPath: './path/to/test/scenario',
  });

  // Create webserver sandbox wrapper
  const webserverSandbox = new WebserverSandbox(sandbox);

  // Initialize the sandbox
  await sandbox.init();

  try {
    // Start the webserver
    await webserverSandbox.start();

    try {
      // Make HTTP requests to test endpoints
      const client = webserverSandbox.getClient();
      const response = await client.get('/api/health');

      console.log('Health check:', response.data);
    } finally {
      // Only a server that has started can be stopped
      await webserverSandbox.stop();
    }
  } finally {
    // Clean up
    await sandbox.clear();
  }
}
```

### Using with Vitest/Jest

Here's a comprehensive example using the webserver sandbox with Vitest for integration testing:

```typescript
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { Sandbox } from '@alliage/sandbox';
import { WebserverSandbox } from '@alliage/webserver-sandbox';

describe('Webserver Integration Tests', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });

  const webserverSandbox = new WebserverSandbox(sandbox);

  beforeAll(async () => {
    // Initialize the sandbox environment
    await sandbox.init();
  });

  afterAll(async () => {
    // Clean up webserver and sandbox
    await webserverSandbox.stop();
    await sandbox.clear();
  });

  it('should start a webserver and respond to basic requests', async () => {
    // Start the webserver
    await webserverSandbox.start();

    // Make a GET request to the root endpoint
    const response = await webserverSandbox.getClient().get('/');

    expect(response.status).toBe(200);
    expect(response.data).toEqual({ message: 'Hello world!' });
  });
});
```

### API Reference

#### Constructor

```typescript
new WebserverSandbox<Routes>(sandbox: Sandbox)
```

| Parameter | Type    | Description                                    |
|-----------|---------|------------------------------------------------|
| sandbox   | Sandbox | The [Sandbox](../sandbox) instance to wrap. It must be initialized (`sandbox.init()`) before `start()` is called |

`Routes` is optional: it is the type of the routes of the application, which [`request()`](#typed-requests) is checked against.

`WebserverSandbox.create<Routes>(sandbox)` does the same.

#### Methods

##### `start(options?: StartOptions): Promise<void>`

Starts the webserver in the sandbox environment, and resolves once it accepts connections on its port.

```typescript
interface StartOptions {
  port?: number;                   // Port to start the server on (a free one by default)
  environment?: string;            // Environment to run the application in (default: 'production')
  isSecure?: boolean;              // Whether the server uses HTTPS (default: false)
  timeout?: number;                // Time given to the server to start, in milliseconds (default: 5000)
  commandOptions?: CommandOptions; // Options of the sandbox command, such as `env`
}
```

The sandbox does not read what the application writes to know that it is started: it tries to connect to the port. Your application is free to write anything, or nothing, on its standard output.

When the server does not start, `start()` rejects with an error carrying what the application wrote, in its `stdout` and `stderr` properties:

| Error | When |
|---|---|
| `ServerExitedError` | The application exited before listening (invalid configuration, error at startup...). Raised as soon as it exits. |
| `TimeoutExceededError` | The application is still running after `timeout` and nothing listens on the port. |

It also rejects, before running the application, when the port is already in use.

##### `stop(): Promise<void>`

Kills the process of the webserver and resolves once it has ended.

##### `getClient(): AxiosInstance`

Returns an HTTP client (Axios instance) whose base URL is the one of the running webserver: `http://localhost:<port>`, or `https://localhost:<port>` when started with `isSecure`.

Like any Axios instance, it rejects on a `4xx` or `5xx` response: to assert on an error response, catch the error or pass `validateStatus: () => true`.

```typescript
// Example usage
const client = webserverSandbox.getClient();

// GET request
const getResponse = await client.get('/api/users');

// POST request with data
const postResponse = await client.post('/api/users', {
  name: 'John Doe',
  email: 'john@example.com'
});

// PUT request
const putResponse = await client.put('/api/users/1', {
  name: 'Jane Doe'
});

// DELETE request
const deleteResponse = await client.delete('/api/users/1');
```

##### `request(route, input?, config?): Promise<AxiosResponse>`

Sends a request to a route of the application, named by its method and its path: see [typed requests](#typed-requests).

##### `getProcess(): ChildProcess`

Returns the child process the webserver runs in, to read what it writes or to send it a signal.

`stop()`, `getClient()`, `request()` and `getProcess()` throw an error (`Server has not been started yet.`) until `start()` has resolved.

### Typed requests

`request()` names a route as the application declares it — its method and its path, parameters included — and takes the parts of the request apart:

```typescript
const response = await webserverSandbox.request(
  'PUT /api/users/:id',
  {
    params: { id: 42 },           // replaces ":id" in the path, encoded
    query: { notify: true },      // the query string; arrays are sent as "tags[]=a&tags[]=b"
    body: { name: 'Jane Doe' },   // sent as JSON
  },
  { headers: { Authorization: 'Bearer token' } }, // optional: anything else Axios accepts
);
```

Give the sandbox the type of the routes of the application and the compiler checks every call: the route must exist, each part must have the type the route accepts, and `response.data` has the type the route answers.

```typescript
import { WebserverSandbox } from '@alliage/webserver-sandbox';

type Api = {
  'PUT /api/users/:id': {
    params: { id: number };
    query: { notify?: boolean };
    body: { name: string };
    response: { id: number; name: string };
  };
  'GET /api/health': { response: { status: string } };
};

const webserverSandbox = new WebserverSandbox<Api>(sandbox);

await webserverSandbox.request('GET /api/health');                  // no input needed
await webserverSandbox.request('GET /api/unknown');                 // error: not a route
await webserverSandbox.request('PUT /api/users/:id', {
  params: { id: 42 },
  body: { name: 42 },                                               // error: not a string
});
```

- A route declares the parts it has among `params`, `query`, `body` and `response` (the `Routes` type is a record of them). A part in which nothing is required can be left out of the call, and so can the whole input when no part is required.
- **You do not have to write this type by hand** when the application declares its endpoints with [@alliage/rest-api](../rest-api#testing-typed-requests-with-the-sandbox): `RoutesOf<typeof contracts>` makes it from the contracts.
- Without a type, `request()` accepts any route and any input, and answers `unknown` data.
- Only the `:name` parameters of a path are replaced. For a path with a wildcard or an optional group, and for a request the types refuse on purpose — to test how the application answers an invalid one — use `getClient()`.
- Like `getClient()`, it rejects on a `4xx` or `5xx` response unless given `validateStatus`. The data of such a response is not what the type says: the type is the one of the successful response.

## Adapter conformance

For the authors of a [webserver adapter](../webserver#custom-adapters). `adapterConformanceCases` is the list of what the webserver module expects from any adapter, each case being a `name` and a `run` function. A case builds a request listener with the adapter, serves it on a free port, sends real HTTP requests to it, and rejects with an `AssertionError` saying what the adapter got wrong.

Run every case in the tests of the adapter — the cases need no sandbox and no application:

```typescript
import { it } from 'vitest';
import { adapterConformanceCases } from '@alliage/webserver-sandbox';

import { CustomAdapter } from '../adapter.js';

it.each(adapterConformanceCases)('$name', ({ run }) => run(() => new CustomAdapter()));
```

They do not depend on a test runner: `run` returns a promise, which any runner can await.

What the cases cover:

| | |
|---|---|
| **Routing** | each request goes to the first route matching its method and path, once; the requests that match no route go to the fallback, unanswered; the `:name` parameters are decoded |
| **Request** | method, URL, path, headers, protocol, host name, query string; the body is left unread in the stream and kept once set; extra payload |
| **Response** | status, headers and body sent when the response ends; objects sent as JSON, strings and buffers as they are; `send()`; redirections; cookies set and cleared |

Not covered, because the answer belongs to the HTTP library and to its settings: content negotiation, request cookies, freshness, proxies, attachments.
