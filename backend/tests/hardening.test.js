import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { createMemoryRepositories } from './helpers/memoryRepositories.js';
import { buildTestContext, auth } from './helpers/setup.js';

let ctx;
beforeEach(async () => {
  ctx = await buildTestContext();
});

const baseConfig = () => ({
  nodeEnv: 'test',
  jwtSecret: 'test-secret',
  jwtExpiresIn: '1h',
  timeZone: 'America/Sao_Paulo',
  uploadDir: fs.mkdtempSync(path.join(os.tmpdir(), 'tommusic-')),
  corsOrigin: '*',
  frontendDir: null,
});
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe('cabeçalhos, CSP e CORS', () => {
  it('envia CSP restritiva compatível com as páginas e sem unsafe-eval', async () => {
    const csp = (await request(ctx.app).get('/api/health')).headers['content-security-policy'];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain('https://cdnjs.cloudflare.com');
    expect(csp).toContain('https://fonts.googleapis.com');
    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('o Swagger UI continua carregando com a CSP', async () => {
    const res = await request(ctx.app).get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });

  it('em produção, CORS "*" vira apenas mesma origem (sem cabeçalho CORS)', async () => {
    const prod = createApp({
      repositories: createMemoryRepositories(),
      config: { ...baseConfig(), nodeEnv: 'production' },
    });
    const res = await request(prod).get('/api/health').set('Origin', 'https://site-qualquer.com');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('em produção, só as origens listadas recebem CORS', async () => {
    const prod = createApp({
      repositories: createMemoryRepositories(),
      config: { ...baseConfig(), nodeEnv: 'production', corsOrigin: 'https://escola.com.br' },
    });
    const ok = await request(prod).get('/api/health').set('Origin', 'https://escola.com.br');
    expect(ok.headers['access-control-allow-origin']).toBe('https://escola.com.br');
    const bad = await request(prod).get('/api/health').set('Origin', 'https://outro.com');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('health check e logs', () => {
  it('liveness responde sem consultar o banco', async () => {
    expect((await request(ctx.app).get('/api/health')).body).toEqual({ status: 'ok' });
  });

  it('readiness: 200 quando o banco responde', async () => {
    const app = createApp({
      repositories: createMemoryRepositories(),
      config: baseConfig(),
      healthCheck: async () => 1,
    });
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ready' });
  });

  it('readiness: 503 genérico quando o banco falha (sem vazar detalhes)', async () => {
    const app = createApp({
      repositories: createMemoryRepositories(),
      config: baseConfig(),
      healthCheck: async () => {
        throw new Error('connect ECONNREFUSED postgresql://user:senha@host/db');
      },
    });
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
    expect(JSON.stringify(res.body)).not.toMatch(/senha|postgresql|ECONNREFUSED/);
  });

  it('readiness: 503 quando o banco demora demais', async () => {
    const app = createApp({
      repositories: createMemoryRepositories(),
      config: baseConfig(),
      healthCheck: () => new Promise((resolve) => setTimeout(resolve, 5000)),
    });
    const started = Date.now();
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(503);
    expect(Date.now() - started).toBeLessThan(4000);
  }, 10000);

  it('devolve X-Request-Id (gerado ou o enviado, se seguro)', async () => {
    const gen = await request(ctx.app).get('/api/health');
    expect(gen.headers['x-request-id']).toMatch(/^[\w-]{8,}$/);
    const echoed = await request(ctx.app).get('/api/health').set('X-Request-Id', 'abc-123');
    expect(echoed.headers['x-request-id']).toBe('abc-123');
    const unsafe = await request(ctx.app).get('/api/health').set('X-Request-Id', 'a b<script>');
    expect(unsafe.headers['x-request-id']).not.toContain('<');
  });

  it('o log não contém senha nem token (redação do Authorization)', async () => {
    const lines = [];
    const { default: pino } = await import('pino');
    const logger = pino(
      { level: 'info', redact: ['req.headers.authorization'] },
      { write: (l) => lines.push(l) },
    );
    const app = createApp({
      repositories: createMemoryRepositories(),
      config: baseConfig(),
      logger,
    });
    await request(app)
      .post('/api/auth/login')
      .set('Authorization', 'Bearer SEGREDO-TOKEN')
      .send({ email: 'x@x.com', password: 'SENHA-SECRETA' });
    const all = lines.join('');
    expect(all).toContain('"method":"POST"');
    expect(all).toContain('"statusCode"');
    expect(all).not.toContain('SEGREDO-TOKEN');
    expect(all).not.toContain('SENHA-SECRETA');
  });
});

describe('erros', () => {
  it('erro interno devolve mensagem genérica, sem stack nem detalhes', async () => {
    const repos = createMemoryRepositories();
    repos.instrumentRepository.list = async () => {
      throw new Error('ERRO-INTERNO-SECRETO postgresql://u:p@h/db');
    };
    const app = createApp({ repositories: repos, config: baseConfig() });
    const res = await request(app).get('/api/instruments');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Erro interno do servidor' });
    expect(res.text).not.toMatch(/SECRETO|postgresql|stack/i);
  });

  it('corpo gigante vira 413; JSON malformado vira 400', async () => {
    const big = await request(ctx.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@a.com', password: 'x'.repeat(200000) }));
    expect(big.status).toBe(413);
    const bad = await request(ctx.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{ nao-e-json');
    expect(bad.status).toBe(400);
  });

  it('erro de vínculo do banco (P2003) vira 409', async () => {
    const repos = createMemoryRepositories();
    repos.instrumentRepository.create = async () => {
      throw Object.assign(new Error('fk'), { code: 'P2003' });
    };
    const app = createApp({ repositories: repos, config: baseConfig() });
    const adminHash = await (await import('bcryptjs')).default.hash('123456', 4);
    await repos.userRepository.create({
      name: 'A',
      email: 'a@t.com',
      role: 'ADMIN',
      passwordHash: adminHash,
    });
    const token = (
      await request(app).post('/api/auth/login').send({ email: 'a@t.com', password: '123456' })
    ).body.token;
    expect(
      (await request(app).post('/api/instruments').set(auth(token)).send({ name: 'Harpa' })).status,
    ).toBe(409);
  });
});

describe('autenticação JWT', () => {
  it('rejeita token expirado, assinatura errada, algoritmo none e token de usuário inexistente', async () => {
    const expired = jwt.sign({ sub: ctx.admin.id, role: 'ADMIN' }, 'test-secret', {
      expiresIn: -10,
    });
    const wrongSecret = jwt.sign({ sub: ctx.admin.id, role: 'ADMIN' }, 'outro-segredo');
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: ctx.admin.id, role: 'ADMIN' })).toString('base64url')}.`;
    const ghost = jwt.sign({ sub: 9999, role: 'ADMIN' }, 'test-secret');
    for (const token of [expired, wrongSecret, none, ghost, 'lixo']) {
      expect((await request(ctx.app).get('/api/auth/me').set(auth(token))).status).toBe(401);
    }
    expect((await request(ctx.app).get('/api/auth/me')).status).toBe(401);
  });

  it('o papel vem do banco, não do token: token forjado com role ADMIN não eleva privilégio', async () => {
    const forged = jwt.sign({ sub: ctx.student.id, role: 'ADMIN' }, 'test-secret', {
      expiresIn: '1h',
    });
    expect((await request(ctx.app).get('/api/users').set(auth(forged))).status).toBe(403);
  });

  it('cadastro público nunca cria ADMIN/PROFESSOR (mass assignment)', async () => {
    const res = await request(ctx.app).post('/api/auth/register').send({
      name: 'Intruso',
      email: 'intruso@t.com',
      password: '123456',
      role: 'ADMIN',
      active: false,
      id: 99,
    });
    expect(res.status).toBe(201);
    expect(res.body.user?.role ?? res.body.role).toBe('ALUNO');
  });

  it('nenhum endpoint devolve passwordHash', async () => {
    const bodies = await Promise.all([
      request(ctx.app).get('/api/auth/me').set(auth(ctx.tokens.admin)),
      request(ctx.app).get('/api/users').set(auth(ctx.tokens.admin)),
      request(ctx.app).get(`/api/users/${ctx.student.id}`).set(auth(ctx.tokens.admin)),
      request(ctx.app).get('/api/users/teachers').set(auth(ctx.tokens.student)),
      request(ctx.app).get('/api/users?page=1').set(auth(ctx.tokens.admin)),
    ]);
    for (const b of bodies) expect(JSON.stringify(b.body)).not.toMatch(/passwordHash/i);
  });
});

describe('auditoria', () => {
  it('registra alteração de perfil, desativação e exclusão; só admin consulta', async () => {
    await request(ctx.app)
      .patch(`/api/users/${ctx.student2.id}`)
      .set(auth(ctx.tokens.admin))
      .send({ role: 'PROFESSOR' });
    await request(ctx.app).delete(`/api/users/${ctx.student2.id}`).set(auth(ctx.tokens.admin));
    const res = await request(ctx.app).get('/api/audit-logs').set(auth(ctx.tokens.admin));
    expect(res.status).toBe(200);
    expect(res.body.data.map((a) => a.action)).toEqual(['user.delete', 'user.role_change']);
    expect(res.body.data[0]).toMatchObject({
      actorId: ctx.admin.id,
      resource: 'User',
      resourceId: ctx.student2.id,
    });
    expect(res.body.data[0]).not.toHaveProperty('ip');
    expect(
      (await request(ctx.app).get('/api/audit-logs').set(auth(ctx.tokens.teacher))).status,
    ).toBe(403);
    expect(
      (await request(ctx.app).get('/api/audit-logs').set(auth(ctx.tokens.student))).status,
    ).toBe(403);
    expect((await request(ctx.app).get('/api/audit-logs')).status).toBe(401);
  });

  it('registros são imutáveis pela API (não há escrita/remoção)', async () => {
    await request(ctx.app)
      .patch(`/api/users/${ctx.student2.id}`)
      .set(auth(ctx.tokens.admin))
      .send({ role: 'PROFESSOR' });
    for (const method of ['post', 'patch', 'put', 'delete']) {
      const res = await request(ctx.app)
        [method]('/api/audit-logs/1')
        .set(auth(ctx.tokens.admin))
        .send({});
      expect(res.status).toBe(404);
    }
    expect(
      (
        await request(ctx.app)
          .post('/api/audit-logs')
          .set(auth(ctx.tokens.admin))
          .send({ action: 'x' })
      ).status,
    ).toBe(404);
  });

  it('alteração administrativa de aula e exclusão de aula entram na auditoria', async () => {
    const lesson = await ctx.repositories.lessonRepository.create({
      teacherId: ctx.teacher.id,
      studentId: ctx.student.id,
      instrumentId: ctx.instrument.id,
      date: '2030-02-15',
      time: '10:00',
    });
    await request(ctx.app)
      .patch(`/api/lessons/${lesson.id}`)
      .set(auth(ctx.tokens.admin))
      .send({ notes: 'ajuste' });
    await request(ctx.app).delete(`/api/lessons/${lesson.id}`).set(auth(ctx.tokens.admin));
    const res = await request(ctx.app)
      .get('/api/audit-logs?resource=Lesson&page=1&limit=10')
      .set(auth(ctx.tokens.admin));
    expect(res.body.data.map((a) => a.action).sort()).toEqual(['lesson.delete', 'lesson.update']);
    expect(res.body.pagination.total).toBe(2);
  });

  it('falha ao gravar a auditoria não derruba a operação', async () => {
    ctx.repositories.auditRepository.create = async () => {
      throw new Error('banco fora');
    };
    const res = await request(ctx.app)
      .patch(`/api/users/${ctx.student2.id}`)
      .set(auth(ctx.tokens.admin))
      .send({ role: 'PROFESSOR' });
    expect(res.status).toBe(200);
  });
});

describe('upload de avatar: conteúdo do arquivo', () => {
  const send = (token, buffer, { type = 'image/png', name = 'a.png' } = {}) =>
    request(ctx.app)
      .post(`/api/users/${ctx.student.id}/avatar`)
      .set(auth(token))
      .attach('avatar', buffer, { filename: name, contentType: type });

  it('aceita PNG real', async () => {
    const res = await send(ctx.tokens.student, PNG);
    expect(res.status).toBe(200);
    expect(res.body.avatarUrl).toMatch(/^\/uploads\/avatar-\d+-\d+\.png$/);
  });

  it('recusa arquivo com tipo declarado de imagem mas conteúdo de outro formato (400) e não deixa lixo em disco', async () => {
    const res = await send(ctx.tokens.student, Buffer.from('<?php system($_GET["c"]); ?>'));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/conteúdo/i);
    expect(fs.readdirSync(ctx.uploadDir)).toHaveLength(0);
  });

  it('recusa PNG declarado como JPEG (assinatura não confere)', async () => {
    expect(
      (await send(ctx.tokens.student, PNG, { type: 'image/jpeg', name: 'a.jpg' })).status,
    ).toBe(400);
  });

  it('recusa tipo não permitido (SVG/HTML) e arquivo maior que 2 MB', async () => {
    expect(
      (
        await send(ctx.tokens.student, Buffer.from('<svg onload=alert(1)/>'), {
          type: 'image/svg+xml',
          name: 'a.svg',
        })
      ).status,
    ).toBe(400);
    const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 + 10)]);
    expect((await send(ctx.tokens.student, big)).status).toBe(400);
  });

  it('sem permissão: aluno não envia avatar de outro usuário e nada é gravado', async () => {
    const res = await request(ctx.app)
      .post(`/api/users/${ctx.student2.id}/avatar`)
      .set(auth(ctx.tokens.student))
      .attach('avatar', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
    expect(fs.readdirSync(ctx.uploadDir)).toHaveLength(0);
  });

  it('substituir o avatar remove o arquivo antigo', async () => {
    await send(ctx.tokens.student, PNG);
    await new Promise((r) => setTimeout(r, 5));
    await send(ctx.tokens.student, PNG);
    await new Promise((r) => setTimeout(r, 50));
    expect(fs.readdirSync(ctx.uploadDir)).toHaveLength(1);
  });

  it('não expõe arquivos internos via /uploads (path traversal)', async () => {
    for (const p of [
      '/uploads/../package.json',
      '/uploads/%2e%2e/package.json',
      '/uploads/..%2f..%2f.env',
    ]) {
      const res = await request(ctx.app).get(p);
      expect(res.status).not.toBe(200);
    }
  });
});

describe('consistência da CSP entre o Express e a Vercel', () => {
  it('a CSP do vercel.json (arquivos estáticos na CDN) é idêntica à do Express', async () => {
    const vercel = JSON.parse(
      fs.readFileSync(
        path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../vercel.json'),
        'utf8',
      ),
    );
    const header = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy');
    const served = (await request(ctx.app).get('/api/health')).headers['content-security-policy'];
    expect(header.value).toBe(served);
  });
});
