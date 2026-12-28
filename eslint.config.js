import { defineConfig } from 'eslint/config';
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/.alliage-sandboxes/**',
      '**/vitest.config.ts',
      '.nx/**',
      // Not part of the workspace yet
      'dists/**',
      'website/**',
    ],
  },
  { files: ['**/*.{js,mjs,cjs,ts}'], plugins: { js }, extends: ['js/recommended'] },
  { files: ['**/*.{js,mjs,cjs,ts}'], languageOptions: { globals: globals.node } },
  tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    // oRPC stays behind the RestEngine interface, so that it can be replaced without touching the rest
    // Its integration scenario (integration-tests/rest-api) is not concerned: it plays an
    // application and its frontend, which share contracts written with oRPC
    files: ['packages/rest-api/**'],
    ignores: ['packages/rest-api/src/engine/orpc/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@orpc/*'],
              message: 'Only packages/rest-api/src/engine/orpc may import oRPC.',
            },
          ],
        },
      ],
    },
  },
  {
    // pino stays behind AbstractLoggerEngine, for the same reason
    files: ['packages/logger/**'],
    ignores: ['packages/logger/src/engine/pino/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^pino(-|/|$)',
              message: 'Only packages/logger/src/engine/pino may import pino.',
            },
          ],
        },
      ],
    },
  },
  {
    // The former core and web repositories did not lint their tests: keep them loose for now
    files: ['**/__tests__/**', '**/integration-tests/**'],
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-function-type': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      'prefer-const': 'off',
    },
  },
]);
