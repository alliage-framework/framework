import {
  AbstractModule,
  Arguments,
  INITIALIZATION_CONTEXT,
  PrimitiveContainer,
} from '@alliage/framework';

import { trace } from '../trace.js';

/**
 * A module that only knows the kernel: no lifecycle, no dependency injection
 */
export default class BaseModule extends AbstractModule {
  getKernelEventHandlers() {
    return {
      init: this.onInit,
      install: this.onEvent('install'),
      build: this.onEvent('build'),
      run: this.onEvent('run'),
    };
  }

  onInit = async (
    _args: Arguments,
    env: string,
    container: PrimitiveContainer,
    context: INITIALIZATION_CONTEXT,
  ) => {
    container.set('base_module', 'initialized');
    trace(
      `base-module kernel init (context: ${context}, env: ${env}, main script: ${container.get('is_main_script')})`,
    );
  };

  onEvent = (name: string) => async (args: Arguments, _env: string, container: PrimitiveContainer) => {
    let error = 'none';
    try {
      container.set('too_late', true);
    } catch (e) {
      error = (e as Error).constructor.name;
    }
    trace(
      `base-module kernel ${name} (script: ${args.get('script')}, base_module: ${container.get('base_module')}, set: ${error})`,
    );
  };
}
