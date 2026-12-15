const where = ({ role, active, search } = {}) => ({
  ...(role && { role }),
  ...(active !== undefined && { active }),
  ...(search && {
    OR: [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ],
  }),
});

export function createUserRepository(prisma) {
  return {
    findById: (id) => prisma.user.findUnique({ where: { id } }),
    findByEmail: (email) => prisma.user.findUnique({ where: { email } }),
    list: ({ skip, take, orderBy, ...filters } = {}) =>
      prisma.user.findMany({
        where: where(filters),
        orderBy: orderBy ?? { name: 'asc' },
        ...(take !== undefined && { skip, take }),
      }),
    count: (filters = {}) => prisma.user.count({ where: where(filters) }),
    create: (data) => prisma.user.create({ data }),
    update: (id, data) => prisma.user.update({ where: { id }, data }),
    remove: (id) => prisma.user.delete({ where: { id } }),
    // Aulas em que o usuário aparece como aluno ou professor (qualquer estado).
    countLessons: (id) =>
      prisma.lesson.count({ where: { OR: [{ studentId: id }, { teacherId: id }] } }),
    // Vínculos que formam o histórico acadêmico: aulas, matrículas e registros pedagógicos.
    countLinks: async (id) => {
      const either = { OR: [{ studentId: id }, { teacherId: id }] };
      const [lessons, enrollments, progress] = await Promise.all([
        prisma.lesson.count({ where: either }),
        prisma.enrollment.count({ where: either }),
        prisma.studentProgress.count({ where: either }),
      ]);
      return lessons + enrollments + progress;
    },
    countActiveAdmins: () => prisma.user.count({ where: { role: 'ADMIN', active: true } }),
  };
}
