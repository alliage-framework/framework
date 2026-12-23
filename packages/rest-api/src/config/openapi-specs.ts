import { OpenApiv31, OpenApiv31Schema } from "../generated/schemas/v3.1.js";

export const CONFIG_NAME = "rest-api-openapi-specs";

export const schema = OpenApiv31Schema;

export type Config = OpenApiv31;

declare module "@alliage/di" {
  interface ParameterRegistry {
    [CONFIG_NAME]: Config;
  }
}
