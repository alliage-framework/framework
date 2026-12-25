import { EventManager } from "@alliage/lifecycle";
import { Logger } from "@alliage/logger";
import { REQUEST_PHASE, AbstractMiddleware, Context } from "@alliage/webserver";

import { RestAPIPostErrorEvent, RestAPIPreErrorEvent } from "../events.js";
import { HttpError } from "../error.js";

export class ErrorMiddleware extends AbstractMiddleware {
  constructor(
    private eventManager: EventManager,
    private env: string,
    private log: Logger
  ) {
    super();
  }

  getRequestPhase = () => REQUEST_PHASE.POST_CONTROLLER;

  handlesErrors = () => true;

  async apply(context: Context, error: Error) {
    const request = context.getRequest();
    const response = context.getResponse();

    if (error instanceof HttpError) {
      // What the application chose to answer
      this.log.debug("HTTP error returned", { status: error.code });
    } else {
      // The client only gets "Internal error": this is where the reason is kept
      this.log.error("Unexpected error", { error });
    }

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
