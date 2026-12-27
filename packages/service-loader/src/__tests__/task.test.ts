import { describe, it, expect, vi } from 'vitest';

import { AbstractTask } from '@alliage/builder';

import { ServiceCompiler } from '../compiler';
import { ServicesTask } from '../task';

describe('service-loader/task', () => {
  describe('ServicesTask', () => {
    const compiler = new ServiceCompiler();
    const task = new ServicesTask(compiler);

    it('should be a task of the builder', () => {
      expect(task).toBeInstanceOf(AbstractTask);
    });

    describe('#getName', () => {
      it('should return "services"', () => {
        expect(task.getName()).toEqual('services');
      });
    });

    describe('#getParamsSchema', () => {
      it('should return a schema expecting an object with a string "basePath" property', () => {
        const schema = task.getParamsSchema();

        expect(schema.safeParse({ basePath: 'dist' }).success).toBe(true);
        expect(schema.safeParse({}).success).toBe(false);
        expect(schema.safeParse({ basePath: 42 }).success).toBe(false);
        expect(schema.safeParse({ basePath: 'dist', other: true }).success).toBe(false);
      });
    });

    describe('#run', () => {
      it('should compile the list of the services of the directory', async () => {
        const compile = vi.spyOn(compiler, 'compile').mockResolvedValue('dist/alliage-services.mjs');

        await expect(task.run({ basePath: 'dist' })).resolves.toBeUndefined();

        expect(compile).toHaveBeenCalledTimes(1);
        expect(compile).toHaveBeenCalledWith('dist');
      });
    });
  });
});
