import { z } from 'zod';

import { defineConfig } from '../../../../index.js';

export const CONFIG_NAME = 'dummy';
export const config = defineConfig(CONFIG_NAME, z.strictObject({ port: z.number() }));
export const other = defineConfig('other', z.looseObject({}));
export const notAConfig = { kind: 'config', name: 'fake' };
export default class DummyModule {}
