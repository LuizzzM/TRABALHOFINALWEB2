import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import {
  buildTestContext,
  auth,
  createConcludedLesson,
  FIXED_NOW,
  AFTER_LESSON,
} from './helpers/setup.js';

let ctx;
beforeEach(async () => {
  ctx = await buildTestContext();
});
const summary = (token, qs = '') =>
  request(ctx.app).get(`/api/dashboard/summary${qs}`).set(auth(token));

// Cria aulas em vários estados diretamente no repositório (datas controladas).
async function seedLessons() {
  const mk = (data) =>
    ctx.repositories.lessonRepository.create({
      teacherId: ctx.teacher.id,
      studentId: ctx.student.id,
      instrumentId: ctx.instrument.id,
      ...data,
    });
  await mk({ date: '2030-01-05', time: '09:00', status: 'CONCLUIDA' });
  await mk({ date: '2030-01-06', time: '09:00', status: 'CONCLUIDA' });
  await mk({ date: '2030-02-03', time: '09:00', status: 'CONCLUIDA' });
  await mk({ date: '2030-01-07', time: '09:00', status: 'FALTA' });
  await mk({ date: '2030-01-08', time: '09:00', status: 'CANCELADA' });
  await mk({ date: '2030-03-01', time: '09:00', status: 'AGENDADA' });
}

describe('dashboard', () => {
  it('exige autenticação', async () => {
    expect((await request(ctx.app).get('/api/dashboard/summary')).status).toBe(401);
  });

  it('banco sem aulas: contagens zeradas e taxas null (sem divisão por zero)', async () => {
    const res = await summary(ctx.tokens.admin);
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('ADMIN');
    expect(res.body.totals).toEqual({
      activeStudents: 2,
      teachers: 1,
      instruments: 1,
      activeEnrollments: 0,
    });
    expect(res.body.lessons).toEqual({
      agendadas: 0,
      concluidas: 0,
      canceladas: 0,
      faltas: 0,
      total: 0,
    });
    expect(res.body.indicators).toEqual({ presenceRate: null, cancellationRate: null });
    expect(res.body.lessonsByMonth).toEqual([]);
    expect(res.body.studentsByInstrument).toEqual([]);
  });

  it('indicadores corretos conforme as fórmulas', async () => {
    await seedLessons();
    const { body } = await summary(ctx.tokens.admin);
    expect(body.lessons).toEqual({
      agendadas: 1,
      concluidas: 3,
      canceladas: 1,
      faltas: 1,
      total: 6,
    });
    expect(body.indicators.presenceRate).toBe(75); // 3 / (3 + 1)
    expect(body.indicators.cancellationRate).toBe(16.7); // 1 / 6
    expect(body.lessonsByMonth).toEqual([
      { month: '2030-01', lessons: 2 },
      { month: '2030-02', lessons: 1 },
    ]);
    expect(body.topTeachers).toEqual([{ teacherId: ctx.teacher.id, name: 'Prof', lessons: 6 }]);
    expect(body.formulas.presenceRate).toMatch(/concluídas/);
  });

  it('filtro por período muda os números (e valida o intervalo)', async () => {
    await seedLessons();
    const jan = await summary(ctx.tokens.admin, '?startDate=2030-01-01&endDate=2030-01-31');
    expect(jan.body.lessons).toMatchObject({
      concluidas: 2,
      faltas: 1,
      canceladas: 1,
      agendadas: 0,
      total: 4,
    });
    expect(jan.body.indicators.presenceRate).toBe(66.7);
    expect(jan.body.lessonsByMonth).toEqual([{ month: '2030-01', lessons: 2 }]);
    expect(
      (await summary(ctx.tokens.admin, '?startDate=2030-02-01&endDate=2030-01-01')).status,
    ).toBe(400);
    expect((await summary(ctx.tokens.admin, '?startDate=2030-13-40')).status).toBe(400);
  });

  it('período sem aulas: taxas null', async () => {
    await seedLessons();
    const { body } = await summary(ctx.tokens.admin, '?startDate=2040-01-01&endDate=2040-12-31');
    expect(body.lessons.total).toBe(0);
    expect(body.indicators).toEqual({ presenceRate: null, cancellationRate: null });
  });

  it('alunos por instrumento contam matrículas ATIVAS (alunos distintos)', async () => {
    const enroll = (studentId) =>
      request(ctx.app)
        .post('/api/enrollments')
        .set(auth(ctx.tokens.admin))
        .send({ studentId, teacherId: ctx.teacher.id, instrumentId: ctx.instrument.id });
    await enroll(ctx.student.id);
    const e2 = await enroll(ctx.student2.id);
    await request(ctx.app)
      .patch(`/api/enrollments/${e2.body.id}`)
      .set(auth(ctx.tokens.admin))
      .send({ status: 'SUSPENSA' });
    const { body } = await summary(ctx.tokens.admin);
    expect(body.totals.activeEnrollments).toBe(1);
    expect(body.studentsByInstrument).toEqual([
      { instrumentId: ctx.instrument.id, name: 'Violão', students: 1 },
    ]);
  });

  it('alunos desativados não entram em "alunos ativos"', async () => {
    await ctx.repositories.userRepository.update(ctx.student2.id, { active: false });
    expect((await summary(ctx.tokens.admin)).body.totals.activeStudents).toBe(1);
  });

  it('painel do professor: só as próprias aulas, próximas aulas, alunos e avaliação', async () => {
    await seedLessons();
    const other = await ctx.repositories.userRepository.create({
      name: 'Outro',
      email: 'o@t.com',
      role: 'PROFESSOR',
      passwordHash: 'x',
    });
    await ctx.repositories.lessonRepository.create({
      teacherId: other.id,
      studentId: ctx.student2.id,
      instrumentId: ctx.instrument.id,
      date: '2030-01-09',
      time: '09:00',
      status: 'CONCLUIDA',
    });
    const { body } = await summary(ctx.tokens.teacher);
    expect(body.role).toBe('PROFESSOR');
    expect(body.lessons.total).toBe(6); // a aula do outro professor não entra
    expect(body.upcomingLessons).toHaveLength(1);
    expect(body.upcomingLessons[0].date).toBe('2030-03-01');
    expect(body.students).toEqual([{ id: ctx.student.id, name: 'Aluno' }]);
    expect(body.indicators.averageRating).toBeNull(); // nenhum registro ainda
    expect(body.progressRecords).toBe(0);
  });

  it('painel do professor inclui disponibilidade e média das avaliações', async () => {
    const lesson = await createConcludedLesson(ctx);
    await request(ctx.app)
      .post('/api/progress')
      .set(auth(ctx.tokens.teacher))
      .send({ lessonId: lesson.id, content: 'Escalas', rating: 4 });
    const l2 = await createConcludedLesson(ctx, { time: '11:00' });
    await request(ctx.app)
      .post('/api/progress')
      .set(auth(ctx.tokens.teacher))
      .send({ lessonId: l2.id, content: 'Ritmo', rating: 5 });
    await request(ctx.app)
      .post('/api/availability')
      .set(auth(ctx.tokens.teacher))
      .send({ weekday: 1, startTime: '09:00', endTime: '12:00' });
    const { body } = await summary(ctx.tokens.teacher);
    expect(body.indicators.averageRating).toBe(4.5);
    expect(body.progressRecords).toBe(2);
    expect(body.availability).toHaveLength(1);
  });

  it('painel do aluno: aulas, professores, instrumentos, matrículas, evolução e atividades', async () => {
    const lesson = await createConcludedLesson(ctx);
    await request(ctx.app).post('/api/enrollments').set(auth(ctx.tokens.admin)).send({
      studentId: ctx.student.id,
      teacherId: ctx.teacher.id,
      instrumentId: ctx.instrument.id,
    });
    await request(ctx.app).post('/api/progress').set(auth(ctx.tokens.teacher)).send({
      lessonId: lesson.id,
      content: 'Acordes',
      feedback: 'Ótimo',
      recommendedActivities: 'Praticar escalas',
    });
    const { body } = await summary(ctx.tokens.student);
    expect(body.role).toBe('ALUNO');
    expect(body.lessons.concluidas).toBe(1);
    expect(body.teachers).toEqual([{ id: ctx.teacher.id, name: 'Prof' }]);
    expect(body.instruments).toEqual([{ id: ctx.instrument.id, name: 'Violão' }]);
    expect(body.enrollments).toHaveLength(1);
    expect(body.progress[0].feedback).toBe('Ótimo');
    expect(body.recommendedActivities[0].text).toBe('Praticar escalas');
    expect(body.indicators.presenceRate).toBe(100);
  });

  it('cada aluno vê só os próprios dados', async () => {
    await createConcludedLesson(ctx); // do student
    const { body } = await summary(ctx.tokens.student2);
    expect(body.lessons.total).toBe(0);
    expect(body.indicators.presenceRate).toBeNull();
  });

  it('próximas aulas usam o horário local (fuso da escola)', async () => {
    await ctx.repositories.lessonRepository.create({
      teacherId: ctx.teacher.id,
      studentId: ctx.student.id,
      instrumentId: ctx.instrument.id,
      date: '2030-01-10',
      time: '10:00',
    });
    ctx.setNow(FIXED_NOW); // 09:00 em Brasília: 10:00 ainda é futuro
    expect((await summary(ctx.tokens.student)).body.upcomingLessons).toHaveLength(1);
    ctx.setNow(new Date('2030-01-10T13:30:00Z')); // 10:30 em Brasília: já passou
    expect((await summary(ctx.tokens.student)).body.upcomingLessons).toHaveLength(0);
    expect(AFTER_LESSON).toBeInstanceOf(Date);
  });
});
