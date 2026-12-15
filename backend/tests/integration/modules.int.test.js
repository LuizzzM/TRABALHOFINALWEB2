import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { execSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { createUserRepository } from '../../src/repositories/userRepository.js';
import { createInstrumentRepository } from '../../src/repositories/instrumentRepository.js';
import { createLessonRepository } from '../../src/repositories/lessonRepository.js';
import { createAvailabilityRepository } from '../../src/repositories/availabilityRepository.js';
import { createEnrollmentRepository } from '../../src/repositories/enrollmentRepository.js';
import { createProgressRepository } from '../../src/repositories/progressRepository.js';
import { createAuditRepository } from '../../src/repositories/auditRepository.js';
import { createMaterialRepository } from '../../src/repositories/materialRepository.js';
import { createDashboardRepository } from '../../src/repositories/dashboardRepository.js';

const url = process.env.DATABASE_URL_TEST;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dbName = url ? new URL(url).pathname.replace('/', '') : '';
// Trava de segurança: estes testes APAGAM o schema; só rodam em banco cujo nome contém "test".
const safe = Boolean(url) && /test/i.test(dbName);
const auth = (t) => ({ Authorization: `Bearer ${t}` });

describe.skipIf(!safe)('PostgreSQL real — API completa com repositórios Prisma', () => {
  let prisma;
  let app;
  let current;
  let t;
  let ids;
  const FIXED = new Date('2030-01-10T12:00:00Z'); // 09:00 em Brasília
  const DATE = '2030-02-15'; // sexta-feira

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    await prisma.$executeRawUnsafe('DROP SCHEMA public CASCADE');
    await prisma.$executeRawUnsafe('CREATE SCHEMA public');
    execSync('npx prisma migrate deploy', {
      cwd: root,
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    });
    app = createApp({
      repositories: {
        userRepository: createUserRepository(prisma),
        instrumentRepository: createInstrumentRepository(prisma),
        lessonRepository: createLessonRepository(prisma),
        availabilityRepository: createAvailabilityRepository(prisma),
        enrollmentRepository: createEnrollmentRepository(prisma),
        progressRepository: createProgressRepository(prisma),
        auditRepository: createAuditRepository(prisma),
        materialRepository: createMaterialRepository(prisma),
        dashboardRepository: createDashboardRepository(prisma),
      },
      config: {
        nodeEnv: 'test',
        jwtSecret: 'segredo-de-teste',
        jwtExpiresIn: '1h',
        timeZone: 'America/Sao_Paulo',
        uploadDir: fs.mkdtempSync(path.join(os.tmpdir(), 'tm-int-')),
        corsOrigin: '*',
        frontendDir: null,
      },
      now: () => current,
      healthCheck: () => prisma.$queryRaw`SELECT 1`,
    });
  });

  beforeEach(async () => {
    current = FIXED;
    await prisma.$executeRawUnsafe(
      'TRUNCATE "AuditLog","Material","StudentProgress","Enrollment","TeacherAvailability","Lesson","User","Instrument" RESTART IDENTITY CASCADE',
    );
    const hash = await bcrypt.hash('123456', 4);
    const mk = (name, role) =>
      prisma.user.create({
        data: { name, email: `${name.toLowerCase()}@t.com`, passwordHash: hash, role },
      });
    const [admin, prof, s1, s2] = await Promise.all([
      mk('Admin', 'ADMIN'),
      mk('Prof', 'PROFESSOR'),
      mk('Ana', 'ALUNO'),
      mk('Bruno', 'ALUNO'),
    ]);
    const inst = await prisma.instrument.create({ data: { name: 'Violão' } });
    ids = { admin: admin.id, prof: prof.id, s1: s1.id, s2: s2.id, inst: inst.id };
    const login = async (email) =>
      (await request(app).post('/api/auth/login').send({ email, password: '123456' })).body.token;
    t = {
      admin: await login('admin@t.com'),
      prof: await login('prof@t.com'),
      s1: await login('ana@t.com'),
      s2: await login('bruno@t.com'),
    };
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  const book = (token, time = '10:00') =>
    request(app)
      .post('/api/lessons')
      .set(auth(token))
      .send({ instrumentId: ids.inst, teacherId: ids.prof, date: DATE, time });
  const enroll = (studentId = ids.s1) =>
    request(app)
      .post('/api/enrollments')
      .set(auth(t.admin))
      .send({ studentId, teacherId: ids.prof, instrumentId: ids.inst });

  it('readiness responde 200 com o banco real', async () => {
    expect((await request(app).get('/api/health/ready')).body).toEqual({ status: 'ready' });
  });

  it('matrículas simultâneas iguais: 1 criada, as demais 409 (índice único parcial)', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => enroll()));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(5);
    expect(await prisma.enrollment.count()).toBe(1);
  });

  it('o banco recusa matrícula aberta duplicada mesmo fora da API; encerrada libera nova', async () => {
    const data = { studentId: ids.s1, teacherId: ids.prof, instrumentId: ids.inst };
    const first = await prisma.enrollment.create({ data });
    await expect(prisma.enrollment.create({ data })).rejects.toMatchObject({ code: 'P2002' });
    await prisma.enrollment.update({ where: { id: first.id }, data: { status: 'ENCERRADA' } });
    await expect(prisma.enrollment.create({ data })).resolves.toBeTruthy();
  });

  it('agendamentos simultâneos de alunos diferentes no mesmo horário via API: 1×201 e 1×409', async () => {
    const [a, b] = await Promise.all([book(t.s1), book(t.s2)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it('constraints CHECK: nota fora de 1–5, weekday inválido, janela invertida e sem escopo', async () => {
    const lesson = await prisma.lesson.create({
      data: {
        date: DATE,
        time: '09:00',
        teacherId: ids.prof,
        studentId: ids.s1,
        instrumentId: ids.inst,
        status: 'CONCLUIDA',
      },
    });
    const base = { studentId: ids.s1, teacherId: ids.prof, instrumentId: ids.inst, content: 'x' };
    await expect(
      prisma.studentProgress.create({ data: { ...base, lessonId: lesson.id, rating: 7 } }),
    ).rejects.toThrow();
    await expect(
      prisma.teacherAvailability.create({
        data: { teacherId: ids.prof, weekday: 9, startTime: '09:00', endTime: '10:00' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.teacherAvailability.create({
        data: { teacherId: ids.prof, weekday: 1, startTime: '12:00', endTime: '09:00' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.teacherAvailability.create({
        data: { teacherId: ids.prof, startTime: '09:00', endTime: '10:00' },
      }),
    ).rejects.toThrow();
  });

  it('um registro de evolução por aula (UNIQUE) e FK RESTRICT preserva o histórico', async () => {
    const lesson = await prisma.lesson.create({
      data: {
        date: DATE,
        time: '09:00',
        teacherId: ids.prof,
        studentId: ids.s1,
        instrumentId: ids.inst,
        status: 'CONCLUIDA',
      },
    });
    const base = {
      studentId: ids.s1,
      teacherId: ids.prof,
      instrumentId: ids.inst,
      content: 'x',
      lessonId: lesson.id,
    };
    await prisma.studentProgress.create({ data: base });
    await expect(prisma.studentProgress.create({ data: base })).rejects.toMatchObject({
      code: 'P2002',
    });
    await expect(prisma.lesson.delete({ where: { id: lesson.id } })).rejects.toMatchObject({
      code: 'P2003',
    });
    await expect(prisma.instrument.delete({ where: { id: ids.inst } })).rejects.toMatchObject({
      code: 'P2003',
    });
  });

  it('fluxo completo: disponibilidade → matrícula → aula → conclusão → evolução → dashboards', async () => {
    // professor define a disponibilidade (sexta, 09–12)
    const win = await request(app)
      .post('/api/availability')
      .set(auth(t.prof))
      .send({ weekday: 5, startTime: '09:00', endTime: '12:00' });
    expect(win.status).toBe(201);
    expect(
      (
        await request(app)
          .get(`/api/lessons/availability?teacherId=${ids.prof}&date=${DATE}`)
          .set(auth(t.s1))
      ).body
        .filter((s) => s.available)
        .map((s) => s.time),
    ).toEqual(['09:00', '10:00', '11:00']);
    expect((await book(t.s1, '15:00')).status).toBe(422);

    // matrícula e agendamento
    expect((await enroll()).status).toBe(201);
    const lesson = await book(t.s1, '10:00');
    expect(lesson.status).toBe(201);
    expect((await book(t.s2, '11:00')).status).toBe(201); // s2 ainda sem matrícula: legado permitido

    // conclusão só depois do horário
    expect(
      (
        await request(app)
          .patch(`/api/lessons/${lesson.body.id}`)
          .set(auth(t.prof))
          .send({ status: 'CONCLUIDA' })
      ).status,
    ).toBe(422);
    current = new Date('2030-02-15T16:00:00Z'); // 13:00 em Brasília
    expect(
      (
        await request(app)
          .patch(`/api/lessons/${lesson.body.id}`)
          .set(auth(t.prof))
          .send({ status: 'CONCLUIDA' })
      ).body.status,
    ).toBe('CONCLUIDA');

    // evolução pedagógica
    const prog = await request(app).post('/api/progress').set(auth(t.prof)).send({
      lessonId: lesson.body.id,
      content: 'Acordes C, G e Am',
      rating: 5,
      recommendedActivities: 'Treinar troca de acordes',
    });
    expect(prog.status).toBe(201);
    expect(prog.body.studentId).toBe(ids.s1);

    // dashboards com SQL real
    const admin = (await request(app).get('/api/dashboard/summary').set(auth(t.admin))).body;
    expect(admin.totals).toEqual({
      activeStudents: 2,
      teachers: 1,
      instruments: 1,
      activeEnrollments: 1,
    });
    expect(admin.lessons).toEqual({
      agendadas: 1,
      concluidas: 1,
      canceladas: 0,
      faltas: 0,
      total: 2,
    });
    expect(admin.indicators).toEqual({ presenceRate: 100, cancellationRate: 0 });
    expect(admin.lessonsByMonth).toEqual([{ month: '2030-02', lessons: 1 }]);
    expect(admin.studentsByInstrument).toEqual([
      { instrumentId: ids.inst, name: 'Violão', students: 1 },
    ]);
    expect(admin.topTeachers).toEqual([{ teacherId: ids.prof, name: 'Prof', lessons: 2 }]);
    const none = (
      await request(app)
        .get('/api/dashboard/summary?startDate=2040-01-01&endDate=2040-12-31')
        .set(auth(t.admin))
    ).body;
    expect(none.indicators).toEqual({ presenceRate: null, cancellationRate: null });

    const teacher = (await request(app).get('/api/dashboard/summary').set(auth(t.prof))).body;
    expect(teacher.students.map((s) => s.name).sort()).toEqual(['Ana', 'Bruno']);
    expect(teacher.indicators.averageRating).toBe(5);
    expect(teacher.availability).toHaveLength(1);
    expect(teacher.progressRecords).toBe(1);

    const student = (await request(app).get('/api/dashboard/summary').set(auth(t.s1))).body;
    expect(student.teachers).toEqual([{ id: ids.prof, name: 'Prof' }]);
    expect(student.recommendedActivities[0].text).toBe('Treinar troca de acordes');
    expect(student.enrollments).toHaveLength(1);

    // histórico acadêmico consolidado
    const hist = (await request(app).get(`/api/students/${ids.s1}/history`).set(auth(t.s1))).body;
    expect(hist.lessons).toHaveLength(1);
    expect(hist.progress).toHaveLength(1);
    expect((await request(app).get(`/api/students/${ids.s1}/history`).set(auth(t.s2))).status).toBe(
      403,
    );
  });

  it('paginação, busca (ILIKE) e ordenação com Prisma', async () => {
    for (let i = 1; i <= 7; i += 1)
      await prisma.user.create({
        data: { name: `Zé ${i}`, email: `ze${i}@t.com`, passwordHash: 'x', role: 'ALUNO' },
      });
    const page = await request(app)
      .get('/api/users?role=ALUNO&page=2&limit=4&sortBy=name&sortOrder=asc')
      .set(auth(t.admin));
    expect(page.body.pagination).toEqual({ page: 2, limit: 4, total: 9, totalPages: 3 });
    expect(page.body.data).toHaveLength(4);
    const found = await request(app).get('/api/users?search=ZÉ%203').set(auth(t.admin));
    expect(found.body.map((u) => u.name)).toEqual(['Zé 3']);
    const lessons = await request(app)
      .get('/api/lessons?page=1&limit=5&sortBy=date&sortOrder=desc')
      .set(auth(t.admin));
    expect(lessons.body.pagination.total).toBe(0);
  });

  it('exclusão de usuário com histórico: desativa, registra auditoria e bloqueia o login', async () => {
    await book(t.s1);
    const res = await request(app).delete(`/api/users/${ids.s1}`).set(auth(t.admin));
    expect(res.body.deactivated).toBe(true);
    expect((await prisma.user.findUnique({ where: { id: ids.s1 } })).active).toBe(false);
    expect(await prisma.lesson.count()).toBe(1);
    expect(
      (await request(app).post('/api/auth/login').send({ email: 'ana@t.com', password: '123456' }))
        .status,
    ).toBe(401);
    const logs = await prisma.auditLog.findMany();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      action: 'user.deactivate',
      resource: 'User',
      actorId: ids.admin,
    });
    const api = await request(app).get('/api/audit-logs?page=1&limit=5').set(auth(t.admin));
    expect(api.body.pagination.total).toBe(1);
  });

  it('materiais: escopo do aluno pelo banco e exclusão', async () => {
    await enroll();
    const m = await request(app).post('/api/materials').set(auth(t.prof)).send({
      title: 'Cifra de Asa Branca',
      type: 'PARTITURA',
      url: 'https://exemplo.com/a',
      instrumentId: ids.inst,
    });
    expect(m.status).toBe(201);
    expect((await request(app).get('/api/materials').set(auth(t.s1))).body).toHaveLength(1);
    expect((await request(app).get('/api/materials').set(auth(t.s2))).body).toHaveLength(0);
    expect(
      (await request(app).delete(`/api/materials/${m.body.id}`).set(auth(t.prof))).status,
    ).toBe(204);
  });
});
