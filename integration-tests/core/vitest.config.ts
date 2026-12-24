import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/.alliage-sandboxes/**'],
    environment: 'node',
    globals: true,
    // A test starts the application once or several times, each a new Node.js process
    testTimeout: 20000,
    // The assertions on the commands output expect it not to be colored
    env: { FORCE_COLOR: '0' },
  },
});
