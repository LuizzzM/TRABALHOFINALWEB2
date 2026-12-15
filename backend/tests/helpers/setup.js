import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../../src/app.js';
import { createMemoryRepositories } from './memoryRepositories.js';

// Relógio controlável nos testes. 12:00Z = 09:00 em Brasília (America/Sao_Paulo, UTC-3).
export const FIXED_NOW = new Date('2030-01-10T12:00:00Z');
export const FUTURE_DATE = '2030-02-15';

// Cria app + usuários (admin, professor, 2 alunos) + instrumento e já faz login de cada um.
export async function buildTestContext() {
  const repositories = createMemoryRepositories();
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tommusic-'));
  let current = FIXED_NOW;
  const app = createApp({
    repositories,
    now: () => current,
    config: {
      nodeEnv: 'test',
      jwtSecret: 'test-secret',
      jwtExpiresIn: '1h',
      timeZone: 'America/Sao_Paulo',
      uploadDir,
      corsOrigin: '*',
      frontendDir: null,
    },
  });

  const mk = async (name, email, role) =>
    repositories.userRepository.create({
      name,
      email,
      role,
      passwordHash: await bcrypt.hash('123456', 4),
    });
  const admin = await mk('Admin', 'admin@t.com', 'ADMIN');
  const teacher = await mk('Prof', 'prof@t.com', 'PROFESSOR');
  const student = await mk('Aluno', 'aluno@t.com', 'ALUNO');
  const student2 = await mk('Aluno2', 'aluno2@t.com', 'ALUNO');
  const instrument = await repositories.instrumentRepository.create({ name: 'Violão' });

  const login = async (email) =>
    (await request(app).post('/api/auth/login').send({ email, password: '123456' })).body.token;

  return {
    app,
    repositories,
    uploadDir,
    setNow: (date) => {
      current = date;
    },
    admin,
    teacher,
    student,
    student2,
    instrument,
    tokens: {
      admin: await login('admin@t.com'),
      teacher: await login('prof@t.com'),
      student: await login('aluno@t.com'),
      student2: await login('aluno2@t.com'),
    },
  };
}

export const auth = (token) => ({ Authorization: `Bearer ${token}` });

// Depois do horário da aula das 10:00 de FUTURE_DATE (20:00 em Brasília).
export const AFTER_LESSON = new Date('2030-02-15T23:00:00Z');

// Agenda como aluno, avança o relógio e conclui como professor. Devolve a aula concluída.
export async function createConcludedLesson(
  ctx,
  { time = '10:00', studentToken = ctx.tokens.student } = {},
) {
  ctx.setNow(FIXED_NOW); // agenda sempre "antes" da aula, mesmo em chamadas repetidas
  const booked = await request(ctx.app).post('/api/lessons').set(auth(studentToken)).send({
    instrumentId: ctx.instrument.id,
    teacherId: ctx.teacher.id,
    date: FUTURE_DATE,
    time,
  });
  ctx.setNow(AFTER_LESSON);
  const done = await request(ctx.app)
    .patch(`/api/lessons/${booked.body.id}`)
    .set(auth(ctx.tokens.teacher))
    .send({ status: 'CONCLUIDA' });
  return done.body;
}
