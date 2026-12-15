import { conflict } from '../utils/AppError.js';

const include = {
  student: { select: { id: true, name: true } },
  teacher: { select: { id: true, name: true } },
  instrument: { select: { id: true, name: true } },
  lesson: { select: { id: true, date: true, time: true, status: true } },
};
const where = ({ studentId, teacherId, instrumentId, from, to } = {}) => ({
  ...(studentId && { studentId }),
  ...(teacherId && { teacherId }),
  ...(instrumentId && { instrumentId }),
  ...((from || to) && { createdAt: { ...(from && { gte: from }), ...(to && { lt: to }) } }),
});

export function createProgressRepository(prisma) {
  return {
    list: ({ skip, take, orderBy, ...filters } = {}) =>
      prisma.studentProgress.findMany({
        where: where(filters),
        include,
        orderBy: orderBy ?? { createdAt: 'desc' },
        ...(take !== undefined && { skip, take }),
      }),
    count: (filters = {}) => prisma.studentProgress.count({ where: where(filters) }),
    findById: (id) => prisma.studentProgress.findUnique({ where: { id }, include }),
    findByLesson: (lessonId) => prisma.studentProgress.findUnique({ where: { lessonId } }),
    create: async (data) => {
      try {
        return await prisma.studentProgress.create({ data, include });
      } catch (err) {
        if (err?.code === 'P2002') throw conflict('Esta aula já possui um registro de evolução');
        throw err;
      }
    },
    update: (id, data) => prisma.studentProgress.update({ where: { id }, data, include }),
    // O professor só acompanha alunos com quem tem aula (não cancelada) ou matrícula não encerrada.
    hasLink: async ({ teacherId, studentId }) => {
      const [lessons, enrollments] = await Promise.all([
        prisma.lesson.count({ where: { teacherId, studentId, status: { not: 'CANCELADA' } } }),
        prisma.enrollment.count({ where: { teacherId, studentId, status: { not: 'ENCERRADA' } } }),
      ]);
      return lessons + enrollments > 0;
    },
  };
}
