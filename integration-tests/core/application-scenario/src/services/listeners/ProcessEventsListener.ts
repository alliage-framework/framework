import { instanceOf } from '@alliage/di';
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import {
  PostConfigureEvent,
  PostTerminateEvent,
  PreConfigureEvent,
  PreExecuteEvent,
  PreTerminateEvent,
} from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

import { trace } from '../../trace.js';
import SubstituteProcess from '../processes/SubstituteProcess.js';

// PreExecuteEvent has a handler of its own below
const TRACED_EVENTS = [PreConfigureEvent, PostConfigureEvent, PreTerminateEvent, PostTerminateEvent];

type ProcessEvent =
  | PreConfigureEvent
  | PostConfigureEvent
  | PreExecuteEvent
  | PreTerminateEvent
  | PostTerminateEvent;

const traceProcess = (event: ProcessEvent) =>
  trace(`${event.getType()} (process: ${event.getProcess().getName()})`);

@Service('process_events_listener', [instanceOf(SubstituteProcess)])
export default class ProcessEventsListener extends AbstractEventsListener {
  constructor(private substitute: SubstituteProcess) {
    super();
  }

  getEventHandlers() {
    return [
      ...TRACED_EVENTS.map((Event) => on(Event, traceProcess)),
      on(PreExecuteEvent, this.handlePreExecute),
    ];
  }

  // A writable event: the process manager runs the process the event holds afterwards
  handlePreExecute = (event: PreExecuteEvent) => {
    traceProcess(event);
    if (event.getProcess().getName() === 'replaced') {
      event.setProcess(this.substitute);
    }
  };
}
