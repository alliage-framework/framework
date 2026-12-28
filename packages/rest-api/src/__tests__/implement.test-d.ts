import { AbstractController } from "@alliage/webserver";
import { describe, it, expectTypeOf } from "vitest";
import { z } from "zod";

import { ActionInput, ActionOutput, defineContract } from "../contract.js";
import { Implement } from "../decorations.js";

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

  it("should take the return type of an action from its contract, without the action declaring it", () => {
    class PlanetsController extends AbstractController {
      // Literals, a tuple, nested objects: returned as they are written
      @Implement(getPlanet)
      async getPlanet({ params }: ActionInput<typeof getPlanet>) {
        return {
          id: params.id,
          kind: "rocky",
          habitable: false,
          position: [3, "third"],
          moons: [{ name: "Moon", size: "small" }],
          discoveredAt: new Date(),
          atmosphere: { type: "gas", pressure: 1 },
        };
      }

      // One value or another
      @Implement(getPlanet)
      async getAnyPlanet({ params }: ActionInput<typeof getPlanet>) {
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
      }

      // Not asynchronous
      @Implement(getPlanet)
      getPlanetNow() {
        return {
          id: 3,
          kind: "rocky",
          habitable: false,
          position: [3, "third"],
          moons: [],
          atmosphere: null,
        };
      }

      // A contract without a response accepts anything
      @Implement(deletePlanet)
      async deletePlanet() {
        // empty
      }

      // The one return type to declare: a method that only throws is inferred as returning
      // nothing, which is not a planet
      @Implement(getPlanet)
      async getLostPlanet(): Promise<never> {
        throw new Error("Lost");
      }
    }

    expectTypeOf(PlanetsController).toBeConstructibleWith();
  });

  it("should refuse an action that does not return what its contract declares", () => {
    class PlanetsController extends AbstractController {
      // @ts-expect-error A property of the response is missing
      @Implement(getPlanet)
      async withoutKind() {
        return {
          id: 3,
          habitable: false,
          position: [3, "third"],
          moons: [],
          atmosphere: null,
        };
      }

      // @ts-expect-error A number where the contract has a string
      @Implement(getPlanet)
      async withWrongType() {
        return {
          id: 3,
          kind: 4,
          habitable: false,
          position: [3, "third"],
          moons: [],
          atmosphere: null,
        };
      }

      // @ts-expect-error A wrong type inside an array
      @Implement(getPlanet)
      async withWrongMoons() {
        return {
          id: 3,
          kind: "rocky",
          habitable: false,
          position: [3, "third"],
          moons: [{ name: "Moon", size: 12 }],
          atmosphere: null,
        };
      }

      // @ts-expect-error Nothing is returned
      @Implement(getPlanet)
      async withoutReturn() {
        // empty
      }

      // @ts-expect-error Not what the contract declares as its input
      @Implement(getPlanet)
      async withWrongInput(_input: { params: { id: string } }) {
        return {
          id: 3,
          kind: "rocky",
          habitable: false,
          position: [3, "third"],
          moons: [],
          atmosphere: null,
        };
      }
    }

    expectTypeOf(PlanetsController).toBeConstructibleWith();
  });

  it("should check the values themselves for an action that declares its return type", () => {
    class PlanetsController extends AbstractController {
      @Implement(getPlanet)
      async getPlanet(): Promise<ActionOutput<typeof getPlanet>> {
        return {
          id: 3,
          // @ts-expect-error Not a kind of planet the contract knows
          kind: "liquid",
          habitable: false,
          position: [3, "third"],
          moons: [],
          atmosphere: null,
        };
      }
    }

    expectTypeOf(PlanetsController).toBeConstructibleWith();
  });
});
