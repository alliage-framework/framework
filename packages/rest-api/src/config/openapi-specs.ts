import { defineConfig } from "@alliage/config-loader";
import { z } from "zod";

export const CONFIG_NAME = "rest-api-openapi-specs";

// The OpenAPI 3.1 document, down to the level an application writes by hand: what the
// contracts generate (parameters, bodies, responses, components) is left open. Every
// object is loose so that the specification extensions (`x-…`) are kept.
const externalDocs = z.looseObject({
  description: z.string().optional(),
  url: z.string(),
});

const server = z.looseObject({
  description: z.string().optional(),
  url: z.string(),
  variables: z
    .record(
      z.string(),
      z.looseObject({
        default: z.string(),
        description: z.string().optional(),
        enum: z.array(z.string()).optional(),
      })
    )
    .optional(),
});

const security = z.array(z.record(z.string(), z.array(z.string())));

const operation = z.looseObject({
  callbacks: z.record(z.string(), z.any()).optional(),
  deprecated: z.boolean().optional(),
  description: z.string().optional(),
  externalDocs: externalDocs.optional(),
  operationId: z.string().optional(),
  parameters: z.array(z.any()).optional(),
  requestBody: z.any().optional(),
  responses: z.looseObject({ default: z.any().optional() }).optional(),
  security: security.optional(),
  servers: z.array(server).optional(),
  summary: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

const pathItem = z.looseObject({
  $ref: z.string().optional(),
  delete: operation.optional(),
  description: z.string().optional(),
  get: operation.optional(),
  head: operation.optional(),
  options: operation.optional(),
  parameters: z.array(z.any()).optional(),
  patch: operation.optional(),
  post: operation.optional(),
  put: operation.optional(),
  servers: z.array(server).optional(),
  summary: z.string().optional(),
  trace: operation.optional(),
});

export const schema = z.looseObject({
  components: z
    .looseObject({
      callbacks: z.record(z.string(), z.any()).optional(),
      examples: z.record(z.string(), z.any()).optional(),
      headers: z.record(z.string(), z.any()).optional(),
      links: z.record(z.string(), z.any()).optional(),
      parameters: z.record(z.string(), z.any()).optional(),
      pathItems: z.record(z.string(), pathItem).optional(),
      requestBodies: z.record(z.string(), z.any()).optional(),
      responses: z.record(z.string(), z.any()).optional(),
      schemas: z.record(z.string(), z.any()).optional(),
      securitySchemes: z.record(z.string(), z.any()).optional(),
    })
    .optional(),
  externalDocs: externalDocs.optional(),
  info: z.looseObject({
    contact: z
      .looseObject({
        email: z.string().optional(),
        name: z.string().optional(),
        url: z.string().optional(),
      })
      .optional(),
    description: z.string().optional(),
    license: z
      .looseObject({
        identifier: z.string().optional(),
        name: z.string(),
        url: z.string().optional(),
      })
      .optional(),
    summary: z.string().optional(),
    termsOfService: z.string().optional(),
    title: z.string(),
    version: z.string(),
  }),
  jsonSchemaDialect: z.string().optional(),
  openapi: z.string(),
  paths: z.record(z.string(), z.any()).optional(),
  security: security.optional(),
  servers: z.array(server).optional(),
  tags: z
    .array(
      z.looseObject({
        description: z.string().optional(),
        externalDocs: externalDocs.optional(),
        name: z.string(),
      })
    )
    .optional(),
  webhooks: z.record(z.string(), pathItem).optional(),
});

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = z.infer<typeof schema>;
