import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { Readable } from "stream";

import {
  REQUEST_PHASE,
  AbstractRequest,
  AbstractResponse,
  Context,
} from "@alliage/webserver";

import { JSONParserMiddleware } from "../json-parser-middleware.js";
import { HttpError } from "../../error.js";

function createDummyResponse() {
  const response = {} as unknown as AbstractResponse;
  return response;
}

let readable: Readable;

function resetReadable() {
  readable = new Readable();
  readable._read = () => undefined;
}

function createDummyRequest() {
  const request = {
    setBody: vi.fn().mockImplementation(() => request),
    getHeader: vi.fn(),
    getReadableStream: vi.fn().mockImplementation(() => readable),
  } as unknown as AbstractRequest;
  return request;
}

describe("middleware/json-parser-middleware", () => {
  describe("JSONParserMiddleware", () => {
    const middleware = new JSONParserMiddleware();

    describe("#getRequestPhase", () => {
      it("should apply before the controllers", () => {
        expect(middleware.getRequestPhase()).toBe(REQUEST_PHASE.PRE_CONTROLLER);
      });
    });

    describe("#apply", () => {
      const dummyRequest = createDummyRequest();
      const dummyResponse = createDummyResponse();
      const context = new Context(dummyRequest, dummyResponse, "express");

      beforeEach(() => {
        vi.clearAllMocks();
        resetReadable();
      });

      it('should transform the body when the Content-Type is "application/json"', async () => {
        dummyRequest.getReadableStream().push('{"foo":"bar"}');
        dummyRequest.getReadableStream().push(null);
        (dummyRequest.getHeader as Mock).mockReturnValue(
          "application/json"
        );

        await middleware.apply(context);

        expect(dummyRequest.setBody).toHaveBeenCalledWith({ foo: "bar" });
      });

      it('should not transform the body when the Content-Type is not "application/json"', async () => {
        dummyRequest.getReadableStream().push("<test></test>");
        dummyRequest.getReadableStream().push(null);
        (dummyRequest.getHeader as Mock).mockReturnValue(
          "application/xml"
        );

        await middleware.apply(context);

        expect(dummyRequest.setBody).not.toHaveBeenCalledWith();
      });

      it("should throw a 400 error when the JSON is not valid", async () => {
        dummyRequest.getReadableStream().push("<test></test>");
        dummyRequest.getReadableStream().push(null);
        (dummyRequest.getHeader as Mock).mockReturnValue(
          "application/json"
        );

        let error: Error | undefined = undefined;
        try {
          await middleware.apply(context);
        } catch (e) {
          error = e as Error;
        }

        expect(error).toBeInstanceOf(HttpError);
        expect((error as HttpError<400, unknown>).payload).toEqual({
          message: "Invalid JSON",
        });
        expect((error as HttpError<400, unknown>).code).toBe(400);
      });

      it("should transform the body when the Content-Type has parameters", async () => {
        dummyRequest.getReadableStream().push('{"foo":"bar"}');
        dummyRequest.getReadableStream().push(null);
        (dummyRequest.getHeader as Mock).mockReturnValue(
          "Application/JSON; charset=utf-8"
        );

        await middleware.apply(context);

        expect(dummyRequest.setBody).toHaveBeenCalledWith({ foo: "bar" });
      });

      it("should not break a character sent in two chunks", async () => {
        const body = Buffer.from('{"foo":"é"}');
        dummyRequest.getReadableStream().push(body.subarray(0, 9));
        dummyRequest.getReadableStream().push(body.subarray(9));
        dummyRequest.getReadableStream().push(null);
        (dummyRequest.getHeader as Mock).mockReturnValue("application/json");

        await middleware.apply(context);

        expect(dummyRequest.setBody).toHaveBeenCalledWith({ foo: "é" });
      });

      it("should accept a body of 1 MiB by default", async () => {
        dummyRequest.getReadableStream().push(`"${"a".repeat(1024 * 1024 - 2)}"`);
        dummyRequest.getReadableStream().push(null);
        (dummyRequest.getHeader as Mock).mockReturnValue("application/json");

        await middleware.apply(context);

        expect(dummyRequest.setBody).toHaveBeenCalledTimes(1);
      });

      it("should throw a 413 error without reading the body when the announced size exceeds the limit", async () => {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "Content-Length": "11",
        };
        (dummyRequest.getHeader as Mock).mockImplementation(
          (name: string) => headers[name]
        );

        const error = await new JSONParserMiddleware(10)
          .apply(context)
          .catch((e) => e);

        expect(error).toBeInstanceOf(HttpError);
        expect(error).toMatchObject({
          code: 413,
          payload: { message: "Payload too large" },
        });
        expect(dummyRequest.getReadableStream).not.toHaveBeenCalled();
      });

      it("should throw a 413 error when the body exceeds the limit, whatever its announced size", async () => {
        dummyRequest.getReadableStream().push('{"foo":');
        dummyRequest.getReadableStream().push('"bar"}');
        dummyRequest.getReadableStream().push(null);
        (dummyRequest.getReadableStream as Mock).mockClear();
        (dummyRequest.getHeader as Mock).mockReturnValue("application/json");

        const error = await new JSONParserMiddleware(10)
          .apply(context)
          .catch((e) => e);

        expect(error).toBeInstanceOf(HttpError);
        expect((error as HttpError<413, unknown>).code).toBe(413);
        expect(dummyRequest.setBody).not.toHaveBeenCalled();
      });

      it("should throw an error if the stream returns an error", async () => {
        const thrownError = new Error("test");
        dummyRequest.getReadableStream().push('{"foor": "bar"}');
        (dummyRequest.getHeader as Mock).mockReturnValue(
          "application/json"
        );

        let error: Error | undefined = undefined;
        try {
          setTimeout(() =>
            dummyRequest.getReadableStream().emit("error", thrownError)
          );
          await middleware.apply(context);
        } catch (e) {
          error = e as Error;
        }

        expect(error).toBe(thrownError);
      });
    });
  });
});
