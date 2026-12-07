import js from '@eslint/js'
import eslintConfigPrettier from 'eslint-config-prettier/flat'
import globals from 'globals'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      react.configs.flat.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
    },
  },
  // To-be T26 (Q26-10 a): jsx-a11y recommended — lỗi ở giao diện thi/luyện tập/câu hỏi/media, cảnh báo ở phần còn lại
  {
    files: ['src/**/*.jsx'],
    plugins: { 'jsx-a11y': jsxA11y },
    rules: Object.fromEntries(Object.entries(jsxA11y.flatConfigs.recommended.rules)
      .filter(([, level]) => (Array.isArray(level) ? level[0] : level) !== 'off').map(([rule]) => [rule, 'warn'])),
  },
  {
    files: ['src/pages/attempts/**/*.jsx', 'src/pages/practice/**/*.jsx', 'src/components/question/**/*.jsx', 'src/components/media/**/*.jsx'],
    rules: jsxA11y.flatConfigs.recommended.rules,
  },
  eslintConfigPrettier,
])
