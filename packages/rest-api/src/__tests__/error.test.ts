import { describe, it, expect } from "vitest";
import { createHttpError, HttpError } from "../error.js";

describe("error", () => {
  describe("createHttpError", () => {
    const error = createHttpError(500, {
      message: "Internal error",
    });

    it("should create an HTTP error", () => {
      expect(error).toBeInstanceOf(HttpError);
      expect(error.code).toBe(500);
      expect(error.payload).toEqual({
        message: "Internal error",
      });
    });
  });
});
