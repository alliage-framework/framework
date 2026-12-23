import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'parameters-loader',
    globals: true,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
