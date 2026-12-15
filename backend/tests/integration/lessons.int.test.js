import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { createLessonRepository } from '../../src/repositories/lessonRepository.js';
import { createUserRepository } from '../../src/repositories/userRepository.js';
import { createInstrumentRepository } from '../../src/repositories/instrumentRepository.js';
import { createLessonService } from '../../src/services/lessonService.js';

const url = process.env.DATABASE_URL_TEST;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

// Trava de segurança: estes testes APAGAM o schema. Só rodam em banco cujo nome contém "test".
const dbName = url ? new URL(url).pathname.replace('/', '') : '';
const safe = Boolean(url) && /test/i.test(dbName);

describe.skipIf(!safe)('PostgreSQL real — agendamentos', () => {
  let prisma;
  let service;
  let teacher;
  let teacher2;
  let students;
  let instrument;
  const NOW = new Date('2030-01-10T12:00:00Z');
  const DATE = '2030-02-15';

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    // Banco vazio + todas as migrations do repositório (valida a execução das migrations).
    prisma = new PrismaClient({ datasources: { db: { url } } });
    await prisma.$executeRawUnsafe('DROP SCHEMA public CASCADE');
    await prisma.$executeRawUnsafe('CREATE SCHEMA public');
    execSync('npx prisma migrate deploy', {
      cwd: root,
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    });

    service = createLessonService({
      lessonRepository: createLessonRepository(prisma),
      userRepository: createUserRepository(prisma),
      instrumentRepository: createInstrumentRepository(prisma),
      now: () => NOW,
      timeZone: 'America/Sao_Paulo',
    });
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE "Lesson", "User", "Instrument" RESTART IDENTITY CASCADE',
    );
    const mk = (name, role) =>
      prisma.user.create({ data: { name, email: `${name}@t.com`, passwordHash: 'x', role } });
    teacher = await mk('prof1', 'PROFESSOR');
    teacher2 = await mk('prof2', 'PROFESSOR');
    students = await Promise.all(Array.from({ length: 10 }, (_, i) => mk(`aluno${i}`, 'ALUNO')));
    instrument = await prisma.instrument.create({ data: { name: 'Violão' } });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  const asStudent = (s) => ({ id: s.id, role: 'ALUNO' });
  const book = (s, t, time = '10:00') =>
    service.create(asStudent(s), {
      instrumentId: instrument.id,
      teacherId: t.id,
      date: DATE,
      time,
    });

  it('10 requisições simultâneas ao mesmo professor/horário: exatamente 1 vence, 9 recebem 409', async () => {
    const results = await Promise.allSettled(students.map((s) => book(s, teacher)));
    const ok = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    expect(rejected.every((r) => r.reason.status === 409)).toBe(true);
    expect(await prisma.lesson.count({ where: { status: 'AGENDADA' } })).toBe(1);
  });

  it('mesmo aluno em dois professores no mesmo horário, simultaneamente: 1 vence', async () => {
    const results = await Promise.allSettled([
      book(students[0], teacher),
      book(students[0], teacher2),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected').reason.status).toBe(409);
  });

  it('o banco recusa duplicidade mesmo sem passar pelo service (índice único parcial)', async () => {
    const base = { date: DATE, time: '11:00', teacherId: teacher.id, instrumentId: instrument.id };
    await prisma.lesson.create({ data: { ...base, studentId: students[0].id } });
    await expect(
      prisma.lesson.create({ data: { ...base, studentId: students[1].id } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('aulas canceladas/concluídas não bloqueiam o horário (índice só vale para AGENDADA)', async () => {
    const base = { date: DATE, time: '12:00', teacherId: teacher.id, instrumentId: instrument.id };
    await prisma.lesson.create({
      data: { ...base, studentId: students[0].id, status: 'CANCELADA' },
    });
    await prisma.lesson.create({
      data: { ...base, studentId: students[1].id, status: 'CANCELADA' },
    });
    await prisma.lesson.create({ data: { ...base, studentId: students[2].id, status: 'FALTA' } });
    await expect(
      prisma.lesson.create({ data: { ...base, studentId: students[3].id } }),
    ).resolves.toBeTruthy();
  });

  it('reagendar para horário ocupado devolve 409 pelo repository', async () => {
    const a = await book(students[0], teacher, '09:00');
    await book(students[1], teacher, '10:00');
    const repo = createLessonRepository(prisma);
    await expect(repo.update(a.id, { time: '10:00' })).rejects.toMatchObject({ status: 409 });
  });

  it('ON DELETE RESTRICT: não apaga usuário com aulas (P2003) e o histórico permanece', async () => {
    await book(students[0], teacher);
    await expect(prisma.user.delete({ where: { id: students[0].id } })).rejects.toMatchObject({
      code: 'P2003',
    });
    expect(await prisma.lesson.count()).toBe(1);
  });

  it('enum aceita FALTA e a coluna active existe com padrão true', async () => {
    const lesson = await prisma.lesson.create({
      data: {
        date: DATE,
        time: '13:00',
        teacherId: teacher.id,
        studentId: students[0].id,
        instrumentId: instrument.id,
        status: 'FALTA',
      },
    });
    expect(lesson.status).toBe('FALTA');
    expect((await prisma.user.findUnique({ where: { id: teacher.id } })).active).toBe(true);
  });
});
