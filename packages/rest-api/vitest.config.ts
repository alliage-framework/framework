import { resolve } from 'node:path';
import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'rest-api',
    globals: true,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
    testTimeout: 10000,
    env: { __ALLIAGE_REST_API_MODULE_PATH__: resolve(import.meta.dirname, 'src') },
  },
});
