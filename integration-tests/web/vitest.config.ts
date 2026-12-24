import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/.alliage-sandboxes/**'],
    environment: 'node',
    globals: true,
    // A test may start a server of its own, or wait for one that never starts
    testTimeout: 20000,
  },
});
