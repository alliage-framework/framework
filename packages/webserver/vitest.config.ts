import { resolve } from 'node:path';
import { defineProject } from 'vitest/config';

export default defineProject({
  resolve: {
    // Some tests import the package by its own name
    alias: { '@alliage/webserver': resolve(import.meta.dirname, 'src/index.ts') },
  },
  test: {
    name: 'webserver',
    globals: true,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
