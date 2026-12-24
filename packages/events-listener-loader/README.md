# Alliage Events Listener Loader

Create event listeners in your Alliage application with minimal configuration and no need to build a full module.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/service-loader](../service-loader)

## Installation

Using yarn:

```bash
yarn add @alliage/events-listener-loader
```

Using npm:

```bash
npm install @alliage/events-listener-loader
```

## Registration

### Option 1: Using the Module Installer (Recommended)

If you have already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/events-listener-loader
```

### Option 2: Manual Registration

Alternatively, update your `alliage-modules.json` file by adding the following configuration:

```json
{
  // ... other modules
  "@alliage/events-listener-loader": {
    "module": "@alliage/events-listener-loader",
    "deps": [
      "@alliage/di",
      "@alliage/lifecycle",
      "@alliage/service-loader"
    ],
    "envs": []
  }
}
```

## Usage

To create an event listener, you need to:

1. Create a class that extends `AbstractEventsListener`
2. Implement the `getEventHandlers()` method
3. Register the class as a service using the `Service` decorator

### JavaScript Example

```js
// my-events-listener.js
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on, PreRunEvent } from '@alliage/lifecycle';
import { PostTerminateEvent } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

class MyEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [
      on(PreRunEvent, this.handlePreRun),
      on(PostTerminateEvent, this.handlePostTerminate),
    ];
  }

  handlePreRun = (event) => {
    process.stdout.write(`Test pre run (${event.getEnv()})\n`);
  };

  handlePostTerminate = () => {
    process.stdout.write('Test post terminate\n');
  };
}

export default Service('my_events_listener')(MyEventsListener);
```

### TypeScript Example

```ts
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on, PreRunEvent } from '@alliage/lifecycle';
import { PostTerminateEvent } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

@Service('my_events_listener')
export default class MyEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [
      on(PreRunEvent, this.handlePreRun),
      // The event is inferred from the class
      on(PostTerminateEvent, (event) => {
        process.stdout.write(`Test post terminate (${event.getSignal()})\n`);
      }),
    ];
  }

  handlePreRun = (event: PreRunEvent): void => {
    process.stdout.write(`Test pre run (${event.getEnv()})\n`);
  };
}
```

The `getEventHandlers()` method returns a list of bindings, each created with `on(EventClass, handler)`:
- `EventClass` is the class of the event you want to listen to
- `handler` is the function to call when that event occurs. It receives the event, typed from the class: a handler written for another event does not compile

Each handler can be synchronous or asynchronous. Write the handlers as arrow function properties (as above) when they use `this`.

### Listening by event name (deprecated)

`getEventHandlers()` can still return an object whose keys are event names and whose values are the handlers. Nothing is type-checked in this form, and it will be removed in a future version. It is the only way to listen to the events of a module that does not provide a class per event yet ([@alliage/webserver](../webserver) and [@alliage/rest-api](../rest-api)):

```ts
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { ADAPTER_EVENTS, AdapterServerStartedEvent } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

@Service('my_server_events_listener')
export default class MyServerEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return {
      [ADAPTER_EVENTS.SERVER_STARTED]: this.handleServerStarted,
    };
  }

  handleServerStarted = (event: AdapterServerStartedEvent): void => {
    process.stdout.write('Server started\n');
  };
}
```

A listener returns one form or the other, not a mix of both.

## Limitations

Since event listeners are loaded during the application's initialization phase, you cannot listen to events that occur during this phase. Attempting to listen to initialization events will throw an error.

The following initialization events are not available for listening:
- `PreInitEvent` (`INIT_EVENTS.PRE_INIT`)
- `InitEvent` (`INIT_EVENTS.INIT`)
- `PostInitEvent` (`INIT_EVENTS.POST_INIT`)

`PostRunEvent` can be listened to, but it is not reached in an application that runs a process with [@alliage/process-manager](../process-manager): that module ends the command as soon as the process is terminated, so that the exit code reflects its result. To act when the application stops, listen to `PostTerminateEvent`, as in the examples above.