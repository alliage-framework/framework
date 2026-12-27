import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    include: ['**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/.alliage-sandboxes/**'],
    environment: 'node',
    globals: true,
    // A test waits for jobs that go through RabbitMQ, or starts the application
    testTimeout: 30000,
  },
});
