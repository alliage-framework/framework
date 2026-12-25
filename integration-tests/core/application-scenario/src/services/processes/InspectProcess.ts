import {
  BranchState,
  derived,
  fork,
  instanceOf,
  parameter,
  service,
  ServiceContainer,
} from '@alliage/di';
import { AbstractProcess } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

import { Greeter } from '../../lib/Greeter.js';
import { Registry } from '../../lib/Registry.js';
import LazyService from '../LazyService.js';
import { toJSON } from '../helpers.js';

/**
 * Prints what the service container injected, one dependency of each kind
 */
@Service('inspect_process', [
  service('greeter'),
  instanceOf(Greeter),
  service('registry'),
  service('service_container'),
  parameter('app'),
  parameter('parameters'),
  parameter('parameters.nested.value'),
  parameter((parameters) => parameters.parameters.list.length),
  parameter('environment'),
  derived(instanceOf(Greeter), (greeter) => greeter.greet('derived')),
])
export default class InspectProcess extends AbstractProcess {
  constructor(
    private greeter: Greeter,
    private sameGreeter: Greeter,
    private registry: Registry,
    private serviceContainer: ServiceContainer,
    private app: object,
    private parameters: object,
    private nestedValue: number,
    private listLength: number,
    private environment: string,
    private derivedGreeting: string,
  ) {
    super();
  }

  getName() {
    return 'inspect';
  }

  async execute() {
    const lazyInstancesBefore = LazyService.instances;
    const lazy = this.serviceContainer.getService('lazy');
    const branch = new BranchState('root');
    const branchValues = await Promise.all(
      ['first', 'second'].map((name) =>
        fork(async () => {
          branch.set(name);
          await new Promise((resolve) => setImmediate(resolve));
          return branch.get();
        }),
      ),
    );

    process.stdout.write(
      toJSON({
        greeting: this.greeter.greet('Alliage'),
        greeterIsShared: this.greeter === this.sameGreeter,
        greeterInstances: Greeter.instances,
        plugins: this.registry.getPluginNames(),
        lazyInstancesBefore,
        lazyInstancesAfter: LazyService.instances,
        lazyIsShared: lazy === this.serviceContainer.getInstanceOf(LazyService),
        app: this.app,
        parameters: this.parameters,
        nestedValue: this.nestedValue,
        listLength: this.listLength,
        environment: this.environment,
        derivedGreeting: this.derivedGreeting,
        branchValues,
        rootBranchValue: branch.get(),
      }),
    );
    return true;
  }
}
