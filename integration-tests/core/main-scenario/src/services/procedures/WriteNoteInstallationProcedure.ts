import fs from 'fs';
import { z } from 'zod';
import { AbstractInstallationProcedure, Manifest } from '@alliage/module-installer';
import { Service } from '@alliage/service-loader';

const schema = z.string();

/**
 * An installation procedure of the application: its name becomes a key that the manifests of
 * the installed modules can use
 */
@Service('write_note_installation_procedure')
export default class WriteNoteInstallationProcedure extends AbstractInstallationProcedure<
  typeof schema
> {
  getName() {
    return 'writeNote';
  }

  getParamsSchema() {
    return schema;
  }

  proceed(manifest: Manifest<{ writeNote?: string }>) {
    const note = manifest.installationProcedures.writeNote;
    if (note) {
      fs.writeFileSync('note.txt', note);
    }
  }
}
