import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestContext, auth, FUTURE_DATE } from './helpers/setup.js';

let ctx;
beforeEach(async () => {
  ctx = await buildTestContext();
  for (let i = 1; i <= 12; i += 1) {
    await ctx.repositories.userRepository.create({
      name: `Aluno Extra ${String(i).padStart(2, '0')}`,
      email: `extra${i}@t.com`,
      role: 'ALUNO',
      passwordHash: 'x',
    });
  }
});
const get = (url, token = ctx.tokens.admin) => request(ctx.app).get(url).set(auth(token));

describe('paginação, filtros e ordenação', () => {
  it('sem page/limit mantém o contrato original (array simples)', async () => {
    const res = await get('/api/users');
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(16); // 4 do contexto + 12
  });

  it('com page/limit devolve { data, pagination }', async () => {
    const res = await get('/api/users?page=2&limit=5&sortBy=name&sortOrder=asc');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(5);
    expect(res.body.pagination).toEqual({ page: 2, limit: 5, total: 16, totalPages: 4 });
    expect(res.body.data[0]).not.toHaveProperty('passwordHash');
  });

  it('limite padrão 10 quando só page é enviada; limite máximo 100 (400 acima)', async () => {
    expect((await get('/api/users?page=1')).body.data).toHaveLength(10);
    expect((await get('/api/users?limit=101')).status).toBe(400);
    expect((await get('/api/users?limit=0')).status).toBe(400);
    expect((await get('/api/users?page=0')).status).toBe(400);
  });

  it('página inexistente devolve lista vazia, mantendo o total', async () => {
    const res = await get('/api/users?page=99&limit=10');
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination.total).toBe(16);
  });

  it('busca e filtro por perfil se combinam com a paginação', async () => {
    const res = await get('/api/users?role=ALUNO&search=extra%2003&page=1&limit=10');
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].name).toBe('Aluno Extra 03');
    expect((await get('/api/users?role=PROFESSOR&page=1')).body.pagination.total).toBe(1);
  });

  it('ordenação decrescente e campo de ordenação inválido (400)', async () => {
    const res = await get('/api/users?sortBy=name&sortOrder=desc&limit=3');
    const names = res.body.data.map((u) => u.name);
    expect(names).toEqual([...names].sort().reverse());
    expect((await get('/api/users?sortBy=passwordHash')).status).toBe(400);
    expect((await get('/api/users?sortOrder=sideways')).status).toBe(400);
  });

  it('professor só pagina alunos ativos; o filtro de perfil não amplia o acesso', async () => {
    await ctx.repositories.userRepository.update(ctx.student2.id, { active: false });
    const res = await get('/api/users?role=ADMIN&page=1&limit=100', ctx.tokens.teacher);
    expect(res.body.data.every((u) => u.role === 'ALUNO' && u.active !== false)).toBe(true);
    expect(res.body.data.find((u) => u.email === 'admin@t.com')).toBeUndefined();
  });

  it('aluno não lista usuários (403)', async () => {
    expect((await get('/api/users?page=1', ctx.tokens.student)).status).toBe(403);
  });

  it('instrumentos: paginação pública, busca e contrato original', async () => {
    for (const name of ['Piano', 'Bateria', 'Flauta'])
      await ctx.repositories.instrumentRepository.create({ name });
    expect(Array.isArray((await request(ctx.app).get('/api/instruments')).body)).toBe(true);
    const res = await request(ctx.app).get('/api/instruments?page=1&limit=2&sortBy=name');
    expect(res.body.data.map((i) => i.name)).toEqual(['Bateria', 'Flauta']);
    expect(res.body.pagination.total).toBe(4);
    expect(
      (await request(ctx.app).get('/api/instruments?search=pia')).body.map((i) => i.name),
    ).toEqual(['Piano']);
  });

  it('aulas: filtros por período e status com paginação; escopo do aluno é inviolável', async () => {
    const mk = (studentId, date) =>
      ctx.repositories.lessonRepository.create({
        teacherId: ctx.teacher.id,
        studentId,
        instrumentId: ctx.instrument.id,
        date,
        time: '09:00',
      });
    await mk(ctx.student.id, '2030-02-01');
    await mk(ctx.student.id, '2030-02-10');
    await mk(ctx.student2.id, '2030-02-11');
    await mk(ctx.student.id, FUTURE_DATE);
    const range = await get('/api/lessons?startDate=2030-02-05&endDate=2030-02-28&page=1&limit=10');
    expect(range.body.pagination.total).toBe(3);
    const mine = await get('/api/lessons?page=1&limit=10', ctx.tokens.student);
    expect(mine.body.pagination.total).toBe(3); // só as dele
    const sneaky = await get(
      `/api/lessons?studentId=${ctx.student2.id}&page=1&limit=10`,
      ctx.tokens.student,
    );
    expect(sneaky.body.data.every((l) => l.studentId === ctx.student.id)).toBe(true);
    const sneakyTeacher = await get(`/api/lessons?teacherId=999&page=1`, ctx.tokens.teacher);
    expect(sneakyTeacher.body.data.every((l) => l.teacherId === ctx.teacher.id)).toBe(true);
    const sorted = await get('/api/lessons?sortBy=date&sortOrder=desc&page=1&limit=2');
    expect(sorted.body.data).toHaveLength(2);
    expect((await get('/api/lessons?status=INVALIDO&page=1')).status).toBe(400);
  });
});
