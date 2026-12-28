import { oc } from "@orpc/contract";
import { z } from "zod";

// What a package shared with a frontend would hold: nothing here knows Alliage
export const renamePlanet = oc
  .route({
    method: "PUT",
    path: "/api/planets/{id}",
    inputStructure: "detailed",
    summary: "Renames a planet",
  })
  .errors({
    NOT_FOUND: {
      message: "The planet does not exist.",
      data: z.object({ id: z.number() }),
    },
  })
  .input(
    z.object({
      params: z.object({ id: z.number().int() }),
      query: z.object({ uppercase: z.boolean().optional() }),
      body: z.object({ name: z.string().min(1) }),
    })
  )
  .output(z.object({ id: z.number(), name: z.string() }));
