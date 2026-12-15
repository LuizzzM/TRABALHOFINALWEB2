import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default [
  { ignores: ['node_modules/**', 'coverage/**', 'public/images/**', 'public/video/**'] },
  js.configs.recommended,
  {
    files: ['backend/**/*.js', 'api/**/*.js', '*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.node },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] },
  },
  // Scripts clássicos do front compartilham funções globais (api.js e ui.js carregam antes).
  {
    files: ['public/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'script',
      globals: { ...globals.browser, Chart: 'readonly' },
    },
    rules: { 'no-unused-vars': 'off' }, // funções declaradas aqui são usadas pelos HTML
  },
  {
    files: [
      'public/script.js',
      'public/js/dashboard-*.js',
      'public/js/gerenciamento.js',
      'public/js/painel.js',
    ],
    languageOptions: {
      globals: {
        ROLE_HOME: 'readonly',
        PAGE_ROLES: 'readonly',
        API_URL: 'readonly',
        apiRequest: 'readonly',
        clearSession: 'readonly',
        logout: 'readonly',
        requireRole: 'readonly',
        escapeHtml: 'readonly',
        formatDateBR: 'readonly',
        todayISO: 'readonly',
        showToast: 'readonly',
      },
    },
  },
  {
    files: ['public/js/dashboard-*.js', 'public/js/gerenciamento.js'],
    languageOptions: {
      globals: {
        STATUS_BADGE: 'readonly',
        ENROLLMENT_LABEL: 'readonly',
        WEEKDAYS: 'readonly',
        MATERIAL_TYPES: 'readonly',
        statusBadge: 'readonly',
        pctText: 'readonly',
        emptyState: 'readonly',
        errorState: 'readonly',
        stars: 'readonly',
        queryString: 'readonly',
        kpi: 'readonly',
        bars: 'readonly',
        formulasHtml: 'readonly',
        ensureSection: 'readonly',
        carregar: 'readonly',
        acao: 'readonly',
        optionList: 'readonly',
        paginationHtml: 'readonly',
        fieldHtml: 'readonly',
        lessonKpis: 'readonly',
      },
    },
  },
  { files: ['public/js/ui.js'], languageOptions: { globals: { logout: 'readonly' } } },
  prettier,
];
