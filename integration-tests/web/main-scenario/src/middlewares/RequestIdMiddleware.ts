import { AbstractMiddleware, REQUEST_PHASE, Context } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

// Runs before the actions: what it stores in the request is there for them
@Service('request-id-middleware')
export default class RequestIdMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  apply(context: Context) {
    const requestId = context.getRequest().getHeader('X-Request-Id') ?? 'none';

    context.getRequest().setExtraPayload('request_id', requestId);
    context.getResponse().setHeader('X-Request-Id', requestId);
  }
}
