import { defineEvent } from '@alliage/lifecycle';

export enum FILE_COPY_EVENTS {
  BEFORE_COPY_ALL = '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/BEFORE_COPY_ALL',
  AFTER_COPY_ALL = '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/AFTER_COPY_ALL',

  BEFORE_COPY_FILE = '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/BEFORE_COPY_FILE',
  AFTER_COPY_FILE = '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/AFTER_COPY_FILE',
}

export interface FileCopyBeforeCopyAllEventPayload {
  modulePath: string;
  filesToCopy: [string, string][];
}

export class FileCopyBeforeCopyAllEvent extends defineEvent<FileCopyBeforeCopyAllEventPayload>()(
  FILE_COPY_EVENTS.BEFORE_COPY_ALL,
  { writable: ['modulePath', 'filesToCopy'], frozen: ['filesToCopy'] },
) {}

export interface FileCopyAfterCopyAllEventPayload {
  modulePath: string;
  copiedFiles: [string, string][];
}

export class FileCopyAfterCopyAllEvent extends defineEvent<FileCopyAfterCopyAllEventPayload>()(
  FILE_COPY_EVENTS.AFTER_COPY_ALL,
  { frozen: ['copiedFiles'] },
) {}

export interface FileCopyBeforeCopyFileEventPayload {
  modulePath: string;
  sourceFile: string;
  destination: string;
}

export class FileCopyBeforeCopyFileEvent extends defineEvent<FileCopyBeforeCopyFileEventPayload>()(
  FILE_COPY_EVENTS.BEFORE_COPY_FILE,
  { writable: ['sourceFile', 'destination'] },
) {}

export interface FileCopyAfterCopyFileEventPayload {
  modulePath: string;
  sourceFile: string;
  destination: string;
}

export class FileCopyAfterCopyFileEvent extends defineEvent<FileCopyAfterCopyFileEventPayload>()(
  FILE_COPY_EVENTS.AFTER_COPY_FILE,
) {}
