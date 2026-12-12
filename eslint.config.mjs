import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/node_modules/**',
      '.data/**',
      '**/coverage/**',
      'packages/database/src/generated/**',
      'apps/web/public/**',
      'apps/web/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports', prefer: 'type-imports' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
  {
    // NestJS needs the runtime class for constructor injection metadata
    files: ['apps/api/src/**/*.ts'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks, '@next/next': nextPlugin },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
      // Pictures are owner-uploaded files or Instagram CDN images with a fixed, pixel-matched design: plain <img> is intentional
      // (next/image would re-encode them and needs every remote host listed ahead of time).
      '@next/next/no-img-element': 'off',
      // React-Compiler style hints from eslint-plugin-react-hooks 7. The flagged effects reset state when a route/prop changes or read
      // browser-only storage after mount (so server and first client render match); they are covered by the browser tests. Kept visible as warnings.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
    },
  },
  {
    files: ['scripts/qa/**/*.mjs'],
    languageOptions: { globals: { ...globals.browser } }, // page.evaluate callbacks run in the browser
  },
  {
    // command-line tools and QA scripts print their results
    files: [
      'scripts/**/*.mjs',
      'apps/api/src/cli/**/*.ts',
      'prisma/**/*.ts',
      'apps/web/scripts/**/*.mjs',
      'apps/api/test/**/*.ts',
      'prisma.config.ts',
    ],
    rules: { 'no-console': 'off' },
  },
);
