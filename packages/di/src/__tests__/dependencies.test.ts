import {
  service,
  parameter,
  instanceOf,
  allInstancesOf,
  defineService,
  DEPENDENCY,
} from '../dependencies';
import { describe, it, expect } from 'vitest';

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
