export function createAvailabilityRepository(prisma) {
  return {
    listByTeacher: (teacherId) =>
      prisma.teacherAvailability.findMany({
        where: { teacherId },
        orderBy: [{ weekday: 'asc' }, { date: 'asc' }, { startTime: 'asc' }],
      }),
    findById: (id) => prisma.teacherAvailability.findUnique({ where: { id } }),
    create: (data) => prisma.teacherAvailability.create({ data }),
    update: (id, data) => prisma.teacherAvailability.update({ where: { id }, data }),
    remove: (id) => prisma.teacherAvailability.delete({ where: { id } }),
  };
}
