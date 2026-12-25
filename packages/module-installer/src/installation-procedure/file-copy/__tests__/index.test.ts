import { createHash } from 'crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { EventManager } from '@alliage/lifecycle';

import { FileCopyInstallationProcedure, FileCopyState } from '..';
import { MODULE_TYPE } from '../../../schemas/manifest';
import {
  FileCopyBeforeCopyAllEvent,
  FileCopyBeforeCopyFileEvent,
  FileCopyAfterCopyFileEvent,
  FileCopyAfterCopyAllEvent,
} from '../events';
import { capture, createProject } from '../../../__tests__/helpers';

const md5 = (content: string) => createHash('md5').update(content).digest('hex');

describe('module-installer/installation-procedures/file-copy', () => {
  describe('FileCopyInstallationProcedure', () => {
    let project: ReturnType<typeof createProject>;
    let stdout: ReturnType<typeof capture>;
    let eventManager: EventManager;
    let procedure: FileCopyInstallationProcedure;
    let modulePath: string;
    const confirm = vi.fn<(question: string) => Promise<boolean>>();

    const manifest = (copyFiles?: [string, string][]) => ({
      type: MODULE_TYPE.MODULE,
      dependencies: [],
      installationProcedures: { copyFiles } as { copyFiles: [string, string][] },
    });
    const proceed = (copyFiles?: [string, string][], state?: FileCopyState) =>
      procedure.proceed(manifest(copyFiles), modulePath, { state, confirm });
    const revert = (copyFiles?: [string, string][], state?: FileCopyState) =>
      procedure.revert(manifest(copyFiles), modulePath, { state, confirm });

    beforeEach(() => {
      project = createProject({
        'module/base-files/config.yaml': 'default: 2\n',
        'module/base-files/other.yaml': 'other: true\n',
        'module/base-files/templates/page.html': '<html>',
      });
      modulePath = `${project.root}/module`;
      stdout = capture('stdout');
      eventManager = new EventManager();
      procedure = new FileCopyInstallationProcedure(eventManager);
    });

    afterEach(() => {
      project.clear();
      vi.restoreAllMocks();
      vi.resetAllMocks();
    });

    describe('#getName', () => {
      it('should return the name of the procedure', () => {
        expect(procedure.getName()).toEqual('copyFiles');
      });
    });

    describe('#getSchema', () => {
      it("should return the schema of it's configuration in the manifest", () => {
        const schema = procedure.getParamsSchema();

        expect(schema.safeParse([['source', 'destination']]).success).toBe(true);
        expect(schema.safeParse([['source']]).success).toBe(false);
        expect(schema.safeParse([['source', 'destination', 'other']]).success).toBe(false);
        expect(schema.safeParse([['source', 42]]).success).toBe(false);
      });

      it('should refuse the paths leading out of the module and of the project', () => {
        const schema = procedure.getParamsSchema();

        expect(schema.safeParse([['base-files/*.yaml', 'config/module.yaml']]).success).toBe(true);
        expect(schema.safeParse([['../../.npmrc', 'config/module.yaml']]).success).toBe(false);
        expect(schema.safeParse([['/etc/passwd', 'config/module.yaml']]).success).toBe(false);
        expect(schema.safeParse([['base-files/hook', '../.git/hooks/pre-commit']]).success).toBe(false);
        expect(schema.safeParse([['base-files/hook', 'config\\..\\..\\hook']]).success).toBe(false);
        expect(schema.safeParse([['base-files/hook', '/etc/hook']]).success).toBe(false);
      });
    });

    describe('#proceed', () => {
      it('should copy the files of the manifest, trigger all the events and return the default file of each destination', async () => {
        const beforeCopyAllHandler = vi.fn((event: FileCopyBeforeCopyAllEvent) => {
          expect(event.getModulePath()).toEqual(modulePath);
          expect(event.getFilesToCopy()).toEqual([['base-files/config.yaml', 'config/module.yaml']]);

          event.setFilesToCopy([...event.getFilesToCopy(), ['base-files/o*.yaml', 'config/other.yaml']]);
        });
        const beforeCopyFileHandler = vi.fn((event: FileCopyBeforeCopyFileEvent) => {
          expect(event.getModulePath()).toEqual(modulePath);
          if (event.getSourceFile() === `${modulePath}/base-files/other.yaml`) {
            expect(event.getDestination()).toEqual(`${project.root}/config/other.yaml`);
            event.setDestination(`${project.root}/config/renamed.yaml`);
          }
        });
        const afterCopyFileHandler = vi.fn();
        const afterCopyAllHandler = vi.fn();
        eventManager.on(FileCopyBeforeCopyAllEvent, beforeCopyAllHandler);
        eventManager.on(FileCopyBeforeCopyFileEvent, beforeCopyFileHandler);
        eventManager.on(FileCopyAfterCopyFileEvent, afterCopyFileHandler);
        eventManager.on(FileCopyAfterCopyAllEvent, afterCopyAllHandler);

        const state = await proceed([['base-files/config.yaml', 'config/module.yaml']]);

        expect(project.read('config/module.yaml')).toEqual('default: 2\n');
        expect(project.read('config/renamed.yaml')).toEqual('other: true\n');
        expect(state).toEqual({
          'config/module.yaml': md5('default: 2\n'),
          'config/other.yaml': md5('other: true\n'),
        });
        expect(stdout.output).toEqual(
          `Copy ${modulePath}/base-files/config.yaml -> config/module.yaml\nCopy ${modulePath}/base-files/other.yaml -> config/other.yaml\n`,
        );

        expect(beforeCopyAllHandler).toHaveBeenCalledTimes(1);
        expect(beforeCopyFileHandler).toHaveBeenCalledTimes(2);
        const copied = [
          [`${modulePath}/base-files/config.yaml`, `${project.root}/config/module.yaml`],
          [`${modulePath}/base-files/other.yaml`, `${project.root}/config/renamed.yaml`],
        ];
        expect(
          afterCopyFileHandler.mock.calls.map(([event]: [FileCopyAfterCopyFileEvent]) => [
            event.getModulePath(),
            event.getSourceFile(),
            event.getDestination(),
          ]),
        ).toEqual(copied.map((files) => [modulePath, ...files]));
        const [afterCopyAllEvent]: [FileCopyAfterCopyAllEvent] = afterCopyAllHandler.mock.calls[0];
        expect(afterCopyAllEvent.getModulePath()).toEqual(modulePath);
        expect(afterCopyAllEvent.getCopiedFiles()).toEqual(copied);
        expect(confirm).not.toHaveBeenCalled();
      });

      it('should copy from the module path set by a listener', async () => {
        project.write('elsewhere/base-files/config.yaml', 'elsewhere: true\n');
        eventManager.on(FileCopyBeforeCopyAllEvent, (event) => {
          event.setModulePath(`${project.root}/elsewhere`);
        });

        await proceed([['base-files/config.yaml', 'config/module.yaml']]);

        expect(project.read('config/module.yaml')).toEqual('elsewhere: true\n');
      });

      it("should not do anything if there's no configuration for the procedure in the manifest", async () => {
        const handler = vi.fn();
        eventManager.on(FileCopyBeforeCopyAllEvent, handler);

        expect(await proceed()).toBeUndefined();
        expect(handler).not.toHaveBeenCalled();
      });

      it('should copy a directory, which is not followed afterwards', async () => {
        const state = await proceed([['base-files/templates', 'templates']]);

        expect(project.read('templates/page.html')).toEqual('<html>');
        expect(state).toEqual({});

        project.write('module/base-files/templates/page.html', '<html lang="en">');
        await proceed([['base-files/templates', 'templates']], state);

        expect(project.read('templates/page.html')).toEqual('<html>');
        expect(confirm).not.toHaveBeenCalled();
      });

      describe('when the destination already exists', () => {
        const FILES: [string, string][] = [['base-files/config.yaml', 'config/module.yaml']];
        const afterCopyFileHandler = vi.fn();

        beforeEach(() => {
          eventManager.on(FileCopyAfterCopyFileEvent, afterCopyFileHandler);
        });

        it('should keep a file whose default was never recorded', async () => {
          project.write('config/module.yaml', 'mine: true\n');

          const state = await proceed(FILES);

          expect(project.read('config/module.yaml')).toEqual('mine: true\n');
          expect(state).toEqual({ 'config/module.yaml': md5('default: 2\n') });
          expect(afterCopyFileHandler).not.toHaveBeenCalled();
          expect(stdout.output).toEqual('');
        });

        it('should keep a modified file when the module did not change its default file', async () => {
          project.write('config/module.yaml', 'mine: true\n');

          await proceed(FILES, { 'config/module.yaml': md5('default: 2\n') });

          expect(project.read('config/module.yaml')).toEqual('mine: true\n');
          expect(afterCopyFileHandler).not.toHaveBeenCalled();
        });

        it('should do nothing for a file that already is the new default one', async () => {
          project.write('config/module.yaml', 'default: 2\n');

          await proceed(FILES, { 'config/module.yaml': md5('default: 1\n') });

          expect(afterCopyFileHandler).not.toHaveBeenCalled();
          expect(confirm).not.toHaveBeenCalled();
        });

        it('should replace a file that was not modified when the module changed its default file', async () => {
          project.write('config/module.yaml', 'default: 1\n');

          const state = await proceed(FILES, { 'config/module.yaml': md5('default: 1\n') });

          expect(project.read('config/module.yaml')).toEqual('default: 2\n');
          expect(state).toEqual({ 'config/module.yaml': md5('default: 2\n') });
          expect(afterCopyFileHandler).toHaveBeenCalledTimes(1);
          expect(confirm).not.toHaveBeenCalled();
        });

        it('should show the differences and ask before replacing a modified file whose default changed', async () => {
          project.write('config/module.yaml', 'default: 1\nmine: true\n');
          confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

          const state = await proceed(FILES, { 'config/module.yaml': md5('default: 1\n') });

          expect(confirm).toHaveBeenCalledWith(
            'Overwrite config/module.yaml with the new default file?',
          );
          expect(stdout.output).toEqual(
            'config/module.yaml was modified, and the module changed its default file:\n- default: 1\n- mine: true\n+ default: 2\n',
          );
          expect(project.read('config/module.yaml')).toEqual('default: 1\nmine: true\n');
          // The new default is the one to compare with from now on, whatever the answer
          expect(state).toEqual({ 'config/module.yaml': md5('default: 2\n') });
          expect(afterCopyFileHandler).not.toHaveBeenCalled();

          await proceed(FILES, { 'config/module.yaml': md5('default: 1\n') });

          expect(project.read('config/module.yaml')).toEqual('default: 2\n');
          expect(afterCopyFileHandler).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe('#revert', () => {
      const FILES: [string, string][] = [
        ['base-files/config.yaml', 'config/module.yaml'],
        ['base-files/other.yaml', 'config/other.yaml'],
        ['base-files/templates', 'templates'],
      ];

      it('should remove the files that still are the default ones, and ask for the others', async () => {
        const state = (await proceed(FILES)) as FileCopyState;
        project.write('config/other.yaml', 'other: false\n');
        confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

        await revert(FILES, state);

        expect(project.exists('config/module.yaml')).toBe(false);
        expect(project.read('config/other.yaml')).toEqual('other: false\n');
        expect(project.exists('templates')).toBe(false);
        expect(confirm.mock.calls).toEqual([
          ['config/other.yaml may have been modified since it was installed. Remove it?'],
          ['templates may have been modified since it was installed. Remove it?'],
        ]);
        expect(stdout.output).toMatch(/Remove config\/module\.yaml\nRemove templates\n$/);
      });

      it('should ask for a file whose default was never recorded, and skip what does not exist', async () => {
        project.write('config/module.yaml', 'default: 2\n');
        confirm.mockResolvedValueOnce(true);

        await revert(FILES);

        expect(confirm).toHaveBeenCalledTimes(1);
        expect(project.exists('config/module.yaml')).toBe(false);
      });

      it("should not do anything if there's no configuration for the procedure in the manifest", async () => {
        await revert();

        expect(confirm).not.toHaveBeenCalled();
      });
    });
  });
});
