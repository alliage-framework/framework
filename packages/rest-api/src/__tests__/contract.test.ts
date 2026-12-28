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
    it("should give the routes of the contracts, by name", () => {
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
        // Nothing is known of what a contract without its exact type accepts
        loose: { method: "GET", path: "/api/loose" } as Contract,
        notAContract: z.string(),
      };

      expectTypeOf<RoutesOf<typeof contracts>>().toEqualTypeOf<{
        updateUser: {
          params: { id: number };
          query: { notify?: boolean };
          body: { name: string };
          response: { id: number; name?: string };
        };
        // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        ping: {};
        // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        loose: {};
      }>();
      expect(Object.keys(contracts)).toHaveLength(4);
    });
  });
});
