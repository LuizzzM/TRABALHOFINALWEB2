import { conflict } from '../utils/AppError.js';

const include = {
  student: { select: { id: true, name: true } },
  teacher: { select: { id: true, name: true } },
  instrument: { select: { id: true, name: true } },
};
const where = ({ studentId, teacherId, instrumentId, status } = {}) => ({
  ...(studentId && { studentId }),
  ...(teacherId && { teacherId }),
  ...(instrumentId && { instrumentId }),
  ...(status && { status }),
});

// Índice único parcial do banco impede matrícula não encerrada duplicada.
const guard = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    if (err?.code === 'P2002')
      throw conflict('Já existe matrícula ativa/suspensa com este professor e instrumento');
    throw err;
  }
};

export function createEnrollmentRepository(prisma) {
  return {
    list: ({ skip, take, orderBy, ...filters } = {}) =>
      prisma.enrollment.findMany({
        where: where(filters),
        include,
        orderBy: orderBy ?? { id: 'desc' },
        ...(take !== undefined && { skip, take }),
      }),
    count: (filters = {}) => prisma.enrollment.count({ where: where(filters) }),
    findById: (id) => prisma.enrollment.findUnique({ where: { id }, include }),
    findOpen: ({ studentId, teacherId, instrumentId }) =>
      prisma.enrollment.findFirst({
        where: { studentId, teacherId, instrumentId, status: { not: 'ENCERRADA' } },
      }),
    listForStudent: (studentId) => prisma.enrollment.findMany({ where: { studentId } }),
    create: (data) => guard(() => prisma.enrollment.create({ data, include })),
    update: (id, data) => guard(() => prisma.enrollment.update({ where: { id }, data, include })),
  };
}
