import { AbstractMiddleware, REQUEST_PHASE, Context } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

import RequestIdMiddleware from './RequestIdMiddleware.js';

// Needs what RequestIdMiddleware stores, although it is loaded before it and unrelated
// middlewares are loaded between the two
@Service('audit-middleware')
export default class AuditMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  applyAfter = () => [RequestIdMiddleware];

  apply(context: Context) {
    context
      .getResponse()
      .setHeader('X-Audit', `request ${context.getRequest().getExtraPayload('request_id')}`);
  }
}
