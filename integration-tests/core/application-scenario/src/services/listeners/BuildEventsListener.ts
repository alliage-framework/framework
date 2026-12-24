import { AbstractEventsListener } from '@alliage/events-listener-loader';
import {
  BUILDER_EVENTS,
  BUILDER_SHELL_TASK_EVENTS,
  BuilderBeforeTaskEvent,
  ShellTaskBeforeRunEvent,
} from '@alliage/builder';
import { Service } from '@alliage/service-loader';

import { trace } from '../../trace.js';

@Service('build_events_listener')
export default class BuildEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return {
      ...Object.fromEntries(
        [...Object.values(BUILDER_EVENTS), ...Object.values(BUILDER_SHELL_TASK_EVENTS)].map(
          (name) => [name, () => trace(name)],
        ),
      ),
      [BUILDER_EVENTS.BEFORE_TASK]: this.handleBeforeTask,
      [BUILDER_SHELL_TASK_EVENTS.BEFORE_RUN]: this.handleShellBeforeRun,
    };
  }

  // Writable events: the builder uses what the events hold afterwards
  handleBeforeTask = (event: BuilderBeforeTaskEvent) => {
    trace(`${BUILDER_EVENTS.BEFORE_TASK} (task: ${event.getTask().getName()})`);
    if (process.env.APP_BUILD_SUFFIX) {
      event.setDescription(`${event.getDescription()}${process.env.APP_BUILD_SUFFIX}`);
    }
  };

  handleShellBeforeRun = (event: ShellTaskBeforeRunEvent) => {
    trace(`${BUILDER_SHELL_TASK_EVENTS.BEFORE_RUN} (command: ${event.getCommand()})`);
    if (process.env.APP_BUILD_SUFFIX) {
      event.setCommand(`${event.getCommand()} && echo changed >> build/listing.txt`);
    }
  };
}
