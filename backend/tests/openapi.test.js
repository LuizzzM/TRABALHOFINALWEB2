import { describe, it, expect } from 'vitest';
import { createRoutes } from '../src/routes/index.js';
import { openapi } from '../src/docs/openapi.js';

// Lê as rotas realmente registradas no Express e compara com a especificação OpenAPI.
const stub = new Proxy({}, { get: () => new Proxy({}, { get: () => (_q, s) => s }) });
const router = createRoutes({
  controllers: stub,
  authenticate: (_q, _s, n) => n(),
  avatarUpload: [(_q, _s, n) => n()],
});

const registered = router.stack
  .filter((l) => l.route)
  .flatMap((l) =>
    Object.keys(l.route.methods).map(
      (m) => `${m.toUpperCase()} /api${l.route.path.replace(/:(\w+)/g, '{$1}')}`,
    ),
  );
// Rotas de health ficam no app.js (fora do router).
registered.push('GET /api/health', 'GET /api/health/ready');

const documented = Object.entries(openapi.paths).flatMap(([p, methods]) =>
  Object.keys(methods).map((m) => `${m.toUpperCase()} ${p}`),
);

describe('OpenAPI x rotas do Express', () => {
  it('toda rota registrada está documentada', () => {
    expect(registered.filter((r) => !documented.includes(r))).toEqual([]);
  });

  it('toda rota documentada existe de fato (sem documentação fantasma)', () => {
    expect(documented.filter((d) => !registered.includes(d))).toEqual([]);
  });

  it('rotas protegidas declaram Bearer JWT e respostas de erro', () => {
    for (const [p, methods] of Object.entries(openapi.paths)) {
      for (const [m, spec] of Object.entries(methods)) {
        expect(spec.tags?.length, `${m} ${p} sem tag`).toBeGreaterThan(0);
        expect(spec.responses, `${m} ${p} sem respostas`).toBeTruthy();
        if (spec.security) {
          expect(spec.responses[401], `${m} ${p} sem 401`).toBeTruthy();
        }
      }
    }
    expect(openapi.components.securitySchemes.bearerAuth.scheme).toBe('bearer');
  });

  it('todas as tags usadas estão declaradas e há exemplos nos principais POSTs', () => {
    const declared = openapi.tags.map((t) => t.name);
    for (const methods of Object.values(openapi.paths)) {
      for (const spec of Object.values(methods))
        for (const t of spec.tags) expect(declared).toContain(t);
    }
    expect(
      openapi.paths['/api/auth/login'].post.requestBody.content['application/json'].example,
    ).toBeTruthy();
    expect(
      openapi.paths['/api/lessons'].post.requestBody.content['application/json'].example,
    ).toBeTruthy();
  });
});
