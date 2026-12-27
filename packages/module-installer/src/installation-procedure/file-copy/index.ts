import path from 'path';
import { promises as fs } from 'fs';
import * as fse from 'fs-extra';
import { z } from 'zod';

import { EventManager } from '@alliage/lifecycle';

import {
  AbstractInstallationProcedure,
  InstallationProcedureContext,
} from '../abstract-installation-procedure.js';
import { relativePath } from '../relative-path.js';
import { Manifest } from '../../schemas/manifest.js';
import { diffLines } from '../../diff.js';
import { md5 } from '../../project.js';
import {
  FileCopyBeforeCopyAllEvent,
  FileCopyAfterCopyAllEvent,
  FileCopyBeforeCopyFileEvent,
  FileCopyAfterCopyFileEvent,
} from './events.js';

export const PROCEDURE_NAME = '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY';

const schema = z.array(
  z.tuple([relativePath.describe('Source'), relativePath.describe('Destination')]),
);

/** For each destination, the MD5 of the default file of the module it was installed from */
export type FileCopyState = Record<string, string>;

// Nothing for a directory, or for what does not exist
const readFile = (file: string) => fs.readFile(file).catch(() => undefined);

export class FileCopyInstallationProcedure extends AbstractInstallationProcedure<
  typeof schema,
  FileCopyState
> {
  private eventManager: EventManager;

  constructor(eventManager: EventManager) {
    super();
    this.eventManager = eventManager;
  }

  getName() {
    return 'copyFiles';
  }

  getParamsSchema() {
    return schema;
  }

  async proceed(
    manifest: Manifest<{ copyFiles: z.infer<typeof schema> }>,
    modulePath: string,
    { state: previous = {}, confirm }: InstallationProcedureContext<FileCopyState>,
  ) {
    const filesToCopy = manifest.installationProcedures.copyFiles;
    if (!filesToCopy) {
      return undefined;
    }
    const state: FileCopyState = {};
    const copiedFiles: [string, string][] = [];
    const beforeCopyAllEvent = await this.eventManager.emit(
      new FileCopyBeforeCopyAllEvent({ modulePath, filesToCopy }),
    );
    const computedModulePath = beforeCopyAllEvent.getModulePath();
    // Imported where it is used: the module is loaded in production, which copies nothing
    const { glob } = await import('glob');
    // One file at a time: a question may have to be asked
    for (const [source, destination] of beforeCopyAllEvent.getFilesToCopy()) {
      for (const sourceFile of await glob(`${computedModulePath}/${source}`)) {
        const absoluteDestination = path.resolve(destination);
        const next = await readFile(sourceFile);
        const current = await readFile(absoluteDestination);
        if (next) {
          state[destination] = md5(next);
        }

        let copy = !(await fse.pathExists(absoluteDestination));
        // What is already there is kept, unless the module changed its default file since the
        // last installation: the new one then replaces a file nobody touched, and the user
        // decides for a file they modified.
        if (
          next &&
          current &&
          md5(current) !== md5(next) &&
          previous[destination] !== undefined &&
          previous[destination] !== md5(next)
        ) {
          copy = md5(current) === previous[destination];
          if (!copy) {
            process.stdout.write(
              `${destination} was modified, and the module changed its default file:\n${diffLines(current.toString(), next.toString())}\n`,
            );
            copy = await confirm(`Overwrite ${destination} with the new default file?`);
          }
        }

        if (copy) {
          const beforeCopyFileEvent = await this.eventManager.emit(
            new FileCopyBeforeCopyFileEvent({
              modulePath: computedModulePath,
              sourceFile,
              destination: absoluteDestination,
            }),
          );
          const computedSourceFile = beforeCopyFileEvent.getSourceFile();
          const computedDestination = beforeCopyFileEvent.getDestination();

          await fse.copy(computedSourceFile, computedDestination);

          process.stdout.write(`Copy ${sourceFile} -> ${destination}\n`);
          copiedFiles.push([computedSourceFile, computedDestination]);

          await this.eventManager.emit(
            new FileCopyAfterCopyFileEvent({
              modulePath: computedModulePath,
              sourceFile: computedSourceFile,
              destination: computedDestination,
            }),
          );
        }
      }
    }
    await this.eventManager.emit(
      new FileCopyAfterCopyAllEvent({ modulePath: computedModulePath, copiedFiles }),
    );
    return state;
  }

  /**
   * Removes what was copied. A file is removed without a question when it is still the default
   * one; a modified file, a directory, or a file installed before its default was recorded,
   * only when the user says so.
   */
  async revert(
    manifest: Manifest<{ copyFiles: z.infer<typeof schema> }>,
    _modulePath: string,
    { state: previous = {}, confirm }: InstallationProcedureContext<FileCopyState>,
  ) {
    for (const [, destination] of manifest.installationProcedures.copyFiles ?? []) {
      const absoluteDestination = path.resolve(destination);
      if (await fse.pathExists(absoluteDestination)) {
        const current = await readFile(absoluteDestination);
        if (
          (current && md5(current) === previous[destination]) ||
          (await confirm(`${destination} may have been modified since it was installed. Remove it?`))
        ) {
          await fse.remove(absoluteDestination);
          process.stdout.write(`Remove ${destination}\n`);
        }
      }
    }
  }
}

export * from './events.js';
