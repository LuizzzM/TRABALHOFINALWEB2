import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestContext, auth, FUTURE_DATE } from './helpers/setup.js';

let ctx;
beforeEach(async () => {
  ctx = await buildTestContext();
});

// 2030-02-15 é uma sexta-feira (weekday 5)
const FRIDAY = 5;
const create = (token, body) =>
  request(ctx.app).post('/api/availability').set(auth(token)).send(body);
const slots = async () =>
  (
    await request(ctx.app)
      .get(`/api/lessons/availability?teacherId=${ctx.teacher.id}&date=${FUTURE_DATE}`)
      .set(auth(ctx.tokens.student))
  ).body;
const book = (time, token = ctx.tokens.student) =>
  request(ctx.app).post('/api/lessons').set(auth(token)).send({
    instrumentId: ctx.instrument.id,
    teacherId: ctx.teacher.id,
    date: FUTURE_DATE,
    time,
  });

describe('disponibilidade dos professores', () => {
  it('sem janelas cadastradas vale a grade padrão (compatibilidade)', async () => {
    expect((await slots()).filter((s) => s.available)).toHaveLength(11);
  });

  it('janela semanal restringe os horários agendáveis', async () => {
    const res = await create(ctx.tokens.teacher, {
      weekday: FRIDAY,
      startTime: '09:00',
      endTime: '12:00',
    });
    expect(res.status).toBe(201);
    expect(res.body.teacherId).toBe(ctx.teacher.id);
    const open = (await slots()).filter((s) => s.available).map((s) => s.time);
    expect(open).toEqual(['09:00', '10:00', '11:00']); // 12:00 não cabe: a aula termina às 13:00
  });

  it('não agenda fora da janela (422) e agenda dentro dela (201)', async () => {
    await create(ctx.tokens.teacher, { weekday: FRIDAY, startTime: '09:00', endTime: '12:00' });
    expect((await book('14:00')).status).toBe(422);
    expect((await book('10:00')).status).toBe(201);
  });

  it('janela em outro dia da semana não libera o dia consultado', async () => {
    await create(ctx.tokens.teacher, { weekday: 1, startTime: '08:00', endTime: '18:00' });
    expect((await slots()).filter((s) => s.available)).toHaveLength(0);
  });

  it('exceção por data libera um dia específico', async () => {
    await create(ctx.tokens.teacher, { date: FUTURE_DATE, startTime: '15:00', endTime: '17:00' });
    expect((await slots()).filter((s) => s.available).map((s) => s.time)).toEqual([
      '15:00',
      '16:00',
    ]);
  });

  it('bloqueio (horário indisponível) tira o horário mesmo dentro da janela', async () => {
    await create(ctx.tokens.teacher, { weekday: FRIDAY, startTime: '08:00', endTime: '12:00' });
    await create(ctx.tokens.teacher, {
      weekday: FRIDAY,
      startTime: '10:00',
      endTime: '11:00',
      available: false,
    });
    expect((await slots()).filter((s) => s.available).map((s) => s.time)).toEqual([
      '08:00',
      '09:00',
      '11:00',
    ]);
  });

  it('janelas sobrepostas do mesmo tipo e dia são recusadas (409)', async () => {
    await create(ctx.tokens.teacher, { weekday: FRIDAY, startTime: '09:00', endTime: '12:00' });
    expect(
      (await create(ctx.tokens.teacher, { weekday: FRIDAY, startTime: '11:00', endTime: '14:00' }))
        .status,
    ).toBe(409);
    expect(
      (await create(ctx.tokens.teacher, { weekday: FRIDAY, startTime: '12:00', endTime: '14:00' }))
        .status,
    ).toBe(201);
  });

  it('desativar todas as janelas deixa o professor sem horários', async () => {
    const w = await create(ctx.tokens.teacher, {
      weekday: FRIDAY,
      startTime: '09:00',
      endTime: '12:00',
    });
    await request(ctx.app)
      .patch(`/api/availability/${w.body.id}`)
      .set(auth(ctx.tokens.teacher))
      .send({ active: false });
    expect((await slots()).filter((s) => s.available)).toHaveLength(0);
  });

  it('mudar a disponibilidade depois NÃO invalida aulas já agendadas', async () => {
    const w = await create(ctx.tokens.teacher, {
      weekday: FRIDAY,
      startTime: '09:00',
      endTime: '12:00',
    });
    const lesson = await book('10:00');
    await request(ctx.app).delete(`/api/availability/${w.body.id}`).set(auth(ctx.tokens.teacher));
    await create(ctx.tokens.teacher, { weekday: 2, startTime: '08:00', endTime: '09:00' });
    const after = await request(ctx.app)
      .get(`/api/lessons/${lesson.body.id}`)
      .set(auth(ctx.tokens.student));
    expect(after.body.status).toBe('AGENDADA');
  });

  it('reagendar também respeita a disponibilidade (422)', async () => {
    await create(ctx.tokens.teacher, { weekday: FRIDAY, startTime: '09:00', endTime: '12:00' });
    const lesson = await book('10:00');
    const res = await request(ctx.app)
      .patch(`/api/lessons/${lesson.body.id}`)
      .set(auth(ctx.tokens.student))
      .send({ time: '16:00' });
    expect(res.status).toBe(403); // aluno não reagenda; professor sim:
    const res2 = await request(ctx.app)
      .patch(`/api/lessons/${lesson.body.id}`)
      .set(auth(ctx.tokens.teacher))
      .send({ time: '16:00' });
    expect(res2.status).toBe(422);
  });

  it('não cadastra disponibilidade em data passada (422)', async () => {
    const res = await create(ctx.tokens.teacher, {
      date: '2030-01-09',
      startTime: '09:00',
      endTime: '10:00',
    });
    expect(res.status).toBe(422);
  });

  it('valida o corpo: horário invertido, weekday e date juntos, formato', async () => {
    expect(
      (await create(ctx.tokens.teacher, { weekday: 1, startTime: '12:00', endTime: '09:00' }))
        .status,
    ).toBe(400);
    expect(
      (
        await create(ctx.tokens.teacher, {
          weekday: 1,
          date: FUTURE_DATE,
          startTime: '09:00',
          endTime: '10:00',
        })
      ).status,
    ).toBe(400);
    expect(
      (await create(ctx.tokens.teacher, { weekday: 9, startTime: '09:00', endTime: '10:00' }))
        .status,
    ).toBe(400);
    expect(
      (await create(ctx.tokens.teacher, { weekday: 1, startTime: '9h', endTime: '10:00' })).status,
    ).toBe(400);
  });

  it('permissões: aluno não gerencia; professor não mexe na janela de outro; admin gerencia qualquer', async () => {
    expect(
      (await create(ctx.tokens.student, { weekday: 1, startTime: '09:00', endTime: '10:00' }))
        .status,
    ).toBe(403);
    const other = await ctx.repositories.userRepository.create({
      name: 'Outro',
      email: 'o@t.com',
      role: 'PROFESSOR',
      passwordHash: 'x',
    });
    const mine = await create(ctx.tokens.teacher, {
      weekday: 1,
      startTime: '09:00',
      endTime: '10:00',
    });
    // professor tentando criar para outro
    expect(
      (
        await create(ctx.tokens.teacher, {
          teacherId: other.id,
          weekday: 2,
          startTime: '09:00',
          endTime: '10:00',
        })
      ).status,
    ).toBe(403);
    // admin cria para o outro e edita a do primeiro
    const forOther = await create(ctx.tokens.admin, {
      teacherId: other.id,
      weekday: 2,
      startTime: '09:00',
      endTime: '10:00',
    });
    expect(forOther.status).toBe(201);
    expect(
      (
        await request(ctx.app)
          .patch(`/api/availability/${mine.body.id}`)
          .set(auth(ctx.tokens.admin))
          .send({ endTime: '11:00' })
      ).status,
    ).toBe(200);
    // professor não edita a janela do outro
    expect(
      (
        await request(ctx.app)
          .patch(`/api/availability/${forOther.body.id}`)
          .set(auth(ctx.tokens.teacher))
          .send({ active: false })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(ctx.app)
          .delete(`/api/availability/${forOther.body.id}`)
          .set(auth(ctx.tokens.teacher))
      ).status,
    ).toBe(403);
  });

  it('listagem: professor vê só as suas; admin precisa informar teacherId', async () => {
    await create(ctx.tokens.teacher, { weekday: 1, startTime: '09:00', endTime: '10:00' });
    expect(
      (await request(ctx.app).get('/api/availability').set(auth(ctx.tokens.teacher))).body,
    ).toHaveLength(1);
    expect(
      (await request(ctx.app).get('/api/availability').set(auth(ctx.tokens.admin))).status,
    ).toBe(422);
    expect(
      (
        await request(ctx.app)
          .get(`/api/availability?teacherId=${ctx.teacher.id}`)
          .set(auth(ctx.tokens.admin))
      ).body,
    ).toHaveLength(1);
    expect(
      (await request(ctx.app).get('/api/availability').set(auth(ctx.tokens.student))).status,
    ).toBe(403);
  });
});
