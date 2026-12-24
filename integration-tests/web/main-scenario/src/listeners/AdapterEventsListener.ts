import { AbstractEventsListener } from '@alliage/events-listener-loader';
import {
  ADAPTER_EVENTS,
  AdapterPostControllerEvent,
  AdapterPreControllerEvent,
  AdapterPreRequestEvent,
  AdapterServerInitializedEvent,
  AdapterServerStartedEvent,
  AdapterServerStoppedEvent,
} from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

type RequestEvent = AdapterPreRequestEvent | AdapterPreControllerEvent | AdapterPostControllerEvent;

const shortName = (event: string) => event.split('/').pop() as string;

/**
 * Records the events of the adapter, and uses them to change what happens to some requests
 */
@Service('adapter-events-listener')
export default class AdapterEventsListener extends AbstractEventsListener {
  private events: [event: string, path: string][] = [];

  getEventHandlers() {
    const record = (name: ADAPTER_EVENTS) => (event: RequestEvent) => {
      this.events.push([shortName(name), event.getRequest().getPath()]);
    };

    return {
      [ADAPTER_EVENTS.PRE_REQUEST]: (event: AdapterPreRequestEvent) => {
        record(ADAPTER_EVENTS.PRE_REQUEST)(event);
        // Once the response is finished, the adapter skips the middlewares and the actions
        if (event.getRequest().getPath() === '/answered-by-a-listener') {
          event.getResponse().setStatus(202).setBody({ answeredBy: 'listener' }).end();
        }
      },
      [ADAPTER_EVENTS.PRE_CONTROLLER]: (event: AdapterPreControllerEvent) => {
        record(ADAPTER_EVENTS.PRE_CONTROLLER)(event);
        if (event.getRequest().getPath() === '/arguments') {
          event.setArguments([...event.getArguments(), 'added by a listener']);
        }
      },
      [ADAPTER_EVENTS.POST_CONTROLLER]: (event: AdapterPostControllerEvent) => {
        record(ADAPTER_EVENTS.POST_CONTROLLER)(event);
        if (event.getRequest().getPath() === '/returned') {
          event.getResponse().setBody(event.getReturnedValue() as object);
        }
      },
      [ADAPTER_EVENTS.NOT_FOUND]: record(ADAPTER_EVENTS.NOT_FOUND),
      [ADAPTER_EVENTS.POST_REQUEST]: record(ADAPTER_EVENTS.POST_REQUEST),
      [ADAPTER_EVENTS.SERVER_INITIALIZED]: (event: AdapterServerInitializedEvent) => {
        process.stdout.write(
          `Webserver initialized (listening: ${event.getServer().listening}, port: ${event.getOptions().port})\n`,
        );
      },
      // The test sends its signal to this process itself, whatever wraps it
      [ADAPTER_EVENTS.SERVER_STARTED]: (event: AdapterServerStartedEvent) => {
        process.stdout.write(
          `Webserver listening (host: ${event.getOptions().host}, pid: ${process.pid})\n`,
        );
      },
      [ADAPTER_EVENTS.SERVER_STOPPED]: (_event: AdapterServerStoppedEvent) => {
        process.stdout.write('Webserver stopped\n');
      },
    };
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
