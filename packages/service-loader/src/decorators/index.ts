import { Constructor, Dependency, DepsFor, Injected } from '@alliage/di';

export const SERVICE_DEFINITION_PROPERTY_NAME = '@service-loader/decorators/SERVICE';

export interface ServiceDecoratorTarget {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new (...args: any): any;
  [SERVICE_DEFINITION_PROPERTY_NAME]?: {
    name: string;
    dependencies: Dependency[];
  };
}

/**
 * What a decorated class is compared to when the list holds more dependencies
 * than its constructor has parameters
 */
export interface TooManyDependencies<Expected> {
  expected: Expected;
}

/**
 * The list of dependencies is checked against the parameters of the constructor
 * of the decorated class: one per parameter, in order, of a type it accepts
 */
export function Service<D extends Dependency[] | [] = []>(name: string, dependencies?: D) {
  // The constraint reports a missing, misplaced or mistyped dependency; the
  // conditional type of the target reports the ones in excess
  return <C extends new (...args: Injected<D>) => object>(
    target: D extends DepsFor<ConstructorParameters<C>>
      ? C
      : TooManyDependencies<DepsFor<ConstructorParameters<C>>>,
  ): C => {
    const ctor = target as C;
    const wrapper: Constructor = class extends (ctor as Constructor) {
      static name = `${ctor.name}ServiceWrapper`;
      static [SERVICE_DEFINITION_PROPERTY_NAME] = {
        name,
        dependencies: dependencies ?? [],
      };
    };
    return wrapper as C;
  };
}

export * from './extractors/index.js';
