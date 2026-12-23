import { z } from 'zod';

export const CONFIG_NAME = 'parameters';
export const schema = z.looseObject({});

export type Config = z.infer<typeof schema>;
