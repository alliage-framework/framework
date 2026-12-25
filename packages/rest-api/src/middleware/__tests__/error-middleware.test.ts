import { describe, it, expect, beforeEach, vi } from "vitest";
import { EventManager } from "@alliage/lifecycle";
import { LoggerFactory } from "@alliage/logger";
import {
  REQUEST_PHASE,
  AbstractRequest,
  AbstractResponse,
  Context,
} from "@alliage/webserver";

import { HttpError } from "../../error.js";
import {
  RestAPIPostErrorEvent,
  RestAPIPreErrorEvent,
} from "../../events.js";
import { ErrorMiddleware } from "../error-middleware.js";

function createDummyResponse() {
  const response = {
    setStatus: vi.fn().mockImplementation(() => response),
    setBody: vi.fn().mockImplementation(() => response),
    end: vi.fn().mockImplementation(() => response),
  } as unknown as AbstractResponse;
  return response;
}

describe("middleware/error-middleware", () => {
  describe("ErrorMiddleware", () => {
    const eventManager = new EventManager();
    const loggers = new LoggerFactory();
    const log = vi.spyOn(loggers, "log");
    const errorMiddleware = new ErrorMiddleware(
      eventManager,
      "production",
      loggers.getLogger("rest-api")
    );

    describe("#getRequestPhase", () => {
      it("should apply after the controllers", () => {
        expect(errorMiddleware.getRequestPhase()).toBe(
          REQUEST_PHASE.POST_CONTROLLER
        );
      });
    });

    describe("#handlesErrors", () => {
      it("should be an error middleware", () => {
        expect(errorMiddleware.handlesErrors()).toBe(true);
      });
    });

    describe("#apply", () => {
      const request = {} as unknown as AbstractRequest;
      const response = createDummyResponse();
      const context = new Context(request, response, "express");

      beforeEach(() => {
        vi.clearAllMocks();
      });

      it("should set the status to 500 if the error is not an HttpError", async () => {
        const error = new Error("test");
        await errorMiddleware.apply(context, error);
        expect(response.setStatus).toHaveBeenCalledWith(500);
        expect(response.end).toHaveBeenCalledTimes(1);
        // The client is not told what happened: the log is where the error is kept
        expect(log.mock.calls).toEqual([
          ["error", "rest-api", "Unexpected error", undefined, { error }],
        ]);
      });

      it('should not add debug information if the env is "production"', async () => {
        await errorMiddleware.apply(context, new Error("test"));
        expect(response.setBody).toHaveBeenCalledWith({
          message: "Internal error",
        });
        expect(response.end).toHaveBeenCalledTimes(1);
      });

      it('should add debug information if the environment is "development"', async () => {
        const devErrorMiddleware = new ErrorMiddleware(
          eventManager,
          "development",
          loggers.getLogger("rest-api")
        );
        await devErrorMiddleware.apply(context, new Error("test"));
        expect(response.setBody).toHaveBeenCalledWith({
          message: "Internal error",
          debug: {
            name: "Error",
            message: "test",
            stack: expect.any(String),
          },
        });
        expect(response.end).toHaveBeenCalledTimes(1);
      });

      it("should set the status to the error code if the error is an HttpError", async () => {
        await errorMiddleware.apply(context, new HttpError(404, "test"));
        expect(response.setStatus).toHaveBeenCalledWith(404);
        expect(response.end).toHaveBeenCalledTimes(1);
        // An answer the application chose: a detail, without the error
        expect(log.mock.calls).toEqual([
          ["debug", "rest-api", "HTTP error returned", undefined, { status: 404 }],
        ]);
      });

      it("should set the body to the error payload if the error is an HttpError", async () => {
        await errorMiddleware.apply(
          context,
          new HttpError(404, { message: "test" })
        );
        expect(response.setBody).toHaveBeenCalledWith({
          message: "test",
        });
        expect(response.end).toHaveBeenCalledTimes(1);
      });

      it("should trigger events and take their modifications in account", async () => {
        const error = new HttpError(404, { message: "test" });

        eventManager.on(
          RestAPIPreErrorEvent,
          (event: RestAPIPreErrorEvent) => {
            expect(event.getBody()).toEqual({ message: "test" });
            expect(event.getCode()).toBe(404);
            expect(event.getRequest()).toBe(request);
            expect(event.getError()).toBe(error);
            event.setBody({ foo: "bar" });
            event.setCode(406);
          }
        );

        eventManager.on(
          RestAPIPostErrorEvent,
          (event: RestAPIPostErrorEvent) => {
            expect(event.getBody()).toEqual({ foo: "bar" });
            expect(event.getCode()).toBe(406);
            expect(event.getRequest()).toBe(request);
            expect(event.getError()).toBe(error);
          }
        );

        await errorMiddleware.apply(context, error);
        expect(response.setBody).toHaveBeenCalledWith({ foo: "bar" });
        expect(response.setStatus).toHaveBeenCalledWith(406);
        expect(response.end).toHaveBeenCalledTimes(1);
      });
    });
  });
});
