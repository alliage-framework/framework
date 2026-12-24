import { AbstractEventsListener } from '@alliage/events-listener-loader';
import {
  BuilderAfterAllTasksEvent,
  BuilderAfterTaskEvent,
  BuilderBeforeAllTasksEvent,
  BuilderBeforeTaskEvent,
  ShellTaskBeforeRunEvent,
  ShellTaskErrorEvent,
  ShellTaskSuccessEvent,
} from '@alliage/builder';
import { on } from '@alliage/lifecycle';
import { Service } from '@alliage/service-loader';

import { trace } from '../../trace.js';

// BuilderBeforeTaskEvent and ShellTaskBeforeRunEvent have a handler of their own below
const TRACED_EVENTS = [
  BuilderBeforeAllTasksEvent,
  BuilderAfterAllTasksEvent,
  BuilderAfterTaskEvent,
  ShellTaskSuccessEvent,
  ShellTaskErrorEvent,
];

@Service('build_events_listener')
export default class BuildEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [
      ...TRACED_EVENTS.map((Event) => on(Event, (event) => trace(event.getType()))),
      on(BuilderBeforeTaskEvent, this.handleBeforeTask),
      on(ShellTaskBeforeRunEvent, this.handleShellBeforeRun),
    ];
  }

  // Writable events: the builder uses what the events hold afterwards
  handleBeforeTask = (event: BuilderBeforeTaskEvent) => {
    trace(`${event.getType()} (task: ${event.getTask().getName()})`);
    if (process.env.APP_BUILD_SUFFIX) {
      event.setDescription(`${event.getDescription()}${process.env.APP_BUILD_SUFFIX}`);
    }
  };

  handleShellBeforeRun = (event: ShellTaskBeforeRunEvent) => {
    trace(`${event.getType()} (command: ${event.getCommand()})`);
    if (process.env.APP_BUILD_SUFFIX) {
      event.setCommand(`${event.getCommand()} && echo changed >> build/listing.txt`);
    }
  };
}
