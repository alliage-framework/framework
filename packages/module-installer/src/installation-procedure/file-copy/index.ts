import path from 'path';
import { glob } from 'glob';
import * as fse from 'fs-extra';
import { z } from 'zod';

import { EventManager } from '@alliage/lifecycle';

import { AbstractInstallationProcedure } from '../abstract-installation-procedure.js';
import { Manifest } from '../../schemas/manifest.js';
import {
  FileCopyBeforeCopyAllEvent,
  FileCopyAfterCopyAllEvent,
  FileCopyBeforeCopyFileEvent,
  FileCopyAfterCopyFileEvent,
} from './events.js';

export const PROCEDURE_NAME = '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY';

// What a package declares must stay in its own directory and in the project's
const relativePath = z
  .string()
  .refine(
    (filePath) => !path.isAbsolute(filePath) && !filePath.split(/[\\/]/).includes('..'),
    'Must be a relative path without ".."',
  );

const schema = z.array(
  z.tuple([relativePath.describe('Source'), relativePath.describe('Destination')]),
);

export class FileCopyInstallationProcedure extends AbstractInstallationProcedure {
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

  async proceed(manifest: Manifest<{ copyFiles: z.infer<typeof schema> }>, modulePath: string) {
    const filesToCopy = manifest.installationProcedures.copyFiles;
    if (filesToCopy) {
      const copiedFiles: [string, string][] = [];
      const beforeCopyAllEvent = await this.eventManager.emit(
        new FileCopyBeforeCopyAllEvent({ modulePath, filesToCopy }),
      );
      const computedModulePath = beforeCopyAllEvent.getModulePath();
      await Promise.all(
        beforeCopyAllEvent.getFilesToCopy().map(async ([source, destination]) => {
          const files = await glob(`${computedModulePath}/${source}`);
          await Promise.all(
            files.map(async (sourceFile) => {
              const absoluteDestination = path.resolve(destination);
              if (!(await fse.pathExists(absoluteDestination))) {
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
            }),
          );
        }),
      );
      await this.eventManager.emit(
        new FileCopyAfterCopyAllEvent({ modulePath: computedModulePath, copiedFiles }),
      );
    }
  }
}

export * from './events.js';
