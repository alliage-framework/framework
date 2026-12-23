import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'error-handler',
    globals: true,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
