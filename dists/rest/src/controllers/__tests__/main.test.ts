import { describe, it, expect } from "vitest";
import MainController from "../main";

describe("controllers/main", () => {
  describe("MainController", () => {
    const controller = new MainController();

    describe("#main", () => {
      it("should return a message in english saying hello to John", async () => {
        const res = await controller.main({
          params: { name: "John" },
          query: { lang: "en" },
          body: undefined,
        });

        expect(res).toEqual({
          message: "Hello, John!",
        });
      });

      it("should return a message in french saying hello to Jean", async () => {
        const res = await controller.main({
          params: { name: "Jean" },
          query: { lang: "fr" },
          body: undefined,
        });

        expect(res).toEqual({
          message: "Salut Jean !",
        });
      });

      it("should pick english by default if no language is provided", async () => {
        const res = await controller.main({
          params: { name: "Marc" },
          query: {},
          body: undefined,
        });

        expect(res).toEqual({
          message: "Hello, Marc!",
        });
      });
    });
  });
});
