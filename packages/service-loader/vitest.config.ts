import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'service-loader',
    globals: true,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
    // Type-level tests: *.test-d.ts files are only compiled, never run
    typecheck: {
      enabled: true,
      include: ['src/**/__tests__/**/*.test-d.ts'],
      tsconfig: './tsconfig.typecheck.json',
    },
  },
});
