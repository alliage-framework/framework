import { describe, it, expect } from 'vitest';
import { PrimitiveContainer, FrozenContainerError } from '../../..';

describe('core/primitive-container', () => {
  const pc = new PrimitiveContainer({ initial_value: 'test' });
  const value = { foo: 'bar' };
  describe('#get / #set', () => {
    it('should have an initial value', () => {
      expect(pc.get('initial_value')).toBe('test');
    });

    it('should allow to set a value and to get it', () => {
      pc.set('value', value);

      expect(pc.get<typeof value>('value')).toBe(value);
    });
  });

  describe('#freeze', () => {
    it("should throw error whenever we try to update the container's content once frozen", () => {
      pc.freeze();

      expect(() => pc.set('value', 'value')).toThrowError(FrozenContainerError);
    });
  });
}); 