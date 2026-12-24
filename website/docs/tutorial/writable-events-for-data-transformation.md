---
sidebar_position: 11
---

# Writable events for data transformation

**The challenge**: Sometimes observing events isn't enough. What if you want to transform data as it flows through your application? Add timestamps, filter content, or implement complex business rules?

**The solution**: Writable events that allow controlled modification of data as it passes through the system.

:::info[The concept behind this step]
[Events](../concepts/events.md#events-that-can-be-changed) explains how a listener changes what the emitter does next.
:::

## Understanding writable events

Writable events let listeners modify the event payload before it returns to the original caller. This creates a pipeline where multiple services can transform data in sequence.

## Step 1: Adding the message to the payload

Let's update `src/services/message-factory.ts`. For a listener to change the message, the event must first carry it. Add it to the payload interface:

```typescript
export interface CreateHelloMessageEventPayload {
  availableLanguages: string[];
  usedLanguage: string;
  parameters: {
    name: string;
  };
  message: string;
}
```

**What this addition provides**:
- **A new getter**: `defineEvent` generates `getMessage()` from the new field, like it did for the others
- **Pipeline support**: Services can read the message as it flows through the event system

## Step 2: Making the message writable

A field of an event is read-only unless you say otherwise. List the message as writable in the declaration of the event:

```typescript
export class CreateHelloMessageEvent extends defineEvent<CreateHelloMessageEventPayload>()(
  "message_factory/create_hello_message",
  { writable: ["message"] },
) {}
```

**What this option does**:
- **`setMessage()`**: The event gets a setter for the message, and only for the message
- **Controlled modification**: `availableLanguages`, `usedLanguage` and `parameters` stay read-only: a listener calling `event.setUsedLanguage()` does not compile
- **Same interface**: The existing getters continue to work as before

## Step 3: Emitting the message and returning what comes back

Update the `createHelloMessage` method to put the message in the event, and to return the message the event holds once the listeners have been called:

```typescript
async createHelloMessage(language: string, name: string) {
  const availableLanguages = Object.keys(this.messages);
  const usedLanguage = availableLanguages.includes(language) ? language : "en";
  const message = this.messages[usedLanguage].helloMessage.replace("{name}", name);

  const event = await this.eventManager.emit(
    new CreateHelloMessageEvent({
      availableLanguages,
      usedLanguage,
      parameters: { name },
      message,
    }),
  );

  // Return the potentially modified message
  return event.getMessage();
}
```

**What this update provides**:
- **Message inclusion**: The generated message is now part of the event payload
- **Event emission**: `emit()` calls every listener, then gives the event back
- **Modified result**: Reading the message back from the event returns it after all transformations. This is the step that makes a writable event useful: an emitter that kept using its own `message` variable would ignore the listeners

## Step 4: Creating a message transformer service

Now let's create a service that modifies messages as they're created. Create `src/services/message-decorator.ts`:

```typescript
import { AbstractEventsListener } from "@alliage/events-listener-loader";
import { on } from "@alliage/lifecycle";
import { Service } from "@alliage/service-loader";
import { CreateHelloMessageEvent } from "./message-factory.js";

@Service("message_decorator")
export default class MessageDecorator extends AbstractEventsListener {
  getEventHandlers() {
    return [on(CreateHelloMessageEvent, this.handleCreateHelloMessage)];
  }

  handleCreateHelloMessage = (event: CreateHelloMessageEvent) => {
    const message = event.getMessage();
    // Transform the message by adding a timestamp
    event.setMessage(`[${new Date().toISOString()}] ${message}`);
  };
}
```

**What this decorator accomplishes**:
- **Message transformation**: Adds a timestamp prefix to every generated message
- **Non-intrusive modification**: Changes behavior without touching the original MessageFactory
- **Pipeline participation**: Can be one of many services that modify the message

## Understanding the transformation pipeline

**How the pipeline works**:
1. MessageFactory creates the base message
2. MessageFactory emits a writable event containing the message
3. All registered listeners (like MessageDecorator) can modify the message
4. MessageFactory returns the final, potentially transformed message

**Benefits of this approach**:
- **Composable transformations**: Multiple decorators can be applied in sequence
- **Configurable behavior**: You can enable/disable decorators without code changes
- **Type safety**: All modifications go through typed methods
- **Testable components**: Each decorator can be tested independently

## Testing the transformation pipeline

```bash
yarn alliage:run:dev say-hello David --language=fr
```

**Expected output**: `[2025-06-07T17:40:43.000Z] Bonjour David !`

**What happened**: The MessageFactory created "Bonjour David !", then the MessageDecorator added the timestamp prefix, and the final transformed message was output.

## Possibilities for extension

You could now easily add:

```typescript
// Emoji decorator
@Service("emoji_decorator")
export default class EmojiDecorator extends AbstractEventsListener {
  handleCreateHelloMessage = (event: CreateHelloMessageEvent) => {
    const message = event.getMessage();
    event.setMessage(`🎉 ${message} 🎉`);
  };
}

// Length limiter
@Service("message_length_limiter")
export default class MessageLengthLimiter extends AbstractEventsListener {
  handleCreateHelloMessage = (event: CreateHelloMessageEvent) => {
    const message = event.getMessage();
    if (message.length > 50) {
      event.setMessage(message.substring(0, 47) + "...");
    }
  };
}
```

**The power of composition**: Each service has a single responsibility, but together they create sophisticated behavior through the event pipeline.

## Key benefits

### 1. **Flexible data transformation**
Multiple services can modify data as it flows through your application.

### 2. **Configurable processing pipelines**
Features can be enabled/disabled through configuration without code changes.

### 3. **Composable functionality** 
Transformations can be combined in different ways to create complex behaviors.

### 4. **Testable components**
Each transformation can be unit tested in isolation.

### 5. **Non-breaking extensibility**
New transformations can be added without modifying existing code.

## Next steps

You've learned how to create writable events that enable powerful data transformation pipelines. This completes the core tutorial on building applications with the Alliage Framework.
