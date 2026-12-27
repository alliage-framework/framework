# Alliage Lifecycle

This module provides enhanced granularity for Alliage events, making it easier to define execution priorities beyond basic module dependencies. It also enables you to trigger custom events in your modules, making them extensible through other modules.

## Dependencies

- [@alliage/di](../di)

## Installation

```bash
yarn add @alliage/lifecycle
```

Or with npm:

```bash
npm install @alliage/lifecycle
```

## Registration

Add the following to your `alliage-modules.json` file:

```json
{
  // ... other modules
  "@alliage/lifecycle": {
    "module": "@alliage/lifecycle",
    "deps": ["@alliage/di"],
    "envs": []
  }
}
```

## Usage

### EventManager

The EventManager is a service automatically injected into the [service container](../di#service-container-api).

You can access it directly in your Alliage module:

**JavaScript**
```js
import { AbstractModule } from '@alliage/framework';

export default class MyFirstModule extends AbstractModule {
  getKernelEventHandlers() {
    return {
      init: this.onInit,
    };
  }

  onInit = async (args, env, container) => {
    const serviceContainer = container.get('service_container');

    // Get the EventManager
    const eventManager = serviceContainer.get('event_manager');
  };
}
```

**TypeScript**
```ts
import { AbstractModule, PrimitiveContainer } from '@alliage/framework';
import { ServiceContainer } from '@alliage/di';
import { Arguments } from '@alliage/arguments';
import { EventManager } from '@alliage/lifecycle';

export default class MyFirstModule extends AbstractModule {
  public getKernelEventHandlers() {
    return {
      init: this.onInit,
    };
  }

  onInit = async (args: Arguments, env: string, container: PrimitiveContainer) => {
    const serviceContainer: ServiceContainer = container.get('service_container');

    // Get the EventManager
    const eventManager: EventManager = serviceContainer.get('event_manager');
  };
}
```

Or inject it into any of your services:

**JavaScript**
```js
import { service } from '@alliage/di';

class MyService {
  constructor(eventManager) {
    this.eventManager = eventManager;
  }

  // ...
}

// Register the service with the injected EventManager
serviceContainer.registerService('my_service', MyService, [service('event_manager')]);
```

**TypeScript**
```ts
import { instanceOf } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';

class MyService {
  private eventManager: EventManager;

  constructor(eventManager: EventManager) {
    this.eventManager = eventManager;
  }

  // ...
}

// Register the service with the injected EventManager
serviceContainer.registerService('my_service', MyService, [instanceOf(EventManager)]);
```

In the TypeScript code of an application, `service('event_manager')` works as well and is typed as `EventManager` ([typed names](../di#typed-names)); a module refers to it by its class, as above.

The EventManager's API is similar to `EventEmitter` but allows for async listeners that execute sequentially. An event is an object, and its class is what you subscribe with:

- `on(EventClass, listener)`: Subscribes a listener to a class of events and returns an unsubscribe function. The listener receives the event, typed from the class. The unsubscribe function can be called from a listener: the listeners of the event being emitted are all still called, and the change applies from the next emission
- `on(EventClass, listener, { priority })`: Same, with a [priority](#priority-of-a-listener)
- `on(binding)`: Subscribes a binding created by the [`on()` helper](#abstractlifecycleawaremodule)
- `emit(event)`: Calls the listeners of the event one after the other, from the highest priority to the lowest, then returns the event

```ts
import { EventManager, PreRunEvent } from '@alliage/lifecycle';

const unsubscribe = eventManager.on(PreRunEvent, (event) => {
  console.log(event.getEnv()); // `event` is a PreRunEvent
});
```

A listener written for another event does not compile, and neither does anything that is not a class of events.

#### Priority of a listener

The listeners of an event are called in the order they were subscribed in, which follows the order of the modules: a module's listeners are called after those of the modules it depends on. When that is not enough — two modules that do not depend on each other, or a listener of an application that must come before those of a module — a listener says where it stands with a priority:

```ts
import { on } from '@alliage/lifecycle';

// On the event manager
eventManager.on(PreRunEvent, listener, { priority: 10 });

// In `getEventHandlers()`, of a module or of an events listener
getEventHandlers() {
  return [on(PreRunEvent, this.handlePreRun, { priority: 10 })];
}
```

The priority is `0` by default. The listeners of a higher priority are called first, those of a negative one after the default ones, and the listeners of a same priority stay in the order they were subscribed in. It must be a finite number.

#### Defining an event

An event is declared once, as a class created by `defineEvent`: its name, its payload and what a listener may change.

**TypeScript**
```ts
import { defineEvent } from '@alliage/lifecycle';

// The payload is given first, the name and the options next
export class CheckoutComputeFinalPriceEvent extends defineEvent<{
  price: number;
  vatNumber: string;
  countryCode: string;
}>()('@checkout/CHECKOUT_EVENTS/COMPUTE_FINAL_PRICE', { writable: ['price'] }) {}
```

**JavaScript**
```js
import { defineEvent } from '@alliage/lifecycle';

export class CheckoutComputeFinalPriceEvent extends defineEvent()(
  '@checkout/CHECKOUT_EVENTS/COMPUTE_FINAL_PRICE',
  { writable: ['price'] },
) {}
```

The class gets:

- a constructor taking the payload: `new CheckoutComputeFinalPriceEvent({ price, vatNumber, countryCode })`
- one getter per field of the payload: `getPrice()`, `getVatNumber()`, `getCountryCode()`
- one chainable setter per field listed in `writable`: `setPrice(price)`. The other fields are read-only
- `getType()` and the static `type`, which both return the name of the event

Options:

| Option     | Description                                                                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `writable` | The fields a listener may replace. Each one gets a setter                                                                                      |
| `frozen`   | The fields whose value must not be changed in place (an array, an object): their getter returns it frozen, and typed as read-only                |

The fields of the payload cannot be optional: declare `field: string | undefined` rather than `field?: string`. The class is an ordinary one, so it can have methods of its own next to the generated accessors.

The name is what the event is emitted under. Prefix it with the name of your module or application (`@checkout/…`) so that it cannot collide with another one, and never change it once it is published.

#### Emitting an event

Give the event to `emit()`. For an event with writable fields, read the values back from the event it returns: that is how a listener changes what your code does next.

```ts
const event = await eventManager.emit(
  new CheckoutComputeFinalPriceEvent({ price: 42, vatNumber: 'FR01000000158', countryCode: 'FR' }),
);

const finalPrice = event.getPrice(); // 38 if a listener called event.setPrice(38)
```

#### Writing an event class by hand

`defineEvent` is the way to declare an event. A class written by hand works as well, as long as it extends `AbstractEvent` (or `AbstractWritableEvent`, which adds a writable copy of the payload) and has a static `type` holding its name: that is all the EventManager needs.

Events are subscribed and emitted through their class only. A name given as a string to `on()` or `emit()`, or a map of handlers by event name returned by `getEventHandlers()`, is an error.

### Events

This module provides its own set of events triggered during different phases of the [Alliage script lifecycle](../framework#core-concepts-how-alliage-works).

Each event has its own class. The events of a phase have the same methods, and a type covers them all (`LifeCycleRunEvent` is `PreRunEvent | RunEvent | PostRunEvent`): a handler can take the event of one class or any event of the phase.

```ts
import { PreInitEvent, PreRunEvent, LifeCycleRunEvent } from '@alliage/lifecycle';

eventManager.on(PreInitEvent, (event) => console.log('Pre init event', event.getContext()));

const logRun = (event: LifeCycleRunEvent) => console.log(event.getType());
eventManager.on(PreRunEvent, logRun);
```

#### Init

Init events are triggered before any other events:

| Class           | Name                    | Description               |
| --------------- | ----------------------- | ------------------------- |
| `PreInitEvent`  | `@lifecycle/INIT_EVENTS/PRE_INIT`  | Before the initialization |
| `InitEvent`     | `@lifecycle/INIT_EVENTS/INIT`      | Initialization            |
| `PostInitEvent` | `@lifecycle/INIT_EVENTS/POST_INIT` | After initialization      |

They have the same methods, and `LifeCycleInitEvent` is the type of any of them:

- `getServiceContainer(): ServiceContainer`: Returns the [service container](../di#service-container-api)
- `getArguments(): Arguments`: Returns the [arguments](../framework#argument-parsing) of the current script
- `getEnv(): string`: Returns the current [environment](../framework#environment-specific-configuration)
- `getContext(): INITIALIZATION_CONTEXT`: Returns the initialization context (`INITIALIZATION_CONTEXT.INSTALL`, `INITIALIZATION_CONTEXT.BUILD`, or `INITIALIZATION_CONTEXT.RUN`)

#### Install

Install events are triggered during the install script:

| Class              | Name                          | Description               |
| ------------------ | ----------------------------- | ------------------------- |
| `PreInstallEvent`  | `@lifecycle/INSTALL_EVENTS/PRE_INSTALL`  | Before the install script |
| `InstallEvent`     | `@lifecycle/INSTALL_EVENTS/INSTALL`      | During install script     |
| `PostInstallEvent` | `@lifecycle/INSTALL_EVENTS/POST_INSTALL` | After the install script  |

`LifeCycleInstallEvent` is the type of any of them.

#### Build

Build events are triggered during the build script:

| Class            | Name                      | Description         |
| ---------------- | ------------------------- | ------------------- |
| `PreBuildEvent`  | `@lifecycle/BUILD_EVENTS/PRE_BUILD`  | Before build script |
| `BuildEvent`     | `@lifecycle/BUILD_EVENTS/BUILD`      | During build script |
| `PostBuildEvent` | `@lifecycle/BUILD_EVENTS/POST_BUILD` | After build script  |

`LifeCycleBuildEvent` is the type of any of them.

#### Run

Run events are triggered during the run script:

| Class          | Name                  | Description       |
| -------------- | --------------------- | ----------------- |
| `PreRunEvent`  | `@lifecycle/RUN_EVENTS/PRE_RUN`  | Before run script |
| `RunEvent`     | `@lifecycle/RUN_EVENTS/RUN`      | During run script |
| `PostRunEvent` | `@lifecycle/RUN_EVENTS/POST_RUN` | After run script  |

`LifeCycleRunEvent` is the type of any of them.

The install, build and run events have the same methods:

- `getServiceContainer(): ServiceContainer`: Returns the [service container](../di#service-container-api)
- `getArguments(): Arguments`: Returns the [arguments](../framework#argument-parsing) of the current script
- `getEnv(): string`: Returns the current [environment](../framework#environment-specific-configuration)

### AbstractLifecycleAwareModule

The `AbstractLifecycleAwareModule` extends `AbstractModule` to simplify listening to lifecycle events and registering services.

You can use it instead of `AbstractModule` when creating your modules by implementing:

- `provides` _(optional)_: The list of what the module brings to the application, each described once as a value: its services ([`defineService`](../di#defineservicename-string-constructor-class-dependencies-dependency)) and its configurations. The services are registered for you before `registerServices()` is called, the configuration files are loaded, and the applications that install the module get their names typed from this list ([typed names](../di#typed-names))
- `getEventHandlers()`: Returns the list of the events the module listens to, each bound to its handler with `on(EventClass, handler)`. The handler receives the event of the class, so one written for another event does not compile
- `registerServices(serviceContainer: ServiceContainer, env: string)` _(optional)_: Registers services or sets parameters in the service container, for what cannot be listed in `provides` (a service that depends on the environment, for example). What is registered here has no typed name in the applications

**JavaScript**
```js
import { AbstractLifeCycleAwareModule, InitEvent, RunEvent, on } from '@alliage/lifecycle';
import { defineService } from '@alliage/di';
import { MyService } from './MyService.js';

export default class MyModule extends AbstractLifeCycleAwareModule {
  // Subscribe to events
  getEventHandlers() {
    return [
      on(InitEvent, this.handleInit),
      on(RunEvent, this.handleRun),
    ];
  }

  // Register services
  provides = [defineService('my_service', MyService)];

  handleInit = (event) => {
    // Handle initialization
  };

  handleRun = (event) => {
    // Handle run
  };
}
```

**TypeScript**
```ts
import { AbstractLifeCycleAwareModule, InitEvent, RunEvent, on } from '@alliage/lifecycle';
import { defineService } from '@alliage/di';
import { MyService } from './MyService.js';

export default class MyModule extends AbstractLifeCycleAwareModule {
  // Subscribe to events
  getEventHandlers() {
    return [
      on(InitEvent, this.handleInit),
      on(RunEvent, this.handleRun),
    ];
  }

  // Register services
  provides = [defineService('my_service', MyService)];

  handleInit = (event: InitEvent): void => {
    // Handle initialization
  };

  handleRun = (event: RunEvent): void => {
    // Handle run
  };
}
```
