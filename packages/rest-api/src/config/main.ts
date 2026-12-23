import { defineConfig } from "@alliage/config-loader";
import { z } from "zod";

export const CONFIG_NAME = "rest-api";

export const schema = z.strictObject({
  schema: z.strictObject({
    enable: z.boolean(),
    path: z.string(),
  }),
  metadata: z.strictObject({
    sources: z.array(z.string()),
    path: z.string(),
  }),
  allowedOrigins: z
    .array(
      z.strictObject({
        origin: z.string(),
        headers: z.array(z.string()).optional(),
        maxAge: z.number().optional(),
        methods: z.array(z.string()).optional(),
      })
    )
    .optional(),
  development: z.strictObject({
    disableMetadataGeneration: z.boolean(),
  }),
  validation: z.strictObject({
    requests: z.strictObject({
      enable: z.boolean(),
    }),
    responses: z.strictObject({
      enable: z.boolean(),
      errors: z.strictObject({
        returnErrors: z.boolean(),
        statusCode: z.number(),
      }),
    }),
  }),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
