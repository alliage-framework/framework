import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import { PreExecuteEvent, PreTerminateEvent } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

@Service('dummy_events_listener')
export default class DummyEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [
      on(PreExecuteEvent, this.handlePreExecute),
      on(PreTerminateEvent, this.handlePreTerminate),
    ];
  }

  handlePreExecute() {
    process.stdout.write('Test pre execute\n');
  }

  handlePreTerminate() {
    process.stdout.write('Test pre terminate\n');
  }
}
