import { z } from 'zod';

export const SLOTS = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
];

const name = z.string().trim().min(2, 'Nome deve ter ao menos 2 caracteres').max(100);
const email = z.string().trim().toLowerCase().email('E-mail inválido');
const password = z.string().min(6, 'Senha deve ter ao menos 6 caracteres').max(72);
const phone = z
  .string()
  .trim()
  .regex(/^[0-9()+\-\s]{8,20}$/, 'Telefone inválido');
const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato AAAA-MM-DD')
  .refine(
    (d) =>
      !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) &&
      new Date(`${d}T00:00:00Z`).toISOString().startsWith(d),
    'Data inválida',
  );
const time = z.string().refine((t) => SLOTS.includes(t), {
  message: `Horário inválido. Use um destes: ${SLOTS.join(', ')}`,
});

export const idParams = z.object({ id });

export const registerBody = z.object({ name, email, password, phone: phone.optional() });

export const loginBody = z.object({
  email,
  password: z.string().min(1, 'Informe a senha'),
  userType: z.enum(['aluno', 'professor', 'admin']).optional(),
});

export const createUserBody = z.object({
  name,
  email,
  password,
  phone: phone.optional(),
  role: z.enum(['ALUNO', 'PROFESSOR', 'ADMIN']).default('ALUNO'),
});

export const updateUserBody = z
  .object({
    name: name.optional(),
    email: email.optional(),
    password: password.optional(),
    phone: phone.nullable().optional(),
    role: z.enum(['ALUNO', 'PROFESSOR', 'ADMIN']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Envie ao menos um campo para atualizar');

export const listUsersQuery = z.object({
  role: z.enum(['ALUNO', 'PROFESSOR', 'ADMIN']).optional(),
});

export const instrumentBody = z.object({
  name: z.string().trim().min(2).max(50),
  description: z.string().trim().max(300).optional(),
});

export const instrumentUpdateBody = instrumentBody
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Envie ao menos um campo para atualizar');

export const lessonCreateBody = z.object({
  instrumentId: id,
  teacherId: id.optional(),
  studentId: id.optional(),
  date,
  time,
  notes: z.string().trim().max(500).optional(),
});

export const lessonUpdateBody = z
  .object({
    status: z.enum(['AGENDADA', 'CONCLUIDA', 'CANCELADA', 'FALTA']).optional(),
    notes: z.string().trim().max(500).optional(),
    date: date.optional(),
    time: time.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Envie ao menos um campo para atualizar');

export const lessonListQuery = z.object({
  instrumentId: id.optional(),
  date: date.optional(),
  status: z.enum(['AGENDADA', 'CONCLUIDA', 'CANCELADA', 'FALTA']).optional(),
});

export const availabilityQuery = z.object({ teacherId: id, date });

// ===== Paginação, filtros e novos módulos =====
const paging = {
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100, 'limit máximo é 100').optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
};
const search = z.string().trim().min(1).max(100).optional();
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário deve estar no formato HH:MM');
const bool = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);

// Novos filtros nas listagens existentes (todos opcionais; sem eles o comportamento é o original).
export const listUsersQueryPaged = z.object({
  role: z.enum(['ALUNO', 'PROFESSOR', 'ADMIN']).optional(),
  active: bool.optional(),
  search,
  sortBy: z.enum(['name', 'email', 'createdAt']).optional(),
  ...paging,
});
export const listInstrumentsQuery = z.object({
  search,
  sortBy: z.enum(['name', 'id']).optional(),
  ...paging,
});
export const lessonListQueryPaged = z.object({
  instrumentId: id.optional(),
  teacherId: id.optional(),
  studentId: id.optional(),
  date: date.optional(),
  startDate: date.optional(),
  endDate: date.optional(),
  status: z.enum(['AGENDADA', 'CONCLUIDA', 'CANCELADA', 'FALTA']).optional(),
  sortBy: z.enum(['date', 'status', 'createdAt']).optional(),
  ...paging,
});

// Disponibilidade do professor
const availabilityBase = z.object({
  teacherId: id.optional(),
  weekday: z.coerce.number().int().min(0).max(6).optional(),
  date: date.optional(),
  startTime: hhmm,
  endTime: hhmm,
  available: z.boolean().default(true),
  active: z.boolean().default(true),
});
export const availabilityBody = availabilityBase
  .refine((v) => (v.weekday === undefined) !== (v.date === undefined), 'Informe weekday OU date')
  .refine((v) => v.startTime < v.endTime, 'startTime deve ser anterior a endTime');
export const availabilityUpdateBody = availabilityBase
  .pick({ startTime: true, endTime: true, available: true, active: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Envie ao menos um campo para atualizar');
export const availabilityListQuery = z.object({ teacherId: id.optional() });

// Matrículas
export const enrollmentStatus = z.enum(['ATIVA', 'SUSPENSA', 'ENCERRADA']);
export const enrollmentCreateBody = z.object({
  studentId: id,
  teacherId: id,
  instrumentId: id,
  notes: z.string().trim().max(500).optional(),
});
export const enrollmentUpdateBody = z
  .object({ status: enrollmentStatus.optional(), notes: z.string().trim().max(500).optional() })
  .refine((v) => Object.keys(v).length > 0, 'Envie ao menos um campo para atualizar');
export const enrollmentListQuery = z.object({
  studentId: id.optional(),
  teacherId: id.optional(),
  instrumentId: id.optional(),
  status: enrollmentStatus.optional(),
  sortBy: z.enum(['id', 'enrolledAt', 'status']).optional(),
  ...paging,
});

// Acompanhamento pedagógico
const longText = (max) => z.string().trim().min(1).max(max);
const progressFields = {
  content: z.string().trim().min(3, 'Descreva o conteúdo trabalhado').max(2000),
  skills: longText(1000).optional(),
  difficulties: longText(1000).optional(),
  feedback: longText(2000).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  recommendedActivities: longText(1000).optional(),
};
export const progressCreateBody = z
  .object({
    lessonId: id.optional(),
    studentId: id.optional(),
    instrumentId: id.optional(),
    ...progressFields,
  })
  .refine(
    (v) => v.lessonId !== undefined || (v.studentId !== undefined && v.instrumentId !== undefined),
    'Informe lessonId ou (studentId e instrumentId)',
  );
export const progressUpdateBody = z
  .object(progressFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Envie ao menos um campo para atualizar');
export const progressListQuery = z.object({
  studentId: id.optional(),
  instrumentId: id.optional(),
  startDate: date.optional(),
  endDate: date.optional(),
  sortBy: z.enum(['createdAt', 'rating']).optional(),
  ...paging,
});

// Dashboard / auditoria / materiais
export const dashboardQuery = z
  .object({ startDate: date.optional(), endDate: date.optional() })
  .refine(
    (v) => !v.startDate || !v.endDate || v.startDate <= v.endDate,
    'startDate deve ser anterior a endDate',
  );
export const auditListQuery = z.object({
  action: z.string().trim().max(60).optional(),
  resource: z.string().trim().max(40).optional(),
  ...paging,
});
const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .url('URL inválida')
  .refine((u) => u.startsWith('https://'), 'Use um link https://');
export const materialCreateBody = z
  .object({
    title: z.string().trim().min(3).max(120),
    type: z.enum(['LINK', 'PARTITURA', 'EXERCICIO', 'REFERENCIA']),
    url: httpsUrl,
    description: z.string().trim().max(500).optional(),
    instrumentId: id.optional(),
    lessonId: id.optional(),
  })
  .refine(
    (v) => v.instrumentId !== undefined || v.lessonId !== undefined,
    'Informe instrumentId ou lessonId',
  );
export const materialListQuery = z.object({
  instrumentId: id.optional(),
  type: z.enum(['LINK', 'PARTITURA', 'EXERCICIO', 'REFERENCIA']).optional(),
  search,
  sortBy: z.enum(['createdAt', 'title']).optional(),
  ...paging,
});
