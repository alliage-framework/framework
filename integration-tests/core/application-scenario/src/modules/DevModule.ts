import { AbstractModule } from '@alliage/framework';

import { trace } from '../trace.js';

/**
 * Limited to the development environment in alliage-modules.json
 */
export default class DevModule extends AbstractModule {
  getKernelEventHandlers() {
    return {
      init: async () => trace('dev-module kernel init'),
    };
  }
}
