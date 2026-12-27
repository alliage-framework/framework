import { describe, it, expect, vi } from 'vitest';

import { ConfigCompiler } from '@alliage/config-loader';

import { ConfigTask, CONFIG_TASK_NAME } from '..';

describe('builder/tasks/config-task', () => {
  describe('ConfigTask', () => {
    const compiler = new ConfigCompiler();
    const task = new ConfigTask(compiler);

    it('should be registered under a name that never changes', () => {
      expect(CONFIG_TASK_NAME).toEqual('@builder/tasks/CONFIG_TASK');
    });

    describe('#getName', () => {
      it('should return "config"', () => {
        expect(task.getName()).toEqual('config');
      });
    });

    describe('#getParamsSchema', () => {
      it('should return a schema expecting no parameter', () => {
        const schema = task.getParamsSchema();

        expect(schema.safeParse({}).success).toBe(true);
        expect(schema.safeParse({ outputPath: 'dist' }).success).toBe(false);
      });
    });

    describe('#run', () => {
      it('should compile the configuration files', async () => {
        const compile = vi.spyOn(compiler, 'compile').mockResolvedValue([]);

        await expect(task.run()).resolves.toBeUndefined();

        expect(compile).toHaveBeenCalledTimes(1);
      });
    });
  });
});
