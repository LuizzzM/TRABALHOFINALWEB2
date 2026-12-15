import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { buildTestContext, auth, FUTURE_DATE } from './helpers/setup.js';

let ctx;
beforeEach(async () => {
  ctx = await buildTestContext();
});
const create = (token, body) => request(ctx.app).post('/api/materials').set(auth(token)).send(body);
const link = {
  title: 'Cifra de Asa Branca',
  type: 'PARTITURA',
  url: 'https://exemplo.com/asa-branca',
};

describe('materiais didáticos', () => {
  it('professor cadastra link por instrumento; só https é aceito', async () => {
    const res = await create(ctx.tokens.teacher, { ...link, instrumentId: ctx.instrument.id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      authorId: ctx.teacher.id,
      instrumentId: ctx.instrument.id,
      type: 'PARTITURA',
    });
    for (const url of [
      'http://inseguro.com',
      'javascript:alert(1)',
      'ftp://x.com/a',
      'nao-e-url',
    ]) {
      expect(
        (await create(ctx.tokens.teacher, { ...link, url, instrumentId: ctx.instrument.id }))
          .status,
      ).toBe(400);
    }
  });

  it('exige instrumento ou aula; valida tipo e título', async () => {
    expect((await create(ctx.tokens.teacher, link)).status).toBe(400);
    expect(
      (
        await create(ctx.tokens.teacher, {
          ...link,
          instrumentId: ctx.instrument.id,
          type: 'ARQUIVO',
        })
      ).status,
    ).toBe(400);
    expect(
      (await create(ctx.tokens.teacher, { ...link, instrumentId: ctx.instrument.id, title: 'ab' }))
        .status,
    ).toBe(400);
    expect((await create(ctx.tokens.teacher, { ...link, instrumentId: 999 })).status).toBe(404);
  });

  it('aluno não cadastra (403); admin cadastra', async () => {
    expect(
      (await create(ctx.tokens.student, { ...link, instrumentId: ctx.instrument.id })).status,
    ).toBe(403);
    expect(
      (await create(ctx.tokens.admin, { ...link, instrumentId: ctx.instrument.id })).status,
    ).toBe(201);
  });

  it('professor só liga material a aula sua; o instrumento vem da aula', async () => {
    const mine = await ctx.repositories.lessonRepository.create({
      teacherId: ctx.teacher.id,
      studentId: ctx.student.id,
      instrumentId: ctx.instrument.id,
      date: FUTURE_DATE,
      time: '09:00',
    });
    const other = await ctx.repositories.userRepository.create({
      name: 'Outro',
      email: 'o@t.com',
      role: 'PROFESSOR',
      passwordHash: 'x',
    });
    const foreign = await ctx.repositories.lessonRepository.create({
      teacherId: other.id,
      studentId: ctx.student.id,
      instrumentId: ctx.instrument.id,
      date: FUTURE_DATE,
      time: '10:00',
    });
    const ok = await create(ctx.tokens.teacher, { ...link, lessonId: mine.id });
    expect(ok.status).toBe(201);
    expect(ok.body.instrumentId).toBe(ctx.instrument.id);
    expect((await create(ctx.tokens.teacher, { ...link, lessonId: foreign.id })).status).toBe(403);
    expect((await create(ctx.tokens.teacher, { ...link, lessonId: 999 })).status).toBe(404);
  });

  it('aluno vê apenas materiais dos seus instrumentos/aulas', async () => {
    const piano = await ctx.repositories.instrumentRepository.create({ name: 'Piano' });
    await create(ctx.tokens.teacher, { ...link, instrumentId: ctx.instrument.id });
    await create(ctx.tokens.teacher, {
      ...link,
      title: 'Escalas de piano',
      instrumentId: piano.id,
    });
    // sem vínculo nenhum: não vê nada
    expect(
      (await request(ctx.app).get('/api/materials').set(auth(ctx.tokens.student))).body,
    ).toHaveLength(0);
    // com matrícula em Violão: vê só o de violão
    await request(ctx.app).post('/api/enrollments').set(auth(ctx.tokens.admin)).send({
      studentId: ctx.student.id,
      teacherId: ctx.teacher.id,
      instrumentId: ctx.instrument.id,
    });
    const mine = await request(ctx.app).get('/api/materials').set(auth(ctx.tokens.student));
    expect(mine.body.map((m) => m.title)).toEqual(['Cifra de Asa Branca']);
    // filtro por instrumento não amplia o acesso
    const sneaky = await request(ctx.app)
      .get(`/api/materials?instrumentId=${piano.id}`)
      .set(auth(ctx.tokens.student));
    expect(sneaky.body).toHaveLength(0);
  });

  it('professor lista só os seus; admin lista todos; paginação e busca funcionam', async () => {
    const other = await ctx.repositories.userRepository.create({
      name: 'Outro',
      email: 'o@t.com',
      role: 'PROFESSOR',
      passwordHash: 'x',
    });
    await create(ctx.tokens.teacher, { ...link, instrumentId: ctx.instrument.id });
    await ctx.repositories.materialRepository.create({
      ...link,
      title: 'Material do outro',
      authorId: other.id,
      instrumentId: ctx.instrument.id,
    });
    expect(
      (await request(ctx.app).get('/api/materials').set(auth(ctx.tokens.teacher))).body,
    ).toHaveLength(1);
    const all = await request(ctx.app)
      .get('/api/materials?page=1&limit=1')
      .set(auth(ctx.tokens.admin));
    expect(all.body.pagination).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });
    expect(
      (await request(ctx.app).get('/api/materials?search=outro').set(auth(ctx.tokens.admin))).body,
    ).toHaveLength(1);
  });

  it('exclusão: autor ou admin; outro professor e aluno não', async () => {
    const m = (await create(ctx.tokens.teacher, { ...link, instrumentId: ctx.instrument.id })).body;
    const other = await ctx.repositories.userRepository.create({
      name: 'Outro',
      email: 'o@t.com',
      role: 'PROFESSOR',
      passwordHash: 'x',
    });
    const otherToken = jwt.sign({ sub: other.id, role: 'PROFESSOR' }, 'test-secret', {
      expiresIn: '1h',
    });
    expect(
      (await request(ctx.app).delete(`/api/materials/${m.id}`).set(auth(otherToken))).status,
    ).toBe(403);
    expect(
      (await request(ctx.app).delete(`/api/materials/${m.id}`).set(auth(ctx.tokens.student)))
        .status,
    ).toBe(403);
    expect(
      (await request(ctx.app).delete(`/api/materials/${m.id}`).set(auth(ctx.tokens.teacher)))
        .status,
    ).toBe(204);
    expect(
      (await request(ctx.app).delete(`/api/materials/${m.id}`).set(auth(ctx.tokens.admin))).status,
    ).toBe(404);
  });
});
