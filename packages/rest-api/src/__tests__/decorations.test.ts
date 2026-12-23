import { describe, it, expect } from "vitest";
import {
  AbstractController,
  HTTP_METHOD,
  RouteHandler,
} from "@alliage/webserver";
import { z } from "zod";

import { ActionInput, defineContract } from "../contract.js";
import { getContract, Implement } from "../decorations.js";

describe("decorations", () => {
  const getUser = defineContract({
    method: "GET",
    path: "/api/users/:id",
    params: z.object({ id: z.string() }),
    response: z.object({ id: z.string() }),
  });
  const deleteUser = defineContract({
    method: "DELETE",
    path: "/api/users/:id",
  });

  class UserController extends AbstractController {
    // @ts-expect-error The action does not return what the contract declares
    @Implement(getUser)
    async invalidOutput() {
      return { name: "John" };
    }

    // @ts-expect-error The action does not accept what the contract declares
    @Implement(getUser)
    async invalidInput(_input: { params: { id: number } }) {
      return { id: "42" };
    }


    @Implement(getUser)
    async getUser({ params }: ActionInput<typeof getUser>) {
      return { id: params.id };
    }

    @Implement(deleteUser)
    deleteUser() {
      // empty
    }

    notAnAction() {
      // empty
    }
  }

  describe("#Implement", () => {
    it("should register the route of the contract on the controller", () => {
      const controller = new UserController();

      expect(controller.getRoutes()).toEqual([
        [HTTP_METHOD.GET, "/api/users/:id", controller.invalidOutput],
        [HTTP_METHOD.GET, "/api/users/:id", controller.invalidInput],
        [HTTP_METHOD.GET, "/api/users/:id", controller.getUser],
        [HTTP_METHOD.DELETE, "/api/users/:id", controller.deleteUser],
      ]);
    });
  });

  describe("#getContract", () => {
    it("should return the contract a route handler implements", () => {
      const controller = new UserController();

      expect(getContract(controller.getUser as RouteHandler)).toBe(getUser);
      expect(getContract(controller.deleteUser)).toBe(deleteUser);
    });

    it("should return nothing for a handler that does not implement a contract", () => {
      expect(getContract(new UserController().notAnAction)).toBeUndefined();
    });
  });
});
