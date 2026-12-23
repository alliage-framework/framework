import { describe, it, expect } from "vitest";

import { schema as mainSchema } from "../main.js";
import { schema as openapiSpecsSchema } from "../openapi-specs.js";

describe("config", () => {
  describe("main", () => {
    const config = {
      schema: { enable: true, path: "/api/specs" },
      validation: {
        requests: { enable: true },
        responses: { enable: true, errors: { returnErrors: false, statusCode: 500 } },
      },
    };

    it("should accept a valid configuration", () => {
      expect(mainSchema.parse(config)).toEqual(config);

      const withOrigins = {
        ...config,
        allowedOrigins: [{ origin: "*" }, { origin: "a.com", methods: ["GET"], maxAge: 60, headers: [] }],
        maxBodySize: 2048,
      };
      expect(mainSchema.parse(withOrigins)).toEqual(withOrigins);
    });

    it("should reject missing, mistyped and unknown keys", () => {
      expect(mainSchema.safeParse({ ...config, schema: undefined }).success).toBe(false);
      expect(mainSchema.safeParse({ ...config, schema: { enable: "yes", path: "/" } }).success).toBe(false);
      expect(mainSchema.safeParse({ ...config, allowedOrigins: [{}] }).success).toBe(false);
      expect(mainSchema.safeParse({ ...config, maxBodySize: "1mb" }).success).toBe(false);
      expect(mainSchema.safeParse({ ...config, maxBodysize: 2048 }).success).toBe(false);
      expect(mainSchema.safeParse({ ...config, unknown: true }).success).toBe(false);
      expect(
        mainSchema.safeParse({ ...config, validation: { ...config.validation, request: {} } }).success
      ).toBe(false);
    });
  });

  describe("openapi-specs", () => {
    it("should accept an OpenAPI document and keep its specification extensions", () => {
      const specs = {
        openapi: "3.1.0",
        info: { title: "API", version: "1.0.0", "x-logo": { url: "logo.png" } },
        paths: {},
        "x-custom": true,
      };

      expect(openapiSpecsSchema.parse(specs)).toEqual(specs);
    });

    it("should reject an invalid OpenAPI document", () => {
      expect(openapiSpecsSchema.safeParse({ openapi: "3.1.0" }).success).toBe(false);
      expect(
        openapiSpecsSchema.safeParse({ openapi: "3.1.0", info: { title: "API" } }).success
      ).toBe(false);
      expect(
        openapiSpecsSchema.safeParse({ openapi: "3.1.0", info: { title: "API", version: 1 } }).success
      ).toBe(false);
    });
  });
});
