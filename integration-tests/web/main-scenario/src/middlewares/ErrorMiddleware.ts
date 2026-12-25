import { AbstractMiddleware, REQUEST_PHASE, Context } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

@Service('error-middleware')
export default class ErrorMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.POST_CONTROLLER;

  // What makes a middleware handle the errors, and nothing else
  handlesErrors = () => true;

  apply(context: Context, error: Error & { status?: number }) {
    context
      .getResponse()
      // The errors of the native middlewares say which status they call for
      .setStatus(error.status ?? 500)
      .setBody({ error: error.message })
      .end();
  }
}
