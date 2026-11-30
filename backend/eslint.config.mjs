import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const strictRules = {
  'max-lines': ['error', { max: 150, skipBlankLines: false, skipComments: false }],
  'max-lines-per-function': ['error', { max: 30, skipBlankLines: true, skipComments: true }],
  complexity: ['error', 8],
  'max-depth': ['error', 3],
  'max-params': ['error', 3],
  curly: ['error', 'all'],
  eqeqeq: ['error', 'always'],
  'no-var': 'error',
  'prefer-const': 'error',
  'no-nested-ternary': 'error',
  'no-empty': 'error',
  'no-console': 'error',
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/no-non-null-assertion': 'error',
  '@typescript-eslint/explicit-function-return-type': ['error', { allowExpressions: true }],
  '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }]
};

const typeCheckedConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ['src/**/*.ts']
}));

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'eslint.config.mjs']
  },
  js.configs.recommended,
  ...typeCheckedConfigs,
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      ...strictRules,
      '@typescript-eslint/no-floating-promises': 'error'
    }
  },
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['tests/**/*.ts']
  })),
  {
    files: ['tests/**/*.ts'],
    languageOptions: {
      globals: globals.node
    },
    rules: {
      ...strictRules,
      'max-lines-per-function': 'off',
      'no-console': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off'
    }
  }
);
