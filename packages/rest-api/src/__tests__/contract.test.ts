import { describe, it, expect, expectTypeOf } from "vitest";
import { z } from "zod";

import { Contract, defineContract, RoutesOf } from "../contract.js";

describe("contract", () => {
  describe("#defineContract", () => {
    it("should return the contract it receives", () => {
      const contract = {
        method: "GET" as const,
        path: "/api/users/:id",
        params: z.object({ id: z.string() }),
      };

      expect(defineContract(contract)).toBe(contract);
    });
  });

  describe("RoutesOf", () => {
    it("should give the routes of the contracts, by method and path", () => {
      const contracts = {
        updateUser: defineContract({
          method: "PUT",
          path: "/api/users/:id",
          params: z.object({ id: z.number() }),
          // What a client sends is what the schemas accept, what it receives what they return
          query: z.object({ notify: z.boolean().default(false) }),
          body: z.object({ name: z.string() }),
          response: z.object({ id: z.number(), name: z.string().optional() }),
        }),
        ping: defineContract({ method: "GET", path: "/api/ping" }),
        // The path of a contract that is not declared with `defineContract` is any string
        unknown: { method: "GET", path: "/api/unknown" } as Contract,
        notAContract: z.string(),
      };

      expectTypeOf<RoutesOf<typeof contracts>>().toEqualTypeOf<{
        "PUT /api/users/:id": {
          params: { id: number };
          query: { notify?: boolean };
          body: { name: string };
          response: { id: number; name?: string };
        };
        // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        "GET /api/ping": {};
      }>();
      expect(contracts.updateUser.path).toEqual("/api/users/:id");
    });
  });
});
