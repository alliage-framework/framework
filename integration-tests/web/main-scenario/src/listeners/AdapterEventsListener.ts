import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import {
  AdapterNotFoundEvent,
  AdapterPostControllerEvent,
  AdapterPostRequestEvent,
  AdapterPreControllerEvent,
  AdapterPreRequestEvent,
  AdapterServerInitializedEvent,
  AdapterServerStartedEvent,
  AdapterServerStoppedEvent,
} from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

type RequestEvent =
  | AdapterPreRequestEvent
  | AdapterPreControllerEvent
  | AdapterPostControllerEvent
  | AdapterNotFoundEvent
  | AdapterPostRequestEvent;

/**
 * Records the events of the adapter, and uses them to change what happens to some requests
 */
@Service('adapter-events-listener')
export default class AdapterEventsListener extends AbstractEventsListener {
  private events: [event: string, path: string][] = [];

  getEventHandlers() {
    const record = (event: RequestEvent) => {
      this.events.push([event.getType().split('/').pop() as string, event.getRequest().getPath()]);
    };

    return [
      on(AdapterPreRequestEvent, (event) => {
        record(event);
        // Once the response is finished, the adapter skips the middlewares and the actions
        if (event.getRequest().getPath() === '/answered-by-a-listener') {
          event.getResponse().setStatus(202).setBody({ answeredBy: 'listener' }).end();
        }
      }),
      on(AdapterPreControllerEvent, (event) => {
        record(event);
        if (event.getRequest().getPath() === '/arguments') {
          event.setArguments([...event.getArguments(), 'added by a listener']);
        }
      }),
      on(AdapterPostControllerEvent, (event) => {
        record(event);
        if (event.getRequest().getPath() === '/returned') {
          event.getResponse().setBody(event.getReturnedValue() as object);
        }
      }),
      on(AdapterNotFoundEvent, record),
      on(AdapterPostRequestEvent, record),
      on(AdapterServerInitializedEvent, (event) => {
        process.stdout.write(
          `Webserver initialized (listening: ${event.getServer().listening}, port: ${event.getOptions().port})\n`,
        );
      }),
      // The test sends its signal to this process itself, whatever wraps it
      on(AdapterServerStartedEvent, (event) => {
        process.stdout.write(
          `Webserver listening (host: ${event.getOptions().host}, pid: ${process.pid})\n`,
        );
      }),
      on(AdapterServerStoppedEvent, () => {
        process.stdout.write('Webserver stopped\n');
      }),
    ];
  }

  /**
   * The events recorded since the last call, except those of the request reading them
   */
  flush() {
    const events = this.events.filter(([, path]) => path !== '/events');
    this.events = [];
    return events;
  }
}
