const include = {
  author: { select: { id: true, name: true } },
  instrument: { select: { id: true, name: true } },
};
// scope.instrumentIds/lessonIds: o aluno só vê materiais dos seus instrumentos ou aulas.
const where = ({ authorId, instrumentId, type, search, scope } = {}) => ({
  AND: [
    ...(authorId ? [{ authorId }] : []),
    ...(instrumentId ? [{ instrumentId }] : []),
    ...(type ? [{ type }] : []),
    ...(search ? [{ title: { contains: search, mode: 'insensitive' } }] : []),
    ...(scope
      ? [
          {
            OR: [
              { instrumentId: { in: scope.instrumentIds } },
              { lessonId: { in: scope.lessonIds } },
            ],
          },
        ]
      : []),
  ],
});

export function createMaterialRepository(prisma) {
  return {
    list: ({ skip, take, orderBy, ...filters } = {}) =>
      prisma.material.findMany({
        where: where(filters),
        include,
        orderBy: orderBy ?? { id: 'desc' },
        ...(take !== undefined && { skip, take }),
      }),
    count: (filters = {}) => prisma.material.count({ where: where(filters) }),
    findById: (id) => prisma.material.findUnique({ where: { id }, include }),
    create: (data) => prisma.material.create({ data, include }),
    remove: (id) => prisma.material.delete({ where: { id } }),
  };
}
