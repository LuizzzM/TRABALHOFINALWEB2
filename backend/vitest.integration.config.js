import { defineConfig } from 'vitest/config';

// Testes contra PostgreSQL real. Exigem DATABASE_URL_TEST apontando para um banco DE TESTE.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.int.test.js'],
    env: { NODE_ENV: 'test' },
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
