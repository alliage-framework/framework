import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    include: ['**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/.alliage-sandboxes/**'],
    environment: 'node',
    globals: true,
    // A test starts the application or the compiler, sometimes both
    testTimeout: 20000,
  },
});
