import { z } from 'zod';

import { Confirm } from '../confirm.js';
import { Manifest } from '../schemas/manifest.js';

export interface InstallationProcedureContext<State = unknown> {
  /** What `proceed()` returned the last time the module was installed, if anything */
  state?: State;
  /** To call before anything that cannot be undone: overwriting or removing what the user wrote */
  confirm: Confirm;
}

export abstract class AbstractInstallationProcedure<
  Schema extends z.ZodType = z.ZodType,
  State = unknown,
> {
  abstract getName(): string;

  getParamsSchema(): Schema {
    return z.unknown() as unknown as Schema;
  }

  /**
   * What it returns is kept in the registration of the module (it must be JSON) and given back,
   * as `context.state`, the next time the module is installed and when it is removed.
   *
   * The manifest is the whole one: a procedure reads its own key of `installationProcedures`,
   * and declares the type of that key in its own signature.
   */
  abstract proceed(
    manifest: Manifest,
    modulePath: string,
    context: InstallationProcedureContext<State>,
  ): void | State | Promise<void | State>;

  /**
   * Undoes `proceed()` when the module is removed. Nothing by default: to implement as soon as
   * `proceed()` leaves something in the project.
   */
  revert(
    _manifest: Manifest,
    _modulePath: string,
    _context: InstallationProcedureContext<State>,
  ): void | Promise<void> {}
}
