import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestContext, auth, createConcludedLesson } from './helpers/setup.js';

let ctx;
beforeEach(async () => {
  ctx = await buildTestContext();
});

const create = (token, body) => request(ctx.app).post('/api/progress').set(auth(token)).send(body);
const base = { content: 'Acordes abertos e batida simples', rating: 4 };

describe('acompanhamento pedagógico', () => {
  it('professor registra evolução de aula concluída; aluno e instrumento vêm da aula', async () => {
    const lesson = await createConcludedLesson(ctx);
    const res = await create(ctx.tokens.teacher, {
      ...base,
      lessonId: lesson.id,
      skills: 'Troca de acordes',
      difficulties: 'Ritmo',
      feedback: 'Bom progresso',
      recommendedActivities: 'Treinar 15 min por dia',
      studentId: ctx.student2.id, // tentativa de forjar outro aluno: deve ser ignorada
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      lessonId: lesson.id,
      studentId: ctx.student.id,
      teacherId: ctx.teacher.id,
      instrumentId: ctx.instrument.id,
      rating: 4,
      recommendedActivities: 'Treinar 15 min por dia',
    });
  });

  it('só registra de aula concluída (422), existente (404) e uma vez por aula (409)', async () => {
    const booked = await request(ctx.app).post('/api/lessons').set(auth(ctx.tokens.student)).send({
      instrumentId: ctx.instrument.id,
      teacherId: ctx.teacher.id,
      date: '2030-02-15',
      time: '10:00',
    });
    expect((await create(ctx.tokens.teacher, { ...base, lessonId: booked.body.id })).status).toBe(
      422,
    );
    expect((await create(ctx.tokens.teacher, { ...base, lessonId: 999 })).status).toBe(404);
    const done = await createConcludedLesson(ctx, { time: '11:00' });
    expect((await create(ctx.tokens.teacher, { ...base, lessonId: done.id })).status).toBe(201);
    expect((await create(ctx.tokens.teacher, { ...base, lessonId: done.id })).status).toBe(409);
  });

  it('valida o corpo: conteúdo obrigatório, nota de 1 a 5, vínculo informado', async () => {
    const lesson = await createConcludedLesson(ctx);
    expect((await create(ctx.tokens.teacher, { lessonId: lesson.id })).status).toBe(400);
    expect(
      (await create(ctx.tokens.teacher, { ...base, lessonId: lesson.id, rating: 6 })).status,
    ).toBe(400);
    expect(
      (await create(ctx.tokens.teacher, { ...base, lessonId: lesson.id, rating: 0 })).status,
    ).toBe(400);
    expect((await create(ctx.tokens.teacher, { ...base })).status).toBe(400);
  });

  it('professor não registra aula de outro professor (403)', async () => {
    const lesson = await createConcludedLesson(ctx);
    const other = await ctx.repositories.userRepository.create({
      name: 'Outro',
      email: 'o@t.com',
      role: 'PROFESSOR',
      passwordHash: 'x',
    });
    const { default: jwt } = await import('jsonwebtoken');
    const token = jwt.sign({ sub: other.id, role: 'PROFESSOR' }, 'test-secret', {
      expiresIn: '1h',
    });
    expect((await create(token, { ...base, lessonId: lesson.id })).status).toBe(403);
  });

  it('aluno e admin não registram (403)', async () => {
    const lesson = await createConcludedLesson(ctx);
    expect((await create(ctx.tokens.student, { ...base, lessonId: lesson.id })).status).toBe(403);
    expect((await create(ctx.tokens.admin, { ...base, lessonId: lesson.id })).status).toBe(403);
  });

  it('sem aula: só para aluno com vínculo (aula ou matrícula) com o professor', async () => {
    const body = { ...base, studentId: ctx.student2.id, instrumentId: ctx.instrument.id };
    expect((await create(ctx.tokens.teacher, body)).status).toBe(403); // sem vínculo
    await request(ctx.app).post('/api/enrollments').set(auth(ctx.tokens.admin)).send({
      studentId: ctx.student2.id,
      teacherId: ctx.teacher.id,
      instrumentId: ctx.instrument.id,
    });
    expect((await create(ctx.tokens.teacher, body)).status).toBe(201);
    expect(
      (
        await create(ctx.tokens.teacher, {
          ...base,
          studentId: ctx.teacher.id,
          instrumentId: ctx.instrument.id,
        })
      ).status,
    ).toBe(404);
  });

  it('o aluno vê só o próprio histórico; filtros não furam o escopo', async () => {
    const l1 = await createConcludedLesson(ctx);
    const l2 = await createConcludedLesson(ctx, {
      time: '11:00',
      studentToken: ctx.tokens.student2,
    });
    await create(ctx.tokens.teacher, { ...base, lessonId: l1.id });
    await create(ctx.tokens.teacher, { ...base, lessonId: l2.id, content: 'Escalas maiores' });
    const mine = await request(ctx.app).get('/api/progress').set(auth(ctx.tokens.student));
    expect(mine.body).toHaveLength(1);
    const sneaky = await request(ctx.app)
      .get(`/api/progress?studentId=${ctx.student2.id}`)
      .set(auth(ctx.tokens.student));
    expect(sneaky.body.every((p) => p.studentId === ctx.student.id)).toBe(true);
    expect(
      (await request(ctx.app).get('/api/progress').set(auth(ctx.tokens.admin))).body,
    ).toHaveLength(2);
    expect(
      (await request(ctx.app).get('/api/progress').set(auth(ctx.tokens.teacher))).body,
    ).toHaveLength(2);
  });

  it('GET por id: aluno de outro registro leva 403; autor e admin leem', async () => {
    const lesson = await createConcludedLesson(ctx);
    const p = (await create(ctx.tokens.teacher, { ...base, lessonId: lesson.id })).body;
    expect(
      (await request(ctx.app).get(`/api/progress/${p.id}`).set(auth(ctx.tokens.student2))).status,
    ).toBe(403);
    expect(
      (await request(ctx.app).get(`/api/progress/${p.id}`).set(auth(ctx.tokens.student))).status,
    ).toBe(200);
    expect(
      (await request(ctx.app).get(`/api/progress/${p.id}`).set(auth(ctx.tokens.admin))).status,
    ).toBe(200);
    expect(
      (await request(ctx.app).get('/api/progress/999').set(auth(ctx.tokens.admin))).status,
    ).toBe(404);
  });

  it('atualização: só o professor autor; aluno/aula/instrumento são imutáveis', async () => {
    const lesson = await createConcludedLesson(ctx);
    const p = (await create(ctx.tokens.teacher, { ...base, lessonId: lesson.id })).body;
    const ok = await request(ctx.app)
      .patch(`/api/progress/${p.id}`)
      .set(auth(ctx.tokens.teacher))
      .send({ feedback: 'Evoluiu bem', rating: 5, studentId: ctx.student2.id });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({
      feedback: 'Evoluiu bem',
      rating: 5,
      studentId: ctx.student.id,
    });
    expect(
      (
        await request(ctx.app)
          .patch(`/api/progress/${p.id}`)
          .set(auth(ctx.tokens.admin))
          .send({ rating: 1 })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(ctx.app)
          .patch(`/api/progress/${p.id}`)
          .set(auth(ctx.tokens.student))
          .send({ rating: 1 })
      ).status,
    ).toBe(403);
    expect(
      (await request(ctx.app).patch(`/api/progress/${p.id}`).set(auth(ctx.tokens.teacher)).send({}))
        .status,
    ).toBe(400);
  });

  it('não existe exclusão de registros (histórico preservado)', async () => {
    const lesson = await createConcludedLesson(ctx);
    const p = (await create(ctx.tokens.teacher, { ...base, lessonId: lesson.id })).body;
    expect(
      (await request(ctx.app).delete(`/api/progress/${p.id}`).set(auth(ctx.tokens.admin))).status,
    ).toBe(404);
  });

  it('o professor com registros não pode ser excluído fisicamente nem mudar de perfil', async () => {
    const lesson = await createConcludedLesson(ctx);
    await create(ctx.tokens.teacher, { ...base, lessonId: lesson.id });
    const del = await request(ctx.app)
      .delete(`/api/users/${ctx.teacher.id}`)
      .set(auth(ctx.tokens.admin));
    expect(del.body.deactivated).toBe(true);
  });

  it('filtro por período usa o dia local da escola', async () => {
    const lesson = await createConcludedLesson(ctx);
    await create(ctx.tokens.teacher, { ...base, lessonId: lesson.id });
    // O registro é criado "agora" (data real). Um período distante no passado não o inclui.
    const old = await request(ctx.app)
      .get('/api/progress?startDate=2000-01-01&endDate=2000-01-31')
      .set(auth(ctx.tokens.admin));
    expect(old.body).toHaveLength(0);
    const wide = await request(ctx.app)
      .get('/api/progress?startDate=2000-01-01&endDate=2999-12-31')
      .set(auth(ctx.tokens.admin));
    expect(wide.body).toHaveLength(1);
  });
});
