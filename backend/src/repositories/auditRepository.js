const where = ({ action, resource } = {}) => ({
  ...(action && { action }),
  ...(resource && { resource }),
});

// Somente leitura e inserção: não existe update nem delete de registros de auditoria.
export function createAuditRepository(prisma) {
  return {
    create: (data) => prisma.auditLog.create({ data }),
    list: ({ skip, take, ...filters } = {}) =>
      prisma.auditLog.findMany({
        where: where(filters),
        orderBy: { id: 'desc' },
        ...(take !== undefined && { skip, take }),
      }),
    count: (filters = {}) => prisma.auditLog.count({ where: where(filters) }),
  };
}
