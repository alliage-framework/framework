import path from 'path';
import { vi, describe, it, expect } from 'vitest';

import { AbstractScript } from '..';
import { Kernel } from '../../kernel';

vi.mock('../../kernel', () => {
  const KernelMock = vi.fn();
  KernelMock.prototype.build = vi.fn();
  KernelMock.prototype.install = vi.fn();
  KernelMock.prototype.run = vi.fn();
  return { Kernel: KernelMock };
});

describe('core/script', () => {
  describe('AbstractScript', () => {
    vi.doMock(path.resolve('./relative/path/1'), () => ({ default: { name: 'module1' } }));
    vi.doMock(path.resolve('../relative/path/2'), () => ({ default: { name: 'module2' } }));
    vi.doMock('/relative/path/3', () => ({ default: { name: 'module3' } }));
    vi.doMock('global-module', () => ({ default: { name: 'module4' } }));

    vi.doMock(
      path.resolve('./alliage-modules.json'),
      () => ({ default: {
        module1: {
          module: './relative/path/1',
          deps: ['module2'],
          envs: ['dev'],
        },
        module2: {
          module: '../relative/path/2',
          deps: ['module3'],
        },
        module3: {
          module: '/relative/path/3',
          deps: ['module4'],
          envs: ['dev', 'production'],
        },
        module4: {
          module: 'global-module',
          deps: [],
        },
      }})
    );

    it('should load the kernel when instanciated', async () => {
      let kernelMock;
      class ConcreteScript extends AbstractScript {
        async execute() {
          await super.execute();
          kernelMock = this.getKernel();
        }
      }

      const script = new ConcreteScript({ initial_value: 'test' });
      await script.execute();
      
      expect(Kernel).toHaveBeenCalledWith(
        {
          module1: [{ name: 'module1' }, ['module2'], ['dev']],
          module2: [{ name: 'module2' }, ['module3'], []],
          module3: [{ name: 'module3' }, ['module4'], ['dev', 'production']],
          module4: [{ name: 'module4' }, [], []],
        },
        { initial_value: 'test' },
      );
      expect(kernelMock).toBeInstanceOf(Kernel);
    });

    it('should only import the modules of the given environment and their dependencies', async () => {
      vi.resetModules();
      vi.doMock(path.resolve('./alliage-modules.json'), () => ({
        default: {
          // Not installed: importing it would fail
          devModule: { module: 'not-installed-module', deps: ['module3'], envs: ['dev'] },
          module1: {
            module: './relative/path/1',
            deps: ['module2', 'module3'],
            envs: ['production'],
          },
          // Excluded by its environments, but a dependency of module1
          module2: { module: '../relative/path/2', deps: ['unregistered'], envs: ['dev'] },
          module3: { module: '/relative/path/3', deps: [] },
        },
      }));

      class ConcreteScript extends AbstractScript {}

      await new ConcreteScript({ initial_value: 'test' }).execute(undefined, 'production');

      expect(Kernel).toHaveBeenLastCalledWith(
        {
          module1: [{ name: 'module1' }, ['module2', 'module3'], ['production']],
          module2: [{ name: 'module2' }, ['unregistered'], ['dev']],
          module3: [{ name: 'module3' }, [], []],
        },
        { initial_value: 'test' },
      );
    });

    // Vitest resolves a directory by itself: what this proves in Node.js is checked by the core
    // integration suite, in the sandbox that Node.js runs
    it('should import the entry point of a module given by a directory, or without its extension', async () => {
      vi.resetModules();
      vi.doMock(path.resolve('./alliage-modules.json'), () => ({
        default: {
          // A package: the "main" of its package.json
          packageModule: { module: path.join(__dirname, 'fixtures/package-module'), deps: [] },
          // A directory: its index
          directoryModule: { module: path.join(__dirname, 'fixtures/directory-module'), deps: [] },
          fileModule: { module: path.join(__dirname, 'fixtures/directory-module/index'), deps: [] },
        },
      }));

      class ConcreteScript extends AbstractScript {}

      await new ConcreteScript({}).execute();

      expect(Kernel).toHaveBeenLastCalledWith(
        {
          packageModule: [{ name: 'package-module' }, [], []],
          directoryModule: [{ name: 'directory-module' }, [], []],
          fileModule: [{ name: 'directory-module' }, [], []],
        },
        {},
      );
    });

    it('should throw an error if the kernel is not initialized', async () => {
      class ConcreteScript extends AbstractScript {
        async execute() {
          this.getKernel();
        }
      }

      const script = new ConcreteScript({ initial_value: 'test' });
      await expect(script.execute()).rejects.toThrow('Script not initialized');
    });
  });
});