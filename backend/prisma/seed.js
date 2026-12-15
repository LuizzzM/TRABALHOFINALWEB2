// Seed do Tom Music — idempotente (pode rodar várias vezes sem duplicar nada).
//
//  Desenvolvimento/homologação (padrão): instrumentos + contas + DADOS DE DEMONSTRAÇÃO
//  (identificados com "[DEMO]"): aulas em vários estados, matrículas, disponibilidade,
//  registros de evolução e materiais.
//  Produção: recusa rodar, a menos que SEED_ALLOW_PRODUCTION=true e SEED_PASSWORD estejam
//  definidos; nesse caso cria só instrumentos e contas (dados de demonstração só com SEED_DEMO_DATA=true).
//
// Variáveis: SEED_PASSWORD, SEED_ADMIN_EMAIL, SEED_TEACHER_EMAIL, SEED_STUDENT_EMAIL,
//            SEED_RESET_PASSWORDS=true (redefine a senha de contas já existentes).
// Se SEED_PASSWORD não for informada (fora de produção), uma senha aleatória é gerada e
// mostrada UMA vez no final. Nenhuma senha fica escrita no código.
import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { localDateTime } from '../src/utils/clock.js';

const prisma = new PrismaClient();
const isProd = process.env.NODE_ENV === 'production';
const DEMO = '[DEMO]';

if (isProd && process.env.SEED_ALLOW_PRODUCTION !== 'true') {
  console.error(
    'Seed bloqueado em produção. Defina SEED_ALLOW_PRODUCTION=true e SEED_PASSWORD para continuar.',
  );
  process.exit(1);
}
if (isProd && !process.env.SEED_PASSWORD) {
  console.error('Em produção é obrigatório informar SEED_PASSWORD.');
  process.exit(1);
}

const generated = !process.env.SEED_PASSWORD;
const password = process.env.SEED_PASSWORD || crypto.randomBytes(9).toString('base64url');
if (password.length < 8) {
  console.error('SEED_PASSWORD deve ter ao menos 8 caracteres.');
  process.exit(1);
}
const passwordHash = await bcrypt.hash(password, 10);
const withDemo = !isProd || process.env.SEED_DEMO_DATA === 'true';

const accounts = [
  {
    name: 'Administrador',
    email: process.env.SEED_ADMIN_EMAIL || 'admin@tommusic.com',
    role: 'ADMIN',
  },
  {
    name: 'Professor Tom',
    email: process.env.SEED_TEACHER_EMAIL || 'professor@tommusic.com',
    role: 'PROFESSOR',
  },
  { name: 'João Silva', email: process.env.SEED_STUDENT_EMAIL || 'joao@email.com', role: 'ALUNO' },
];
const demoAccounts = [
  { name: 'Maria Souza (demo)', email: 'maria@demo.tommusic.local', role: 'ALUNO' },
  { name: 'Pedro Lima (demo)', email: 'pedro@demo.tommusic.local', role: 'ALUNO' },
  { name: 'Profa. Clara (demo)', email: 'clara@demo.tommusic.local', role: 'PROFESSOR' },
];
const instruments = [
  { name: 'Violão', description: 'Violão clássico e popular' },
  { name: 'Teclado', description: 'Teclado e piano' },
  { name: 'Bateria', description: 'Bateria e percussão' },
];

async function upsertUser(u) {
  return prisma.user.upsert({
    where: { email: u.email },
    update: process.env.SEED_RESET_PASSWORDS === 'true' ? { passwordHash } : {},
    create: { ...u, passwordHash },
  });
}

for (const i of instruments)
  await prisma.instrument.upsert({ where: { name: i.name }, update: {}, create: i });
const created = await Promise.all(accounts.map(upsertUser));
const [, tom, joao] = created;

if (withDemo) {
  const [maria, pedro, clara] = await Promise.all(demoAccounts.map(upsertUser));
  const inst = Object.fromEntries((await prisma.instrument.findMany()).map((i) => [i.name, i.id]));

  // Datas relativas ao dia de hoje no fuso da escola (para sempre haver passado e futuro).
  const today = localDateTime(new Date(), process.env.SCHOOL_TIMEZONE || 'America/Sao_Paulo').date;
  const shift = (days) =>
    new Date(Date.parse(`${today}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

  const alreadySeeded = await prisma.lesson.count({ where: { notes: { startsWith: DEMO } } });
  if (alreadySeeded === 0) {
    const L = (teacherId, studentId, instrumentId, days, time, status, note) => ({
      teacherId,
      studentId,
      instrumentId,
      date: shift(days),
      time,
      status,
      notes: `${DEMO} ${note}`,
    });
    await prisma.lesson.createMany({
      data: [
        L(tom.id, joao.id, inst['Violão'], -14, '09:00', 'CONCLUIDA', 'Primeiros acordes'),
        L(tom.id, joao.id, inst['Violão'], -7, '09:00', 'CONCLUIDA', 'Troca de acordes'),
        L(tom.id, joao.id, inst['Violão'], -3, '10:00', 'FALTA', 'Aluno ausente'),
        L(tom.id, joao.id, inst['Violão'], -2, '14:00', 'CANCELADA', 'Cancelada pelo aluno'),
        L(tom.id, joao.id, inst['Violão'], 3, '09:00', 'AGENDADA', 'Ritmo e batida'),
        L(clara.id, maria.id, inst['Teclado'], -10, '15:00', 'CONCLUIDA', 'Escala de Dó maior'),
        L(clara.id, maria.id, inst['Teclado'], 4, '15:00', 'AGENDADA', 'Leitura de partitura'),
        L(tom.id, pedro.id, inst['Bateria'], 5, '11:00', 'AGENDADA', 'Rudimentos'),
      ],
    });

    const done = await prisma.lesson.findMany({
      where: { notes: { startsWith: DEMO }, status: 'CONCLUIDA' },
      orderBy: [{ date: 'asc' }],
    });
    const progress = [
      {
        content: 'Posição das mãos e acordes C, G e Am',
        skills: 'Postura e afinação',
        difficulties: 'Troca entre acordes',
        feedback: 'Bom começo; manter a prática diária.',
        rating: 4,
        recommendedActivities: 'Treinar a troca C–G por 10 minutos ao dia',
      },
      {
        content: 'Troca de acordes com metrônomo',
        skills: 'Ritmo constante',
        difficulties: 'Acorde F',
        feedback: 'Evoluiu bem no ritmo.',
        rating: 5,
        recommendedActivities: 'Estudar a pestana do acorde F',
      },
      {
        content: 'Escala de Dó maior com as duas mãos',
        skills: 'Coordenação motora',
        feedback: 'Ótima leitura; ajustar dedilhado.',
        rating: 4,
        recommendedActivities: 'Repetir a escala em 3 andamentos',
      },
    ];
    for (const [idx, lesson] of done.entries()) {
      await prisma.studentProgress.create({
        data: {
          ...progress[idx],
          lessonId: lesson.id,
          studentId: lesson.studentId,
          teacherId: lesson.teacherId,
          instrumentId: lesson.instrumentId,
        },
      });
    }
  }

  const enrollments = [
    {
      studentId: joao.id,
      teacherId: tom.id,
      instrumentId: inst['Violão'],
      status: 'ATIVA',
      notes: `${DEMO} Turma da manhã`,
    },
    {
      studentId: maria.id,
      teacherId: clara.id,
      instrumentId: inst['Teclado'],
      status: 'ATIVA',
      notes: `${DEMO} Aulas semanais`,
    },
    {
      studentId: pedro.id,
      teacherId: tom.id,
      instrumentId: inst['Bateria'],
      status: 'SUSPENSA',
      notes: `${DEMO} Suspensa a pedido`,
    },
  ];
  for (const e of enrollments) {
    const exists = await prisma.enrollment.findFirst({
      where: {
        studentId: e.studentId,
        teacherId: e.teacherId,
        instrumentId: e.instrumentId,
        status: { not: 'ENCERRADA' },
      },
    });
    if (!exists) await prisma.enrollment.create({ data: e });
  }

  // Disponibilidade: segunda a sexta 09–12 e 14–18; quarta 10–11 bloqueada. Só se ainda não houver.
  for (const t of [tom, clara]) {
    if ((await prisma.teacherAvailability.count({ where: { teacherId: t.id } })) === 0) {
      const rows = [];
      for (const weekday of [1, 2, 3, 4, 5]) {
        rows.push({ teacherId: t.id, weekday, startTime: '09:00', endTime: '12:00' });
        rows.push({ teacherId: t.id, weekday, startTime: '14:00', endTime: '18:00' });
      }
      rows.push({
        teacherId: t.id,
        weekday: 3,
        startTime: '10:00',
        endTime: '11:00',
        available: false,
      });
      await prisma.teacherAvailability.createMany({ data: rows });
    }
  }

  if ((await prisma.material.count({ where: { title: { startsWith: DEMO } } })) === 0) {
    await prisma.material.createMany({
      data: [
        {
          title: `${DEMO} Cifras para iniciantes`,
          type: 'PARTITURA',
          url: 'https://exemplo.com/cifras-iniciantes',
          instrumentId: inst['Violão'],
          authorId: tom.id,
        },
        {
          title: `${DEMO} Exercícios de coordenação`,
          type: 'EXERCICIO',
          url: 'https://exemplo.com/exercicios-coordenacao',
          instrumentId: inst['Bateria'],
          authorId: tom.id,
        },
        {
          title: `${DEMO} Teoria musical básica`,
          type: 'REFERENCIA',
          url: 'https://exemplo.com/teoria-basica',
          instrumentId: inst['Teclado'],
          authorId: clara.id,
        },
      ],
    });
  }
}

console.log(`Seed concluído (${withDemo ? 'com dados de demonstração' : 'somente base'}).`);
console.log(`Contas: ${accounts.map((a) => `${a.role}=${a.email}`).join(', ')}`);
if (generated) console.log(`Senha gerada para as contas (mostrada só desta vez): ${password}`);
await prisma.$disconnect();
