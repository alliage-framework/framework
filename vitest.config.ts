import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Each package declares its own project in packages/<name>/vitest.config.ts
    projects: ['packages/*'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['packages/*/src/**/*.ts'],
      exclude: ['**/__tests__/**', '**/__mocks__/**', 'packages/rest-api/src/generated/**'],
      // Every package is fully covered: keep it that way
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
