import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestContext, auth, FUTURE_DATE } from './helpers/setup.js';

let ctx;
beforeEach(async () => {
  ctx = await buildTestContext();
});

const enroll = (token, extra = {}) =>
  request(ctx.app)
    .post('/api/enrollments')
    .set(auth(token))
    .send({
      studentId: ctx.student.id,
      teacherId: ctx.teacher.id,
      instrumentId: ctx.instrument.id,
      ...extra,
    });
const patch = (id, token, body) =>
  request(ctx.app).patch(`/api/enrollments/${id}`).set(auth(token)).send(body);
const book = (token, extra = {}) =>
  request(ctx.app)
    .post('/api/lessons')
    .set(auth(token))
    .send({
      instrumentId: ctx.instrument.id,
      teacherId: ctx.teacher.id,
      date: FUTURE_DATE,
      time: '10:00',
      ...extra,
    });

describe('matrículas', () => {
  it('admin matricula aluno com professor e instrumento (status ATIVA)', async () => {
    const res = await enroll(ctx.tokens.admin, { notes: 'Turma da manhã' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'ATIVA', notes: 'Turma da manhã' });
    expect(res.body.student.name).toBe('Aluno');
  });

  it('matrícula duplicada ativa é recusada (409)', async () => {
    await enroll(ctx.tokens.admin);
    expect((await enroll(ctx.tokens.admin)).status).toBe(409);
  });

  it('depois de encerrada, pode matricular novamente (histórico mantido)', async () => {
    const first = await enroll(ctx.tokens.admin);
    await patch(first.body.id, ctx.tokens.admin, { status: 'ENCERRADA' });
    expect((await enroll(ctx.tokens.admin)).status).toBe(201);
    const all = await request(ctx.app).get('/api/enrollments').set(auth(ctx.tokens.admin));
    expect(all.body).toHaveLength(2);
  });

  it('recusa vínculos com perfis incompatíveis (422) e instrumento inexistente (404)', async () => {
    expect((await enroll(ctx.tokens.admin, { studentId: ctx.teacher.id })).status).toBe(422);
    expect((await enroll(ctx.tokens.admin, { teacherId: ctx.student.id })).status).toBe(422);
    expect((await enroll(ctx.tokens.admin, { instrumentId: 999 })).status).toBe(404);
  });

  it('somente admin cria e altera (403 para aluno e professor)', async () => {
    expect((await enroll(ctx.tokens.student)).status).toBe(403);
    expect((await enroll(ctx.tokens.teacher)).status).toBe(403);
    const e = await enroll(ctx.tokens.admin);
    expect((await patch(e.body.id, ctx.tokens.teacher, { status: 'SUSPENSA' })).status).toBe(403);
  });

  it('transições: ATIVA ↔ SUSPENSA → ENCERRADA; encerrada é final', async () => {
    const e = (await enroll(ctx.tokens.admin)).body;
    expect((await patch(e.id, ctx.tokens.admin, { status: 'SUSPENSA' })).body.status).toBe(
      'SUSPENSA',
    );
    expect((await patch(e.id, ctx.tokens.admin, { status: 'ATIVA' })).body.status).toBe('ATIVA');
    const closed = await patch(e.id, ctx.tokens.admin, { status: 'ENCERRADA' });
    expect(closed.body.status).toBe('ENCERRADA');
    expect(closed.body.endedAt).toBeTruthy();
    expect((await patch(e.id, ctx.tokens.admin, { status: 'ATIVA' })).status).toBe(409);
  });

  it('consulta por perfil: aluno e professor veem só as próprias; filtros não furam o escopo', async () => {
    await enroll(ctx.tokens.admin);
    await enroll(ctx.tokens.admin, { studentId: ctx.student2.id });
    const mine = await request(ctx.app).get('/api/enrollments').set(auth(ctx.tokens.student));
    expect(mine.body).toHaveLength(1);
    // tentar ver a do outro aluno via filtro: o escopo prevalece e só voltam as do próprio aluno
    const sneaky = await request(ctx.app)
      .get(`/api/enrollments?studentId=${ctx.student2.id}`)
      .set(auth(ctx.tokens.student));
    expect(sneaky.body.every((e) => e.studentId === ctx.student.id)).toBe(true);
    expect(sneaky.body.some((e) => e.studentId === ctx.student2.id)).toBe(false);
    expect(
      (await request(ctx.app).get('/api/enrollments').set(auth(ctx.tokens.teacher))).body,
    ).toHaveLength(2);
    expect(
      (await request(ctx.app).get('/api/enrollments').set(auth(ctx.tokens.admin))).body,
    ).toHaveLength(2);
  });

  it('GET /enrollments/:id nega acesso a quem não participa (403)', async () => {
    const e = (await enroll(ctx.tokens.admin)).body;
    expect(
      (await request(ctx.app).get(`/api/enrollments/${e.id}`).set(auth(ctx.tokens.student2)))
        .status,
    ).toBe(403);
    expect(
      (await request(ctx.app).get(`/api/enrollments/${e.id}`).set(auth(ctx.tokens.student))).status,
    ).toBe(200);
  });

  it('filtros por professor, instrumento e status (admin)', async () => {
    const e = (await enroll(ctx.tokens.admin)).body;
    await patch(e.id, ctx.tokens.admin, { status: 'SUSPENSA' });
    const f = await request(ctx.app)
      .get(
        `/api/enrollments?teacherId=${ctx.teacher.id}&instrumentId=${ctx.instrument.id}&status=SUSPENSA`,
      )
      .set(auth(ctx.tokens.admin));
    expect(f.body).toHaveLength(1);
    expect(
      (await request(ctx.app).get('/api/enrollments?status=ATIVA').set(auth(ctx.tokens.admin)))
        .body,
    ).toHaveLength(0);
  });

  it('influência nos agendamentos: aluno sem matrícula (legado) agenda normalmente', async () => {
    expect((await book(ctx.tokens.student)).status).toBe(201);
  });

  it('aluno com matrícula ativa agenda; suspensa ou com outro professor/instrumento não', async () => {
    const e = (await enroll(ctx.tokens.admin)).body;
    expect((await book(ctx.tokens.student)).status).toBe(201);
    await patch(e.id, ctx.tokens.admin, { status: 'SUSPENSA' });
    expect((await book(ctx.tokens.student, { time: '11:00' })).status).toBe(422);
    await patch(e.id, ctx.tokens.admin, { status: 'ATIVA' });
    const other = await ctx.repositories.instrumentRepository.create({ name: 'Piano' });
    expect((await book(ctx.tokens.student, { time: '11:00', instrumentId: other.id })).status).toBe(
      422,
    );
  });

  it('não altera o perfil nem exclui fisicamente quem tem matrícula (histórico)', async () => {
    await enroll(ctx.tokens.admin);
    const role = await request(ctx.app)
      .patch(`/api/users/${ctx.student.id}`)
      .set(auth(ctx.tokens.admin))
      .send({ role: 'PROFESSOR' });
    expect(role.status).toBe(409);
    const del = await request(ctx.app)
      .delete(`/api/users/${ctx.student.id}`)
      .set(auth(ctx.tokens.admin));
    expect(del.body.deactivated).toBe(true);
  });

  it('histórico acadêmico do aluno: ele mesmo, admin e professor vinculado; terceiros não', async () => {
    await enroll(ctx.tokens.admin);
    const url = `/api/students/${ctx.student.id}/history`;
    const own = await request(ctx.app).get(url).set(auth(ctx.tokens.student));
    expect(own.status).toBe(200);
    expect(own.body.enrollments).toHaveLength(1);
    expect((await request(ctx.app).get(url).set(auth(ctx.tokens.admin))).status).toBe(200);
    expect((await request(ctx.app).get(url).set(auth(ctx.tokens.teacher))).status).toBe(200);
    expect((await request(ctx.app).get(url).set(auth(ctx.tokens.student2))).status).toBe(403);
  });
});
