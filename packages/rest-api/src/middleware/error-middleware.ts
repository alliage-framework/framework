import { EventManager } from "@alliage/lifecycle";
import { REQUEST_PHASE, AbstractMiddleware, Context } from "@alliage/webserver";

import { RestAPIPostErrorEvent, RestAPIPreErrorEvent } from "../events.js";
import { HttpError } from "../error.js";

export class ErrorMiddleware extends AbstractMiddleware {
  constructor(private eventManager: EventManager, private env: string) {
    super();
  }

  getRequestPhase = () => REQUEST_PHASE.POST_CONTROLLER;

  handlesErrors = () => true;

  async apply(context: Context, error: Error) {
    const request = context.getRequest();
    const response = context.getResponse();

    const preErrorEvent = await this.eventManager.emit(
      new RestAPIPreErrorEvent({
        request,
        error,
        code: error instanceof HttpError ? error.code : 500,
        body:
          error instanceof HttpError
            ? error.payload
            : {
                message: "Internal error",
                debug:
                  this.env === "development"
                    ? {
                        name: error.name,
                        message: error.message,
                        stack: error.stack,
                      }
                    : undefined,
              },
      })
    );

    const code = preErrorEvent.getCode();
    const body = preErrorEvent.getBody();

    response.setStatus(code).setBody(body);
    response.end();

    await this.eventManager.emit(
      new RestAPIPostErrorEvent({ request, error, code, body })
    );
  }
}
