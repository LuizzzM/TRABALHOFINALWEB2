import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // Testes com PostgreSQL real rodam à parte: npm run test:integration
    exclude: ['tests/integration/**', 'node_modules/**'],
    env: { NODE_ENV: 'test' },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      exclude: ['src/server.js', 'src/repositories/**'], // server.js só liga as peças; repositories Prisma são cobertos pelos testes de integração
      reporter: ['text-summary', 'text', 'html', 'lcov', 'json-summary'],
      reportsDirectory: '../coverage',
    },
  },
});
