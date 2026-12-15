import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestContext, auth, FUTURE_DATE } from './helpers/setup.js';
import { localDateTime } from '../src/utils/clock.js';

let ctx;
beforeEach(async () => {
  ctx = await buildTestContext();
});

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
const patch = (id, token, body) =>
  request(ctx.app).patch(`/api/lessons/${id}`).set(auth(token)).send(body);
// 13:00 BRT (UTC-3) do dia da aula, ou seja, depois do horário das 10:00
const AFTER_LESSON = new Date('2030-02-15T16:00:00Z');

describe('fuso horário da escola (America/Sao_Paulo)', () => {
  it('converte UTC para a data/hora local, inclusive na virada do dia', () => {
    expect(localDateTime(new Date('2030-01-10T12:00:00Z'))).toEqual({
      date: '2030-01-10',
      time: '09:00',
    });
    // 01:30 UTC já é "ontem à noite" no Brasil — toISOString() erraria a data
    expect(localDateTime(new Date('2030-01-11T01:30:00Z'))).toEqual({
      date: '2030-01-10',
      time: '22:30',
    });
    expect(localDateTime(new Date('2030-01-10T02:59:00Z'))).toEqual({
      date: '2030-01-09',
      time: '23:59',
    });
    expect(localDateTime(new Date('2030-01-10T03:00:00Z'))).toEqual({
      date: '2030-01-10',
      time: '00:00',
    });
  });

  it('perto da meia-noite UTC, 18:00 local do mesmo dia ainda é futuro', async () => {
    ctx.setNow(new Date('2030-01-11T01:30:00Z')); // 22:30 de 10/01 em Brasília; em UTC já seria dia 11
    expect((await book(ctx.tokens.student, { date: '2030-01-11', time: '08:00' })).status).toBe(
      201,
    );
    expect((await book(ctx.tokens.student2, { date: '2030-01-10', time: '18:00' })).status).toBe(
      422,
    ); // já passou
  });

  it('a disponibilidade usa o horário local para marcar horários passados', async () => {
    ctx.setNow(new Date('2030-01-10T15:30:00Z')); // 12:30 em Brasília
    const res = await request(ctx.app)
      .get(`/api/lessons/availability?teacherId=${ctx.teacher.id}&date=2030-01-10`)
      .set(auth(ctx.tokens.student));
    expect(res.body.find((s) => s.time === '12:00').available).toBe(false);
    expect(res.body.find((s) => s.time === '13:00').available).toBe(true);
  });
});

describe('máquina de estados das aulas', () => {
  it('não conclui nem marca falta antes do horário da aula (422)', async () => {
    const { body } = await book(ctx.tokens.student);
    expect((await patch(body.id, ctx.tokens.teacher, { status: 'CONCLUIDA' })).status).toBe(422);
    expect((await patch(body.id, ctx.tokens.teacher, { status: 'FALTA' })).status).toBe(422);
    expect((await patch(body.id, ctx.tokens.admin, { status: 'CONCLUIDA' })).status).toBe(422); // ADMIN também
  });

  it('professor marca FALTA depois do horário; estado final não muda mais', async () => {
    const { body } = await book(ctx.tokens.student);
    ctx.setNow(AFTER_LESSON);
    const falta = await patch(body.id, ctx.tokens.teacher, { status: 'FALTA' });
    expect(falta.status).toBe(200);
    expect(falta.body.status).toBe('FALTA');
    for (const status of ['AGENDADA', 'CONCLUIDA', 'CANCELADA']) {
      expect((await patch(body.id, ctx.tokens.admin, { status })).status).toBe(409);
    }
  });

  it('aula cancelada não é reativada, nem por ADMIN (409)', async () => {
    const { body } = await book(ctx.tokens.student);
    expect((await patch(body.id, ctx.tokens.student, { status: 'CANCELADA' })).status).toBe(200);
    expect((await patch(body.id, ctx.tokens.admin, { status: 'AGENDADA' })).status).toBe(409);
    expect((await patch(body.id, ctx.tokens.admin, { time: '11:00' })).status).toBe(409);
  });

  it('reativar não é possível nem criando conflito: horário liberado pode ser reocupado', async () => {
    const first = await book(ctx.tokens.student);
    await patch(first.body.id, ctx.tokens.student, { status: 'CANCELADA' });
    expect((await book(ctx.tokens.student2)).status).toBe(201);
    expect((await patch(first.body.id, ctx.tokens.admin, { status: 'AGENDADA' })).status).toBe(409);
  });

  it('aluno não conclui nem marca falta (403)', async () => {
    const { body } = await book(ctx.tokens.student);
    ctx.setNow(AFTER_LESSON);
    expect((await patch(body.id, ctx.tokens.student, { status: 'CONCLUIDA' })).status).toBe(403);
    expect((await patch(body.id, ctx.tokens.student, { status: 'FALTA' })).status).toBe(403);
  });

  it('professor não gerencia aula de outro professor (403)', async () => {
    const other = await ctx.repositories.userRepository.create({
      name: 'Outro',
      email: 'outro@t.com',
      role: 'PROFESSOR',
      passwordHash: 'x',
    });
    const lesson = await ctx.repositories.lessonRepository.create({
      date: FUTURE_DATE,
      time: '09:00',
      teacherId: other.id,
      studentId: ctx.student.id,
      instrumentId: ctx.instrument.id,
    });
    ctx.setNow(AFTER_LESSON);
    expect((await patch(lesson.id, ctx.tokens.teacher, { status: 'CONCLUIDA' })).status).toBe(403);
  });

  it('aluno ocupado em outro professor também gera 409', async () => {
    const other = await ctx.repositories.userRepository.create({
      name: 'Outro',
      email: 'outro@t.com',
      role: 'PROFESSOR',
      passwordHash: 'x',
    });
    expect((await book(ctx.tokens.student)).status).toBe(201);
    expect((await book(ctx.tokens.student, { teacherId: other.id })).status).toBe(409);
  });

  it('não agenda com professor ou aluno desativado (422)', async () => {
    await ctx.repositories.userRepository.update(ctx.teacher.id, { active: false });
    expect((await book(ctx.tokens.student)).status).toBe(422);
  });
});

describe('perfis e exclusão de usuários', () => {
  const remove = (id, token) => request(ctx.app).delete(`/api/users/${id}`).set(auth(token));
  const edit = (id, token, body) =>
    request(ctx.app).patch(`/api/users/${id}`).set(auth(token)).send(body);

  it('usuário com aulas é desativado (histórico preservado) e não consegue mais entrar', async () => {
    await book(ctx.tokens.student);
    const res = await remove(ctx.student.id, ctx.tokens.admin);
    expect(res.status).toBe(200);
    expect(res.body.deactivated).toBe(true);
    expect(
      (await request(ctx.app).get('/api/lessons').set(auth(ctx.tokens.admin))).body,
    ).toHaveLength(1);
    const login = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'aluno@t.com', password: '123456' });
    expect(login.status).toBe(401);
    expect((await request(ctx.app).get('/api/auth/me').set(auth(ctx.tokens.student))).status).toBe(
      401,
    );
  });

  it('usuário desativado some das listas de professores', async () => {
    await book(ctx.tokens.student);
    await remove(ctx.teacher.id, ctx.tokens.admin);
    const res = await request(ctx.app).get('/api/users/teachers').set(auth(ctx.tokens.student2));
    expect(res.body).toEqual([]);
  });

  it('proteção do último administrador (nível de service)', async () => {
    const { createUserService } = await import('../src/services/userService.js');
    const service = createUserService({
      userRepository: ctx.repositories.userRepository,
      uploadDir: ctx.uploadDir,
    });
    // Ator hipotético diferente do alvo (ex.: sessão antiga): o único admin ativo não pode sair.
    const ghost = { id: 9999, role: 'ADMIN' };
    await expect(service.remove(ghost, ctx.admin.id)).rejects.toMatchObject({ status: 409 });
    await expect(service.update(ghost, ctx.admin.id, { role: 'ALUNO' })).rejects.toMatchObject({
      status: 409,
    });
    // Com um segundo admin ativo, a remoção do primeiro é permitida.
    await ctx.repositories.userRepository.create({
      name: 'Admin2',
      email: 'a2@t.com',
      role: 'ADMIN',
      passwordHash: 'x',
    });
    await expect(service.remove(ghost, ctx.admin.id)).resolves.toBe('deleted');
  });

  it('ADMIN não rebaixa a si mesmo e não rebaixa o último administrador', async () => {
    expect((await edit(ctx.admin.id, ctx.tokens.admin, { role: 'ALUNO' })).status).toBe(403);
    const other = await ctx.repositories.userRepository.create({
      name: 'Admin2',
      email: 'a2@t.com',
      role: 'ADMIN',
      passwordHash: 'x',
    });
    // com dois admins, rebaixar o segundo é permitido; depois só resta um
    expect((await edit(other.id, ctx.tokens.admin, { role: 'ALUNO' })).status).toBe(200);
  });

  it('não troca o perfil de quem já tem aulas (409), mas troca quem não tem', async () => {
    await book(ctx.tokens.student);
    expect((await edit(ctx.teacher.id, ctx.tokens.admin, { role: 'ALUNO' })).status).toBe(409);
    expect((await edit(ctx.student2.id, ctx.tokens.admin, { role: 'PROFESSOR' })).status).toBe(200);
  });

  it('nenhuma resposta expõe passwordHash', async () => {
    const list = await request(ctx.app).get('/api/users').set(auth(ctx.tokens.admin));
    expect(JSON.stringify(list.body)).not.toContain('passwordHash');
  });
});
