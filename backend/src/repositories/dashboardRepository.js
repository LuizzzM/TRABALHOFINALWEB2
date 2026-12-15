// Agregações feitas no banco (groupBy / SQL), sem carregar tabelas inteiras na memória.
const STATUSES = ['AGENDADA', 'CONCLUIDA', 'CANCELADA', 'FALTA'];
const toStatusMap = (rows) => {
  const map = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const r of rows) map[r.status] = r._count._all;
  return map;
};
const periodWhere = ({ startDate, endDate } = {}) =>
  startDate || endDate
    ? { date: { ...(startDate && { gte: startDate }), ...(endDate && { lte: endDate }) } }
    : {};
const upcomingWhere = (today, nowTime) => ({
  status: 'AGENDADA',
  OR: [{ date: { gt: today } }, { date: today, time: { gt: nowTime } }],
});
const lessonInclude = {
  student: { select: { id: true, name: true } },
  teacher: { select: { id: true, name: true } },
  instrument: { select: { id: true, name: true } },
};

export function createDashboardRepository(prisma) {
  return {
    async adminSummary(period = {}) {
      const lessonWhere = periodWhere(period);
      const from = period.startDate ?? '0000-01-01';
      const to = period.endDate ?? '9999-12-31';
      const [
        students,
        teachers,
        instruments,
        activeEnrollments,
        byStatus,
        byInstrument,
        byTeacher,
        months,
      ] = await Promise.all([
        prisma.user.count({ where: { role: 'ALUNO', active: true } }),
        prisma.user.count({ where: { role: 'PROFESSOR', active: true } }),
        prisma.instrument.count(),
        prisma.enrollment.count({ where: { status: 'ATIVA' } }),
        prisma.lesson.groupBy({ by: ['status'], where: lessonWhere, _count: { _all: true } }),
        prisma.$queryRaw`
            SELECT i."id" AS "instrumentId", i."name" AS "name", COUNT(DISTINCT e."studentId")::int AS "students"
            FROM "Enrollment" e JOIN "Instrument" i ON i."id" = e."instrumentId"
            WHERE e."status" = 'ATIVA' GROUP BY i."id", i."name" ORDER BY "students" DESC, i."name"`,
        prisma.lesson.groupBy({
          by: ['teacherId'],
          where: lessonWhere,
          _count: { _all: true },
          orderBy: { _count: { teacherId: 'desc' } },
          take: 5,
        }),
        prisma.$queryRaw`
            SELECT substring("date" from 1 for 7) AS "month", COUNT(*)::int AS "lessons"
            FROM "Lesson" WHERE "status" = 'CONCLUIDA' AND "date" >= ${from} AND "date" <= ${to}
            GROUP BY 1 ORDER BY 1`,
      ]);
      const names = await prisma.user.findMany({
        where: { id: { in: byTeacher.map((t) => t.teacherId) } },
        select: { id: true, name: true },
      });
      const nameOf = new Map(names.map((n) => [n.id, n.name]));
      return {
        students,
        teachers,
        instruments,
        activeEnrollments,
        statusCounts: toStatusMap(byStatus),
        studentsByInstrument: byInstrument,
        lessonsByMonth: months,
        topTeachers: byTeacher.map((t) => ({
          teacherId: t.teacherId,
          name: nameOf.get(t.teacherId) ?? '',
          lessons: t._count._all,
        })),
      };
    },

    async teacherSummary(teacherId, { today, nowTime }) {
      const [byStatus, upcoming, history, lessonStudents, enrollStudents, windows, progress] =
        await Promise.all([
          prisma.lesson.groupBy({ by: ['status'], where: { teacherId }, _count: { _all: true } }),
          prisma.lesson.findMany({
            where: { teacherId, ...upcomingWhere(today, nowTime) },
            include: lessonInclude,
            orderBy: [{ date: 'asc' }, { time: 'asc' }],
            take: 5,
          }),
          prisma.lesson.findMany({
            where: { teacherId, status: { not: 'AGENDADA' } },
            include: lessonInclude,
            orderBy: [{ date: 'desc' }, { time: 'desc' }],
            take: 5,
          }),
          prisma.lesson.findMany({
            where: { teacherId, status: { not: 'CANCELADA' } },
            distinct: ['studentId'],
            select: { student: { select: { id: true, name: true } } },
          }),
          prisma.enrollment.findMany({
            where: { teacherId, status: 'ATIVA' },
            distinct: ['studentId'],
            select: { student: { select: { id: true, name: true } } },
          }),
          prisma.teacherAvailability.findMany({
            where: { teacherId, active: true },
            orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
          }),
          prisma.studentProgress.aggregate({
            where: { teacherId },
            _count: { _all: true },
            _avg: { rating: true },
          }),
        ]);
      const students = new Map();
      for (const r of [...lessonStudents, ...enrollStudents]) students.set(r.student.id, r.student);
      return {
        statusCounts: toStatusMap(byStatus),
        upcoming,
        history,
        students: [...students.values()],
        availability: windows,
        progressCount: progress._count._all,
        averageRating: progress._avg.rating,
      };
    },

    async studentSummary(studentId, { today, nowTime }) {
      const [byStatus, upcoming, history, links, enrollments, progress] = await Promise.all([
        prisma.lesson.groupBy({ by: ['status'], where: { studentId }, _count: { _all: true } }),
        prisma.lesson.findMany({
          where: { studentId, ...upcomingWhere(today, nowTime) },
          include: lessonInclude,
          orderBy: [{ date: 'asc' }, { time: 'asc' }],
          take: 5,
        }),
        prisma.lesson.findMany({
          where: { studentId, status: { not: 'AGENDADA' } },
          include: lessonInclude,
          orderBy: [{ date: 'desc' }, { time: 'desc' }],
          take: 5,
        }),
        prisma.lesson.findMany({
          where: { studentId, status: { not: 'CANCELADA' } },
          select: {
            teacher: { select: { id: true, name: true } },
            instrument: { select: { id: true, name: true } },
          },
        }),
        prisma.enrollment.findMany({
          where: { studentId },
          include: {
            teacher: { select: { id: true, name: true } },
            instrument: { select: { id: true, name: true } },
          },
          orderBy: { id: 'desc' },
        }),
        prisma.studentProgress.findMany({
          where: { studentId },
          include: {
            instrument: { select: { id: true, name: true } },
            teacher: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
      ]);
      const teachers = new Map();
      const instruments = new Map();
      for (const l of links) {
        teachers.set(l.teacher.id, l.teacher);
        instruments.set(l.instrument.id, l.instrument);
      }
      for (const e of enrollments) {
        teachers.set(e.teacher.id, e.teacher);
        instruments.set(e.instrument.id, e.instrument);
      }
      return {
        statusCounts: toStatusMap(byStatus),
        upcoming,
        history,
        enrollments,
        progress,
        teachers: [...teachers.values()],
        instruments: [...instruments.values()],
      };
    },
  };
}
