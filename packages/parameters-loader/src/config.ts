import { defineConfig } from '@alliage/config-loader';
import { z } from 'zod';

export const CONFIG_NAME = 'parameters';
export const schema = z.looseObject({});

/**
 * The content of the application's `config/parameters.yaml`. Free-form by
 * default; an application describes its own file by augmenting it:
 *
 *     declare module '@alliage/parameters-loader' {
 *       interface ApplicationParameters {
 *         messages: string[];
 *       }
 *     }
 *
 * The description is trusted: the file is only checked to be an object.
 */
export interface ApplicationParameters {
  [key: string]: unknown;
}

export const config = defineConfig(CONFIG_NAME, schema.pipe(z.custom<ApplicationParameters>()));

export type Config = z.infer<typeof schema>;
