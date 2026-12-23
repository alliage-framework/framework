import { defineContract } from "@alliage/rest-api";
import { z } from "zod";

export const sayHello = defineContract({
  method: "GET",
  path: "/api/hello/:name",
  summary: "Says hello to someone",
  params: z.object({
    name: z.string().regex(/^[a-zA-Z]+$/),
  }),
  query: z.object({
    lang: z.enum(["en", "fr"]).optional(),
  }),
  response: z.object({
    message: z.string(),
  }),
});
