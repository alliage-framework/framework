---
sidebar_position: 10
---

# Custom events for extensibility

**The challenge**: Your application needs to be extensible, but you don't want to break existing code when adding new features. How do you create extension points that feel natural?

**The solution**: Create your own events that other services can listen to, making your services as extensible as the framework itself.

:::info[The concept behind this step]
[Events](../concepts/events.md#emitting-your-own-events) explains what makes a good event, and when to prefer an event to a dependency.
:::

## Understanding custom event design

We'll modify the MessageFactory to emit events when it creates messages. This allows other services to react to message creation without the MessageFactory needing to know about them.

## Step 1: Adding event system imports

First, let's update `src/services/message-factory.ts` to add the necessary imports for custom events:

```typescript
import { instanceOf, parameter } from "@alliage/di";
import { defineEvent, EventManager } from "@alliage/lifecycle";
import { Service } from "@alliage/service-loader";
```

**What these new imports provide**:
- **`defineEvent`**: Declares an event class from what the event carries
- **`EventManager`**: Service for emitting events to the application event system

## Step 2: Describing what the event carries

Define the data your event will carry, its **payload**:

```typescript
export interface CreateHelloMessageEventPayload {
  availableLanguages: string[];
  usedLanguage: string;
  parameters: {
    name: string;
  };
}
```

**What this interface provides**:
- **Structured data**: Defines exactly what information the event contains
- **Type safety**: Ensures listeners receive the expected data structure
- **Documentation**: Makes it clear what data is available to event handlers

## Step 3: Declaring the event

An event is declared once, as a class: its payload and its name.

```typescript
export class CreateHelloMessageEvent extends defineEvent<CreateHelloMessageEventPayload>()(
  "message_factory/create_hello_message",
) {}
```

**What this declaration provides**:
- **A unique name**: The `message_factory/` prefix prevents conflicts with the events of other services. The name is written here and nowhere else
- **A class to refer to**: The class is what the emitter creates and what listeners subscribe with
- **A getter for each field of the payload**: `defineEvent` generates `getAvailableLanguages()`, `getUsedLanguage()` and `getParameters()`, each returning properly typed data
- **Encapsulation**: Listeners call `event.getUsedLanguage()` and do not depend on the shape of the payload

:::note[Why two pairs of parentheses?]
The payload is a type, given between `<` and `>` to the first call. The second call takes the name. TypeScript needs the two to be separate to check both.
:::

## Step 4: Adding EventManager dependency

Update the service registration to include the EventManager:

```typescript
@Service("message_factory", [parameter("parameters.messages"), instanceOf(EventManager)])
export default class MessageFactory {
  constructor(private readonly messages: Messages, private readonly eventManager: EventManager) {}
  
  // We'll update the method next
}
```

**What this dependency addition does**:
- **Event emission capability**: The service can now emit events to the application
- **Dependency injection**: Alliage automatically provides the EventManager instance

## Step 5: Adding event emission to the method

Update the `createHelloMessage` method to emit events:

```typescript
async createHelloMessage(language: string, name: string) {
  const availableLanguages = Object.keys(this.messages);
  const usedLanguage = availableLanguages.includes(language) ? language : "en";
  const message = this.messages[usedLanguage].helloMessage.replace("{name}", name);
  
  await this.eventManager.emit(
    new CreateHelloMessageEvent({
      availableLanguages,
      usedLanguage,
      parameters: { name },
    }),
  );

  return message;
}
```

**What this event emission provides**:
- **Custom event creation**: Creates an instance of your custom event with its payload
- **Event broadcasting**: Notifies all registered listeners about the message creation
- **Async emission**: Allows event handlers to perform complex operations without blocking

## Step 6: Listening to custom events in SystemLogger

Now let's update the SystemLogger to listen to our custom event. Add this import to `src/services/system-logger.ts`:

```typescript
// Add this import to your existing imports
import { CreateHelloMessageEvent } from "./message-factory.js";
```

## Step 7: Adding the custom event handler

Update the `getEventHandlers` method to include your custom event:

```typescript
getEventHandlers() {
  return [
    on(PreExecuteEvent, this.handlePreExecute),
    on(PostTerminateEvent, this.handlePostTerminate),
    on(CreateHelloMessageEvent, this.handleCreateHelloMessage),
  ];
}
```

Your own event is subscribed exactly like the events of a module: with its class.

## Step 8: Implementing the custom event handler

Add the handler method for the message creation event:

```typescript
handleCreateHelloMessage = (event: CreateHelloMessageEvent) => {
  const usedLanguage = event.getUsedLanguage();
  const parameters = event.getParameters();

  this.writeLog(
    `[Message Factory] Create "Hello Message": Available languages = ${event
      .getAvailableLanguages()
      .join(", ")}, Used language = ${usedLanguage}, Parameters = ${JSON.stringify(parameters)}`
  );
};
```

**What this event handling provides**:
- **Event subscription**: The logger now responds to message creation events
- **Typed access**: Event methods provide type-safe access to event data
- **Detailed logging**: Captures information about message creation decisions

## Step 9: Updating the process for async support

Since the MessageFactory now emits events asynchronously, update `src/processes/main.ts`:

```typescript
async execute(args: Arguments) {
  const message = await this.messageFactory.createHelloMessage(
    args.get("language"),
    args.get("name")
  );

  process.stdout.write(message);
  return true;
}
```

**Why async matters**: Event emission is asynchronous to allow event handlers to perform complex operations without blocking the main business logic.

## Understanding the extensibility you've created

**What you accomplished**: You created a framework within your application. Other developers can now:
- Add analytics tracking by listening to message creation events
- Implement custom validation or filtering
- Add caching layers that respond to message creation
- Create audit trails for business operations

All without modifying your core MessageFactory code.

## Testing the custom events

```bash
yarn alliage:run:dev say-hello Emma --language=fr
cat system.log
```

**You'll see expanded logging**:
```
[2025-06-07T17:19:19.000Z] [Process - say-hello] Executing with arguments: Name = Emma, Language = fr
[2025-06-07T17:19:19.001Z] [Message Factory] Create "Hello Message": Available languages = en, fr, Used language = fr, Parameters = {"name":"Emma"}
[2025-06-07T17:19:19.002Z] [Process - say-hello] Terminated with signal: 0
```

**What this demonstrates**: Your MessageFactory is now open for extension while remaining closed for modification. Other services can observe and react to its behavior without coupling.

## Key takeaways

Custom events transform your application from a rigid structure to a flexible, extensible platform:

- **Business logic stays focused**: Core services do one thing well
- **Features are additive**: New functionality through new listeners
- **Zero coupling**: Services don't depend on each other directly
- **Easy testing**: Each component can be tested in isolation
