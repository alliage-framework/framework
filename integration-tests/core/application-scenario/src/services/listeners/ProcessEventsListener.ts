import { instanceOf } from '@alliage/di';
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import {
  PostConfigureEvent,
  PostTerminateEvent,
  PreConfigureEvent,
  PreExecuteEvent,
  PreTerminateEvent,
  PROCESS_EVENTS,
} from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

import { trace } from '../../trace.js';
import SubstituteProcess from '../processes/SubstituteProcess.js';

type ProcessEvent =
  | PreConfigureEvent
  | PostConfigureEvent
  | PreExecuteEvent
  | PreTerminateEvent
  | PostTerminateEvent;

@Service('process_events_listener', [instanceOf(SubstituteProcess)])
export default class ProcessEventsListener extends AbstractEventsListener {
  constructor(private substitute: SubstituteProcess) {
    super();
  }

  getEventHandlers() {
    return {
      ...Object.fromEntries(
        Object.values(PROCESS_EVENTS).map((name) => [
          name,
          (event: ProcessEvent) => trace(`${name} (process: ${event.getProcess().getName()})`),
        ]),
      ),
      [PROCESS_EVENTS.PRE_EXECUTE]: this.handlePreExecute,
    };
  }

  // A writable event: the process manager runs the process the event holds afterwards
  handlePreExecute = (event: PreExecuteEvent) => {
    trace(`${PROCESS_EVENTS.PRE_EXECUTE} (process: ${event.getProcess().getName()})`);
    if (event.getProcess().getName() === 'replaced') {
      event.setProcess(this.substitute);
    }
  };
}
