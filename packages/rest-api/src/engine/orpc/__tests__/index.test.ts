import { describe, it, expect } from "vitest";
import { AbstractRequest } from "@alliage/webserver";
import { z } from "zod";

import { Config as OpenApiSpecs } from "../../../config/openapi-specs.js";
import { Contract, defineContract } from "../../../contract.js";
import { ORPCEngine } from "../index.js";

function createRequest({
  url = "/",
  params = {} as Record<string, string>,
  body = undefined as unknown,
} = {}) {
  return {
    getMethod: () => "POST",
    getOriginalUrl: () => url,
    getHeaders: () => ({}),
    getParams: () => params,
    getBody: () => body,
  } as unknown as AbstractRequest;
}

describe("engine/orpc", () => {
  describe("ORPCEngine", () => {
    const engine = new ORPCEngine();

    const contract = defineContract({
      method: "POST",
      path: "/api/users/:id",
      params: z.object({ id: z.number().int() }),
      query: z.object({
        notify: z.boolean().optional(),
        tags: z.array(z.string()).optional(),
      }),
      body: z.object({ name: z.string(), age: z.number().min(0) }),
      response: z.object({ id: z.number(), name: z.string() }),
    });

    describe("#validateRequest", () => {
      it("should return the params, the query and the body converted to the types of the contract", async () => {
        const result = await engine.validateRequest(
          contract,
          createRequest({
            url: "/api/users/42?notify=true&tags[]=a&tags[]=b&unknown=1",
            params: { id: "42" },
            // As for the URL, a value that can be converted is accepted in the body
            body: { name: "John", age: "26", unknown: true },
          })
        );

        expect(result).toEqual({
          success: true,
          value: {
            params: { id: 42 },
            query: { notify: true, tags: ["a", "b"] },
            body: { name: "John", age: 26 },
          },
        });
      });

      it("should return the errors of each part of the request", async () => {
        const result = await engine.validateRequest(
          contract,
          createRequest({
            url: "/api/users/john?notify=maybe",
            params: { id: "john" },
            body: { name: "John", age: -1 },
          })
        );

        expect(result).toEqual({
          success: false,
          errors: [
            {
              source: "body",
              errors: [
                expect.objectContaining({
                  code: "too_small",
                  message: "Too small: expected number to be >=0",
                  path: ["age"],
                }),
              ],
            },
            {
              source: "params",
              errors: [
                expect.objectContaining({
                  code: "invalid_type",
                  message: "Invalid input: expected number, received string",
                  path: ["id"],
                }),
              ],
            },
            {
              source: "query",
              errors: [
                expect.objectContaining({
                  code: "invalid_type",
                  message: "Invalid input: expected boolean, received string",
                  path: ["notify"],
                }),
              ],
            },
          ],
        });
      });

      it("should report a missing part of the request on the part itself", async () => {
        const result = await engine.validateRequest(
          contract,
          createRequest({ url: "/api/users/42", params: { id: "42" } })
        );

        expect(result).toEqual({
          success: false,
          errors: [
            {
              source: "body",
              errors: [expect.objectContaining({ path: [] })],
            },
          ],
        });
      });

      it("should only return the parts of the request the contract declares", async () => {
        const result = await engine.validateRequest(
          { method: "POST", path: "/api/users" },
          createRequest({ url: "/api/users?notify=true", body: { age: 26 } })
        );

        expect(result).toEqual({ success: true, value: {} });
      });

      it("should not hide the errors that are not validation errors", async () => {
        const error = new Error("Unexpected");

        await expect(
          engine.validateRequest(
            {
              method: "POST",
              path: "/api/users",
              body: z.unknown().transform(() => {
                throw error;
              }),
            },
            createRequest({ body: {} })
          )
        ).rejects.toBe(error);
      });
    });

    describe("#validateResponse", () => {
      it("should return the body with only what the contract declares", async () => {
        expect(
          await engine.validateResponse(contract, {
            id: 42,
            name: "John",
            password: "secret",
          })
        ).toEqual({ success: true, value: { id: 42, name: "John" } });
      });

      it("should return the errors of the body", async () => {
        expect(
          await engine.validateResponse(contract, { id: "42", name: "John" })
        ).toEqual({
          success: false,
          errors: [
            {
              source: "body",
              errors: [
                expect.objectContaining({
                  code: "invalid_type",
                  message: "Invalid input: expected number, received string",
                  path: ["id"],
                }),
              ],
            },
          ],
        });
      });

      it("should accept any body when the contract does not declare a response", async () => {
        expect(
          await engine.validateResponse(
            { method: "POST", path: "/api/users" },
            "anything"
          )
        ).toEqual({ success: true, value: "anything" });
      });
    });

    describe("#generateSpecs", () => {
      const baseSpecs = {
        openapi: "3.0.3",
        info: { title: "Alliage", version: "1.0.0" },
        tags: [{ name: "users" }],
        paths: {},
      } as OpenApiSpecs;

      it("should generate the OpenAPI specification of the contracts on top of the base specifications", async () => {
        const contracts: Contract[] = [
          {
            ...contract,
            operationId: "updateUser",
            summary: "Updates a user",
            description: "Updates the name and the age of a user",
            tags: ["users"],
            status: 201,
            responseDescription: "The updated user",
            errors: {
              404: {
                description: "The user does not exist",
                schema: z.object({ message: z.string() }),
              },
              409: {},
            },
          },
          // Every kind of token of a path, and nothing but the route
          {
            method: "DELETE",
            path: "/api/files/:id{/versions}/*path",
            params: z.object({ id: z.string(), path: z.string() }),
          },
        ];

        expect(await engine.generateSpecs(contracts, baseSpecs)).toEqual({
          openapi: "3.1.1",
          info: { title: "Alliage", version: "1.0.0" },
          tags: [{ name: "users" }],
          paths: {
            "/api/users/{id}": {
              post: {
                operationId: "updateUser",
                summary: "Updates a user",
                description: "Updates the name and the age of a user",
                tags: ["users"],
                parameters: [
                  {
                    name: "id",
                    in: "path",
                    required: true,
                    schema: {
                      type: "integer",
                      minimum: Number.MIN_SAFE_INTEGER,
                      maximum: Number.MAX_SAFE_INTEGER,
                    },
                  },
                  {
                    name: "notify",
                    in: "query",
                    schema: { type: "boolean" },
                    allowEmptyValue: true,
                    allowReserved: true,
                  },
                  {
                    name: "tags",
                    in: "query",
                    schema: { type: "array", items: { type: "string" } },
                    style: "deepObject",
                    explode: true,
                    allowEmptyValue: true,
                    allowReserved: true,
                  },
                ],
                requestBody: {
                  required: true,
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        properties: {
                          name: { type: "string" },
                          age: { type: "number", minimum: 0 },
                        },
                        required: ["name", "age"],
                      },
                    },
                  },
                },
                responses: {
                  201: {
                    description: "The updated user",
                    content: {
                      "application/json": {
                        schema: {
                          type: "object",
                          properties: {
                            id: { type: "number" },
                            name: { type: "string" },
                          },
                          required: ["id", "name"],
                        },
                      },
                    },
                  },
                  404: {
                    description: "The user does not exist",
                    content: {
                      "application/json": {
                        schema: {
                          type: "object",
                          properties: { message: { type: "string" } },
                          required: ["message"],
                        },
                      },
                    },
                  },
                  409: { description: "409 Error", content: {} },
                },
              },
            },
            "/api/files/{id}/versions/{path}": {
              delete: {
                operationId: "DELETE /api/files/:id{/versions}/*path",
                parameters: [
                  {
                    name: "id",
                    in: "path",
                    required: true,
                    schema: { type: "string" },
                  },
                  {
                    name: "path",
                    in: "path",
                    required: true,
                    schema: { type: "string" },
                  },
                ],
                responses: { 200: { description: "Success response" } },
              },
            },
          },
        });
      });

      it("should let the paths of the base specifications override the generated ones", async () => {
        const custom = { post: { responses: {} } };

        const specs = await engine.generateSpecs([contract], {
          ...baseSpecs,
          paths: { "/api/users/{id}": custom, "/api/custom": custom },
        } as OpenApiSpecs);

        expect(specs.paths).toEqual({
          "/api/users/{id}": custom,
          "/api/custom": custom,
        });
      });

      it("should name the contract whose specification cannot be generated", async () => {
        await expect(
          engine.generateSpecs(
            [{ method: "GET", path: "/api/users/:id" }],
            baseSpecs
          )
        ).rejects.toThrow("GET /api/users/:id");
      });
    });
  });
});
