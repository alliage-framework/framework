import { AbstractController, defineRouteMetadata } from "@alliage/webserver";
import { describe, it, expectTypeOf } from "vitest";
import { z } from "zod";

import { ActionInput, ActionOutput, defineContract } from "../contract.js";
import { Implement, implement } from "../decorations.js";

// What the compiler accepts and refuses for an action: nothing here runs
describe("rest-api/typed actions", () => {
  const getPlanet = defineContract({
    method: "GET",
    path: "/api/planets/:id",
    params: z.object({ id: z.number() }),
    response: z.object({
      id: z.number(),
      kind: z.enum(["rocky", "gas"]),
      habitable: z.literal(false),
      position: z.tuple([z.number(), z.string()]),
      moons: z.array(z.object({ name: z.string(), size: z.enum(["small", "large"]) })),
      discoveredAt: z.date().optional(),
      atmosphere: z
        .discriminatedUnion("type", [
          z.object({ type: z.literal("none") }),
          z.object({ type: z.literal("gas"), pressure: z.number() }),
        ])
        .nullable(),
    }),
  });
  const deletePlanet = defineContract({
    method: "DELETE",
    path: "/api/planets/:id",
    params: z.object({ id: z.number() }),
  });

  describe("implement", () => {
    it("should type the input and what is returned from the contract, without the action declaring either", () => {
      class PlanetsController extends AbstractController {
        // Literals, a tuple, nested objects: returned as they are written
        getPlanet = implement(this, getPlanet, async ({ params }) => {
          expectTypeOf(params).toEqualTypeOf<{ id: number }>();
          return {
            id: params.id,
            kind: "rocky",
            habitable: false,
            position: [3, "third"],
            moons: [{ name: "Moon", size: "small" }],
            discoveredAt: new Date(),
            atmosphere: { type: "gas", pressure: 1 },
          };
        });

        // One value or another, and not asynchronous
        getAnyPlanet = implement(this, getPlanet, ({ params }) => {
          if (params.id > 4) {
            return {
              id: params.id,
              kind: "gas",
              habitable: false,
              position: [5, "fifth"],
              moons: [],
              atmosphere: null,
            };
          }
          return {
            id: params.id,
            kind: "rocky",
            habitable: false,
            position: [1, "first"],
            moons: [],
            atmosphere: { type: "none" },
          };
        });

        // A part the contract does not declare is not there
        deletePlanet = implement(this, deletePlanet, async ({ params, body }) => {
          expectTypeOf(params).toEqualTypeOf<{ id: number }>();
          expectTypeOf(body).toBeUndefined();
        });

        // Only throws
        getLostPlanet = implement(this, getPlanet, async () => {
          throw new Error("Lost");
        });
      }

      // The property is the action
      expectTypeOf(new PlanetsController().deletePlanet).parameter(0).toEqualTypeOf<
        ActionInput<typeof deletePlanet>
      >();
    });

    it("should refuse an action that does not return what its contract declares, down to its values", () => {
      class PlanetsController extends AbstractController {
        // @ts-expect-error A property of the response is missing
        withoutKind = implement(this, getPlanet, async () => ({
          id: 3,
          habitable: false,
          position: [3, "third"],
          moons: [],
          atmosphere: null,
        }));

        // @ts-expect-error Not a kind of planet the contract knows
        withWrongValue = implement(this, getPlanet, async () => ({
          id: 3,
          kind: "liquid",
          habitable: false,
          position: [3, "third"],
          moons: [],
          atmosphere: null,
        }));

        // @ts-expect-error Nothing is returned
        withoutReturn = implement(this, getPlanet, async () => {
          // empty
        });

        // @ts-expect-error Not what the contract declares as its input
        withWrongInput = implement(this, deletePlanet, async (_input: { params: { id: string } }) => {
          // empty
        });
      }

      expectTypeOf(PlanetsController).toBeConstructibleWith();
    });
  });

  describe("the decorators of a route", () => {
    // What the guards, the throttler and the response cache are made of
    const Role = defineRouteMetadata<string>().decorate;

    it("should be accepted on both kinds of actions, and refused on what is not one", () => {
      class PlanetsController extends AbstractController {
        @Role("astronomer")
        deletePlanet = implement(this, deletePlanet, async () => {
          // empty
        });

        @Role("astronomer")
        @Implement(deletePlanet)
        async deletePlanetToo() {
          // empty
        }

        // @ts-expect-error Not an action
        @Role("astronomer")
        planets = 8;
      }

      expectTypeOf(PlanetsController).toBeConstructibleWith();
    });
  });

  describe("@Implement", () => {
    it("should accept a method whose input and returned value are those of the contract", () => {
      class PlanetsController extends AbstractController {
        // The return type is the one the compiler infers when it fits
        @Implement(deletePlanet)
        async deletePlanet({ params }: ActionInput<typeof deletePlanet>) {
          expectTypeOf(params.id).toBeNumber();
        }

        // Declared, for a response whose literals the compiler would widen
        @Implement(getPlanet)
        async getPlanet({ params }: ActionInput<typeof getPlanet>): Promise<ActionOutput<typeof getPlanet>> {
          return {
            id: params.id,
            kind: "rocky",
            habitable: false,
            position: [3, "third"],
            moons: [],
            atmosphere: null,
          };
        }

        // Declared too: a method that only throws is inferred as returning nothing
        @Implement(getPlanet)
        async getLostPlanet(): Promise<never> {
          throw new Error("Lost");
        }
      }

      expectTypeOf(PlanetsController).toBeConstructibleWith();
    });

    it("should refuse a method that does not fit the contract", () => {
      class PlanetsController extends AbstractController {
        // @ts-expect-error A property of the response is missing
        @Implement(getPlanet)
        async withoutKind() {
          return {
            id: 3,
            habitable: false as const,
            position: [3, "third"] as [number, string],
            moons: [],
            atmosphere: null,
          };
        }

        // @ts-expect-error A string where the contract has two values: the compiler widened it
        @Implement(getPlanet)
        async withWidenedValue() {
          return {
            id: 3,
            kind: "rocky",
            habitable: false as const,
            position: [3, "third"] as [number, string],
            moons: [],
            atmosphere: null,
          };
        }

        // @ts-expect-error Nothing is returned
        @Implement(getPlanet)
        async withoutReturn() {
          // empty
        }

        // @ts-expect-error Not what the contract declares as its input
        @Implement(deletePlanet)
        async withWrongInput(_input: { params: { id: string } }) {
          // empty
        }
      }

      expectTypeOf(PlanetsController).toBeConstructibleWith();
    });
  });
});
