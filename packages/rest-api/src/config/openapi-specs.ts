import { defineConfig } from "@alliage/config-loader";

import { OpenApiv31, OpenApiv31Schema } from "../generated/schemas/v3.1.js";

export const CONFIG_NAME = "rest-api-openapi-specs";

export const schema = OpenApiv31Schema;

export const config = defineConfig(CONFIG_NAME, schema);

export type Config = OpenApiv31;
