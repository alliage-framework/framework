import { defineContract } from "@alliage/rest-api";
import { z } from "zod";

export const sayHello = defineContract({
  method: "POST",
  path: "/api/hello/:name",
  summary: "Says hello",
  params: z.object({
    name: z.string().regex(/^[a-zA-Z]+$/),
  }),
  query: z.object({
    language: z.enum(["fr", "en"]).optional(),
  }),
  body: z.object({
    age: z.number(),
  }),
  response: z.object({
    message: z.string(),
  }),
});
