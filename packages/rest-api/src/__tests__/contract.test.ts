import { describe, it, expect, expectTypeOf } from "vitest";
import { z } from "zod";

import { Contract, defineContract, routesOf } from "../contract.js";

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

  describe("#routesOf", () => {
    it("should return the contracts it receives, typed as the routes of a sandbox", () => {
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

      const routes = routesOf(contracts);

      expect(routes).toBe(contracts);
      expectTypeOf(routes).toEqualTypeOf<{
        updateUser: {
          method: string;
          path: string;
          "~route"?: {
            params: { id: number };
            query: { notify?: boolean };
            body: { name: string };
            response: { id: number; name?: string };
          };
        };
        // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        ping: { method: string; path: string; "~route"?: {} };
        // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        loose: { method: string; path: string; "~route"?: {} };
      }>();
    });
  });
});
