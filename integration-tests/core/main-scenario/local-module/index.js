import { AbstractLifeCycleAwareModule, on, PreRunEvent } from '@alliage/lifecycle';

export default class LocalModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return [
      on(PreRunEvent, () => {
        process.stdout.write('Local module loaded\n');
      }),
    ];
  }
}
