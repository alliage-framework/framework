import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'di',
    globals: true,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
    // The parameter types are part of the API: *.test-d.ts files assert them
    // (the unit tests themselves are not type-checked, hence ignoreSourceErrors)
    typecheck: {
      enabled: true,
      include: ['src/**/__tests__/**/*.test-d.ts'],
      ignoreSourceErrors: true,
    },
  },
});
