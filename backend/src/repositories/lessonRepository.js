import { conflict } from '../utils/AppError.js';

// Índices únicos parciais do banco (professor/aluno + data + hora, só AGENDADA) são a garantia
// final contra requisições simultâneas; a violação vira HTTP 409.
const guardSlot = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    if (err?.code === 'P2002')
      throw conflict('Horário já ocupado para o professor ou para o aluno');
    throw err;
  }
};

const include = {
  student: { select: { id: true, name: true } },
  teacher: { select: { id: true, name: true } },
  instrument: { select: { id: true, name: true } },
};

const where = ({ studentId, teacherId, instrumentId, date, startDate, endDate, status } = {}) => ({
  ...(studentId && { studentId }),
  ...(teacherId && { teacherId }),
  ...(instrumentId && { instrumentId }),
  ...(date && { date }),
  ...((startDate || endDate) &&
    !date && {
      date: { ...(startDate && { gte: startDate }), ...(endDate && { lte: endDate }) },
    }),
  ...(status && { status }),
});

export function createLessonRepository(prisma) {
  return {
    list: ({ skip, take, orderBy, ...filters } = {}) =>
      prisma.lesson.findMany({
        where: where(filters),
        include,
        orderBy: orderBy ? [orderBy, { time: 'asc' }] : [{ date: 'asc' }, { time: 'asc' }],
        ...(take !== undefined && { skip, take }),
      }),
    count: (filters = {}) => prisma.lesson.count({ where: where(filters) }),
    findById: (id) => prisma.lesson.findUnique({ where: { id }, include }),
    create: (data) => guardSlot(() => prisma.lesson.create({ data, include })),
    update: (id, data) => guardSlot(() => prisma.lesson.update({ where: { id }, data, include })),
    remove: (id) => prisma.lesson.delete({ where: { id } }),
    // Aula AGENDADA no mesmo dia/horário para o mesmo professor OU o mesmo aluno.
    findConflict: ({ teacherId, studentId, date, time, excludeId }) =>
      prisma.lesson.findFirst({
        where: {
          date,
          time,
          status: 'AGENDADA',
          OR: [{ teacherId }, { studentId }],
          ...(excludeId && { NOT: { id: excludeId } }),
        },
      }),
    // Horários já ocupados de um professor em uma data.
    takenTimes: async ({ teacherId, date }) => {
      const rows = await prisma.lesson.findMany({
        where: { teacherId, date, status: 'AGENDADA' },
        select: { time: true },
      });
      return rows.map((r) => r.time);
    },
  };
}
