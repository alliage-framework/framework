import { defineEvent } from '@alliage/lifecycle';

export interface FileCopyBeforeCopyAllEventPayload {
  modulePath: string;
  filesToCopy: [string, string][];
}

export class FileCopyBeforeCopyAllEvent extends defineEvent<FileCopyBeforeCopyAllEventPayload>()(
  '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/BEFORE_COPY_ALL',
  { writable: ['modulePath', 'filesToCopy'], frozen: ['filesToCopy'] },
) {}

export interface FileCopyAfterCopyAllEventPayload {
  modulePath: string;
  copiedFiles: [string, string][];
}

export class FileCopyAfterCopyAllEvent extends defineEvent<FileCopyAfterCopyAllEventPayload>()(
  '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/AFTER_COPY_ALL',
  { frozen: ['copiedFiles'] },
) {}

export interface FileCopyBeforeCopyFileEventPayload {
  modulePath: string;
  sourceFile: string;
  destination: string;
}

export class FileCopyBeforeCopyFileEvent extends defineEvent<FileCopyBeforeCopyFileEventPayload>()(
  '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/BEFORE_COPY_FILE',
  { writable: ['sourceFile', 'destination'] },
) {}

export interface FileCopyAfterCopyFileEventPayload {
  modulePath: string;
  sourceFile: string;
  destination: string;
}

export class FileCopyAfterCopyFileEvent extends defineEvent<FileCopyAfterCopyFileEventPayload>()(
  '@module-installer/INSTALLATION_PROCEDURE/FILE_COPY/EVENTS/AFTER_COPY_FILE',
) {}
