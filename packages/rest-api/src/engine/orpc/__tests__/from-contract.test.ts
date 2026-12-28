import { describe, it, expect, expectTypeOf } from "vitest";
import { oc } from "@orpc/contract";
import { AbstractRequest } from "@alliage/webserver";
import { z } from "zod";

import { ActionInput, ActionOutput } from "../../../contract.js";
import { fromORPCContract } from "../from-contract.js";
import { ORPCEngine } from "../index.js";

describe("engine/orpc/from-contract", () => {
  describe("#fromORPCContract", () => {
    const params = z.object({ id: z.number().int() });
    const query = z.object({ notify: z.boolean().optional() });
    const body = z.object({ name: z.string() });
    const output = z.object({ id: z.number(), name: z.string() });
    const notFound = z.object({ id: z.number() });

    const updateUser = oc
      .route({
        method: "PUT",
        path: "/api/users/{id}/{field}.json",
        inputStructure: "detailed",
        successStatus: 201,
        successDescription: "The updated user",
        summary: "Updates a user",
        description: "Updates the user having the given id",
        tags: ["users"],
        operationId: "updateUser",
      })
      .errors({
        NOT_FOUND: { data: notFound },
        // Not an error oRPC knows: it has no default status
        NAME_TAKEN: { status: 409, message: "The name is already used" },
        IGNORED: undefined,
      })
      .input(z.object({ params, query, body }))
      .output(output);

    it("should convert the route, the schemas and the errors", () => {
      const contract = fromORPCContract(updateUser);

      expect(contract).toEqual({
        method: "PUT",
        path: "/api/users/:id/:field.json",
        params,
        query,
        body,
        response: output,
        responseDescription: "The updated user",
        status: 201,
        errors: {
          404: { description: "Not Found", schema: notFound },
          409: { description: "The name is already used", schema: undefined },
        },
        summary: "Updates a user",
        description: "Updates the user having the given id",
        tags: ["users"],
        operationId: "updateUser",
      });

      expectTypeOf<ActionInput<typeof contract>>().toEqualTypeOf<{
        params: { id: number };
        query: { notify?: boolean };
        body: { name: string };
      }>();
      expectTypeOf<ActionOutput<typeof contract>>().toEqualTypeOf<{
        id: number;
        name: string;
      }>();
    });

    it("should convert a contract that only has a path", () => {
      const contract = fromORPCContract(oc.route({ path: "/api/ping" }));

      expect(contract).toEqual({
        // The method of oRPC when the route has none
        method: "POST",
        path: "/api/ping",
        errors: {},
      });

      expectTypeOf<ActionInput<typeof contract>>().toEqualTypeOf<{
        params: undefined;
        query: undefined;
        body: undefined;
      }>();
      expectTypeOf<ActionOutput<typeof contract>>().toBeUnknown();
    });

    it("should make a contract the engine validates and documents as any other", async () => {
      const engine = new ORPCEngine();
      const contract = fromORPCContract(
        oc
          .route({
            method: "GET",
            path: "/api/users/{id}",
            inputStructure: "detailed",
          })
          .errors({ NOT_FOUND: { data: notFound } })
          .input(z.object({ params, query }))
          .output(output)
      );

      expect(
        await engine.validateRequest(contract, {
          getMethod: () => "GET",
          getOriginalUrl: () => "/api/users/42?notify=true",
          getHeaders: () => ({}),
          getParams: () => ({ id: "42" }),
          getBody: () => undefined,
        } as unknown as AbstractRequest)
      ).toEqual({
        success: true,
        value: { params: { id: 42 }, query: { notify: true } },
      });

      const specs = await engine.generateSpecs([contract], {
        openapi: "3.1.0",
        info: { title: "Test", version: "1.0.0" },
      });
      const operation = (specs.paths as any)["/api/users/{id}"].get;

      expect(operation.parameters.map(({ name }: any) => name)).toEqual([
        "id",
        "notify",
      ]);
      expect(Object.keys(operation.responses)).toEqual(["200", "404"]);
      expect(operation.responses[404].description).toEqual("Not Found");
    });

    it.each([
      ["has no path", oc.route({ method: "GET" }), /"GET undefined".*path/],
      [
        "has a wildcard parameter",
        oc.route({ path: "/api/files/{+path}" }),
        /\{\+name\}/,
      ],
      [
        "has an input in the compact structure",
        oc.route({ path: "/api/users/{id}" }).input(params),
        /"POST \/api\/users\/\{id\}".*"detailed" input structure/,
      ],
      [
        "has an input that is not a Zod object",
        oc
          .route({ path: "/api/users", inputStructure: "detailed" })
          .input(z.union([z.object({ body }), z.object({ query })])),
        /input is not a Zod object/,
      ],
      [
        "has an input declaring something else than the params, the query and the body",
        oc
          .route({ path: "/api/users", inputStructure: "detailed" })
          .input(z.object({ body, headers: z.object({}) })),
        /declares headers, where only params, query, body are supported/,
      ],
      [
        "has an output in the detailed structure",
        oc.route({ path: "/api/users", outputStructure: "detailed" }),
        /"detailed" output structure/,
      ],
      [
        "has an output that is not a Zod schema",
        oc.route({ path: "/api/users" }).output(output["~standard"] && {
          "~standard": output["~standard"],
        }),
        /output is not a Zod schema/,
      ],
      [
        "has error data that is not a Zod schema",
        oc.route({ path: "/api/users" }).errors({
          NOT_FOUND: { data: { "~standard": notFound["~standard"] } },
        }),
        /"NOT_FOUND" error data is not a Zod schema/,
      ],
      [
        "has several errors with the same status",
        oc.route({ path: "/api/users" }).errors({
          NAME_TAKEN: { status: 409 },
          CONFLICT: {},
        }),
        /several of its errors have the status 409/,
      ],
    ])("should refuse a contract that %s", (_case, procedure, message) => {
      expect(() => fromORPCContract(procedure)).toThrow(message);
    });
  });
});
