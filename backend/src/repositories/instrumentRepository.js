const where = ({ search } = {}) => ({
  ...(search && { name: { contains: search, mode: 'insensitive' } }),
});

export function createInstrumentRepository(prisma) {
  return {
    findAll: () => prisma.instrument.findMany({ orderBy: { name: 'asc' } }),
    list: ({ skip, take, orderBy, ...filters } = {}) =>
      prisma.instrument.findMany({
        where: where(filters),
        orderBy: orderBy ?? { name: 'asc' },
        ...(take !== undefined && { skip, take }),
      }),
    count: (filters = {}) => prisma.instrument.count({ where: where(filters) }),
    findById: (id) => prisma.instrument.findUnique({ where: { id } }),
    findByName: (name) => prisma.instrument.findUnique({ where: { name } }),
    create: (data) => prisma.instrument.create({ data }),
    update: (id, data) => prisma.instrument.update({ where: { id }, data }),
    remove: (id) => prisma.instrument.delete({ where: { id } }),
    countLessons: (id) => prisma.lesson.count({ where: { instrumentId: id } }),
    // Qualquer vínculo (aulas, matrículas, registros, materiais) impede a exclusão.
    countLinks: async (id) => {
      const by = { instrumentId: id };
      const [l, e, p, m] = await Promise.all([
        prisma.lesson.count({ where: by }),
        prisma.enrollment.count({ where: by }),
        prisma.studentProgress.count({ where: by }),
        prisma.material.count({ where: by }),
      ]);
      return l + e + p + m;
    },
  };
}
