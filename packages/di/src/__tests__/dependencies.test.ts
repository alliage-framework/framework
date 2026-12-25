import {
  service,
  parameter,
  instanceOf,
  allInstancesOf,
  derived,
  defineService,
  DEPENDENCY,
  ParameterDefinition,
} from '../dependencies';
import { describe, it, expect, vi } from 'vitest';

describe('dependency-injection/dependencies', () => {
  describe('#service', () => {
    it('should return a service dependency descriptor', () => {
      expect(service('test_name')).toEqual({
        type: DEPENDENCY.SERVICE,
        name: 'test_name',
      });
    });
  });

  describe('#parameter', () => {
    it('should return a parameter dependency descriptor from a string', () => {
      const dep = parameter('test_path');

      expect(dep).toEqual({
        type: DEPENDENCY.PARAMETER,
        getter: expect.any(Function),
      });

      expect(dep.getter.name).toEqual('test_path');
    });

    it('should return a parameter dependency descriptor from a function', () => {
      const func = () => {};

      expect(parameter(func)).toEqual({
        type: DEPENDENCY.PARAMETER,
        getter: func,
      });
    });

    it('should return a parameter dependency descriptor from a definition', () => {
      const dep = parameter({ name: 'test_name' });

      expect(dep).toEqual({
        type: DEPENDENCY.PARAMETER,
        getter: expect.any(Function),
      });
      expect(dep.getter.name).toEqual('test_name');
      expect(dep.getter({ test_name: { port: 80 } } as never)).toEqual({ port: 80 });
    });

    it('should select a part of the defined parameter', () => {
      const definition: ParameterDefinition<{ port: number }> = { name: 'test_name' };
      const dep = parameter(definition, (value) => value.port);

      expect(dep.getter({ test_name: { port: 80 } } as never)).toEqual(80);
    });

    it('should not select anything in a parameter that is not set', () => {
      const select = vi.fn();
      const dep = parameter({ name: 'test_name' }, select);

      expect(dep.getter({} as never)).toBeUndefined();
      expect(select).not.toHaveBeenCalled();
    });
  });

  describe('#instanceOf', () => {
    it('should return a parameter dependency descriptor', () => {
      class Ctor {}

      expect(instanceOf(Ctor)).toEqual({
        type: DEPENDENCY.INSTANCE_OF,
        ctor: Ctor,
      });
    });
  });

  describe('#allInstancesOf', () => {
    it('should return a parameter dependency descriptor', () => {
      class Ctor {}

      expect(allInstancesOf(Ctor)).toEqual({
        type: DEPENDENCY.ALL_INSTANCES_OF,
        ctor: Ctor,
      });
    });
  });

  describe('#derived', () => {
    it('should return a derived dependency descriptor', () => {
      class Ctor {}
      const source = instanceOf(Ctor);
      const derive = () => 'value';

      expect(derived(source, derive)).toEqual({
        type: DEPENDENCY.DERIVED,
        source,
        derive,
      });
    });
  });

  describe('#defineService', () => {
    class Ctor {}

    it('should return a service definition', () => {
      const dependencies = [instanceOf(Ctor)];

      expect(defineService('test_name', Ctor, dependencies as any)).toEqual({
        kind: 'service',
        name: 'test_name',
        ctor: Ctor,
        dependencies,
      });
    });

    it('should have no dependency by default', () => {
      expect(defineService('test_name', Ctor).dependencies).toEqual([]);
    });
  });
});
