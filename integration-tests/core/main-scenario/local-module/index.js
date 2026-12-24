import { AbstractLifeCycleAwareModule, RUN_EVENTS } from '@alliage/lifecycle';

export default class LocalModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return {
      [RUN_EVENTS.PRE_RUN]: () => {
        process.stdout.write('Local module loaded\n');
      },
    };
  }
}
