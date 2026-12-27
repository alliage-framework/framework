import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'response-cache',
    globals: true,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
