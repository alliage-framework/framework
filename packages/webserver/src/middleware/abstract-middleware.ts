import { REQUEST_PHASE } from '../adapter/index.js';

import { Context } from './context.js';

export abstract class AbstractMiddleware {
  applyBefore = (): Array<typeof AbstractMiddleware> => [];

  applyAfter = (): Array<typeof AbstractMiddleware> => [];

  /**
   * An error middleware is only applied, with the error, after an action or another
   * middleware threw: it is skipped otherwise, as the other middlewares are after an error
   */
  handlesErrors = (): boolean => false;

  abstract getRequestPhase(): REQUEST_PHASE;

  abstract apply(context: Context, error?: Error): Promise<void> | void;
}