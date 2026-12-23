import { describe, it, expect } from "vitest";
import { z } from "zod";

import { defineContract } from "../contract.js";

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
});
