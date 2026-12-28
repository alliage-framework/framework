import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    // The contracts of the scenario import the module by its name, which only its sandbox links
    alias: { '@alliage/rest-api': `${import.meta.dirname}/../dist/index.js` },
  },
  test: {
    include: ['**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/.alliage-sandboxes/**'],
    environment: 'node',
    globals: true,
  },
});
