// Repositórios em memória com a mesma interface dos repositórios Prisma.
// Permitem testar a API inteira (rotas → controllers → services) sem banco de dados.
export function createMemoryRepositories() {
  const db = {
    users: [],
    instruments: [],
    lessons: [],
    availabilities: [],
    enrollments: [],
    progress: [],
    audit: [],
    materials: [],
    seq: { u: 1, i: 1, l: 1, a: 1, e: 1, p: 1, g: 1, m: 1 },
  };

  // Ordenação/paginação equivalentes ao orderBy/skip/take do Prisma.
  const page = (items, { skip, take, orderBy } = {}) => {
    let out = [...items];
    if (orderBy) {
      const [[field, dir]] = Object.entries(orderBy);
      out.sort(
        (a, b) =>
          (a[field] > b[field] ? 1 : a[field] < b[field] ? -1 : 0) * (dir === 'desc' ? -1 : 1),
      );
    }
    if (take !== undefined) out = out.slice(skip ?? 0, (skip ?? 0) + take);
    return out;
  };
  const ci = (text, term) =>
    String(text ?? '')
      .toLowerCase()
      .includes(term.toLowerCase());
  const pickUser = (id) => {
    const u = db.users.find((x) => x.id === id);
    return u ? { id: u.id, name: u.name } : null;
  };
  const pickInstrument = (id) => {
    const i = db.instruments.find((x) => x.id === id);
    return i ? { id: i.id, name: i.name } : null;
  };

  const userFilter = ({ role, active, search } = {}) =>
    db.users.filter(
      (u) =>
        (!role || u.role === role) &&
        (active === undefined || u.active === active) &&
        (!search || ci(u.name, search) || ci(u.email, search)),
    );

  const userRepository = {
    findById: async (id) => db.users.find((u) => u.id === id) ?? null,
    findByEmail: async (email) => db.users.find((u) => u.email === email) ?? null,
    list: async ({ skip, take, orderBy, ...f } = {}) =>
      page(userFilter(f), { skip, take, orderBy: orderBy ?? { name: 'asc' } }),
    count: async (f = {}) => userFilter(f).length,
    create: async (data) => {
      const user = {
        id: db.seq.u++,
        phone: null,
        avatarUrl: null,
        role: 'ALUNO',
        active: true,
        createdAt: new Date(),
        ...data,
      };
      db.users.push(user);
      return user;
    },
    update: async (id, data) =>
      Object.assign(
        db.users.find((u) => u.id === id),
        data,
      ),
    // Como no banco (ON DELETE RESTRICT): não apaga usuário que possui aulas.
    remove: async (id) => {
      if (
        db.lessons.some((l) => l.studentId === id || l.teacherId === id) ||
        db.enrollments.some((e) => e.studentId === id || e.teacherId === id) ||
        db.progress.some((p) => p.studentId === id || p.teacherId === id)
      ) {
        throw Object.assign(new Error('FK'), { code: 'P2003' });
      }
      db.users = db.users.filter((u) => u.id !== id);
    },
    countLessons: async (id) =>
      db.lessons.filter((l) => l.studentId === id || l.teacherId === id).length,
    countLinks: async (id) =>
      db.lessons.filter((l) => l.studentId === id || l.teacherId === id).length +
      db.enrollments.filter((e) => e.studentId === id || e.teacherId === id).length +
      db.progress.filter((p) => p.studentId === id || p.teacherId === id).length,
    countActiveAdmins: async () => db.users.filter((u) => u.role === 'ADMIN' && u.active).length,
  };

  const instrumentRepository = {
    findAll: async () => [...db.instruments],
    list: async ({ skip, take, orderBy, search } = {}) =>
      page(
        db.instruments.filter((i) => !search || ci(i.name, search)),
        { skip, take, orderBy: orderBy ?? { name: 'asc' } },
      ),
    count: async ({ search } = {}) =>
      db.instruments.filter((i) => !search || ci(i.name, search)).length,
    countLinks: async (id) =>
      db.lessons.filter((l) => l.instrumentId === id).length +
      db.enrollments.filter((e) => e.instrumentId === id).length +
      db.progress.filter((p) => p.instrumentId === id).length +
      db.materials.filter((m) => m.instrumentId === id).length,
    findById: async (id) => db.instruments.find((i) => i.id === id) ?? null,
    findByName: async (name) => db.instruments.find((i) => i.name === name) ?? null,
    create: async (data) => {
      const item = { id: db.seq.i++, description: null, ...data };
      db.instruments.push(item);
      return item;
    },
    update: async (id, data) =>
      Object.assign(
        db.instruments.find((i) => i.id === id),
        data,
      ),
    remove: async (id) => {
      db.instruments = db.instruments.filter((i) => i.id !== id);
    },
    countLessons: async (id) => db.lessons.filter((l) => l.instrumentId === id).length,
  };

  const withRelations = (l) => {
    const pick = (u) => (u ? { id: u.id, name: u.name } : null);
    return {
      ...l,
      student: pick(db.users.find((u) => u.id === l.studentId)),
      teacher: pick(db.users.find((u) => u.id === l.teacherId)),
      instrument: pick(db.instruments.find((i) => i.id === l.instrumentId)),
    };
  };

  const lessonFilter = (f = {}) =>
    db.lessons.filter(
      (l) =>
        (!f.studentId || l.studentId === f.studentId) &&
        (!f.teacherId || l.teacherId === f.teacherId) &&
        (!f.instrumentId || l.instrumentId === f.instrumentId) &&
        (!f.date || l.date === f.date) &&
        (f.date || !f.startDate || l.date >= f.startDate) &&
        (f.date || !f.endDate || l.date <= f.endDate) &&
        (!f.status || l.status === f.status),
    );

  const lessonRepository = {
    list: async ({ skip, take, orderBy, ...f } = {}) => {
      const rows = lessonFilter(f).map(withRelations);
      const sorted = rows.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
      return orderBy ? page(sorted, { skip, take, orderBy }) : page(sorted, { skip, take });
    },
    count: async (f = {}) => lessonFilter(f).length,
    findById: async (id) => {
      const l = db.lessons.find((x) => x.id === id);
      return l ? withRelations(l) : null;
    },
    create: async (data) => {
      const lesson = {
        id: db.seq.l++,
        notes: null,
        status: 'AGENDADA',
        createdAt: new Date(),
        ...data,
      };
      db.lessons.push(lesson);
      return withRelations(lesson);
    },
    update: async (id, data) =>
      withRelations(
        Object.assign(
          db.lessons.find((l) => l.id === id),
          data,
        ),
      ),
    remove: async (id) => {
      db.lessons = db.lessons.filter((l) => l.id !== id);
    },
    findConflict: async ({ teacherId, studentId, date, time, excludeId }) =>
      db.lessons.find(
        (l) =>
          l.date === date &&
          l.time === time &&
          l.status === 'AGENDADA' &&
          (l.teacherId === teacherId || l.studentId === studentId) &&
          l.id !== excludeId,
      ) ?? null,
    takenTimes: async ({ teacherId, date }) =>
      db.lessons
        .filter((l) => l.teacherId === teacherId && l.date === date && l.status === 'AGENDADA')
        .map((l) => l.time),
  };

  const conflictErr = () => Object.assign(new Error('unique'), { code: 'P2002' });

  const availabilityRepository = {
    listByTeacher: async (teacherId) => db.availabilities.filter((a) => a.teacherId === teacherId),
    findById: async (id) => db.availabilities.find((a) => a.id === id) ?? null,
    create: async (data) => {
      const row = {
        id: db.seq.a++,
        createdAt: new Date(),
        weekday: null,
        date: null,
        available: true,
        active: true,
        ...data,
      };
      db.availabilities.push(row);
      return row;
    },
    update: async (id, data) =>
      Object.assign(
        db.availabilities.find((a) => a.id === id),
        data,
      ),
    remove: async (id) => {
      db.availabilities = db.availabilities.filter((a) => a.id !== id);
    },
  };

  const enrollmentView = (e) => ({
    ...e,
    student: pickUser(e.studentId),
    teacher: pickUser(e.teacherId),
    instrument: pickInstrument(e.instrumentId),
  });
  const enrollmentFilter = (f = {}) =>
    db.enrollments.filter(
      (e) =>
        (!f.studentId || e.studentId === f.studentId) &&
        (!f.teacherId || e.teacherId === f.teacherId) &&
        (!f.instrumentId || e.instrumentId === f.instrumentId) &&
        (!f.status || e.status === f.status),
    );
  const openDuplicate = (d, excludeId) =>
    db.enrollments.find(
      (e) =>
        e.status !== 'ENCERRADA' &&
        e.id !== excludeId &&
        e.studentId === d.studentId &&
        e.teacherId === d.teacherId &&
        e.instrumentId === d.instrumentId,
    );

  const enrollmentRepository = {
    list: async ({ skip, take, orderBy, ...f } = {}) =>
      page(enrollmentFilter(f), { skip, take, orderBy: orderBy ?? { id: 'desc' } }).map(
        enrollmentView,
      ),
    count: async (f = {}) => enrollmentFilter(f).length,
    findById: async (id) => {
      const e = db.enrollments.find((x) => x.id === id);
      return e ? enrollmentView(e) : null;
    },
    findOpen: async (d) => openDuplicate(d) ?? null,
    listForStudent: async (studentId) => db.enrollments.filter((e) => e.studentId === studentId),
    create: async (data) => {
      if (openDuplicate(data))
        throw Object.assign(new Error('dup'), { status: 409, code: 'P2002' });
      const row = {
        id: db.seq.e++,
        status: 'ATIVA',
        enrolledAt: new Date(),
        endedAt: null,
        notes: null,
        createdAt: new Date(),
        ...data,
      };
      db.enrollments.push(row);
      return enrollmentView(row);
    },
    update: async (id, data) => {
      const row = db.enrollments.find((e) => e.id === id);
      const next = { ...row, ...data };
      if (next.status !== 'ENCERRADA' && openDuplicate(next, id)) throw conflictErr();
      return enrollmentView(Object.assign(row, data));
    },
  };

  const progressView = (p) => ({
    ...p,
    student: pickUser(p.studentId),
    teacher: pickUser(p.teacherId),
    instrument: pickInstrument(p.instrumentId),
    lesson: p.lessonId
      ? (({ id, date, time, status }) => ({ id, date, time, status }))(
          db.lessons.find((l) => l.id === p.lessonId),
        )
      : null,
  });
  const progressFilter = (f = {}) =>
    db.progress.filter(
      (p) =>
        (!f.studentId || p.studentId === f.studentId) &&
        (!f.teacherId || p.teacherId === f.teacherId) &&
        (!f.instrumentId || p.instrumentId === f.instrumentId) &&
        (!f.from || p.createdAt >= f.from) &&
        (!f.to || p.createdAt < f.to),
    );

  const progressRepository = {
    list: async ({ skip, take, orderBy, ...f } = {}) =>
      page(progressFilter(f), { skip, take, orderBy: orderBy ?? { createdAt: 'desc' } }).map(
        progressView,
      ),
    count: async (f = {}) => progressFilter(f).length,
    findById: async (id) => {
      const p = db.progress.find((x) => x.id === id);
      return p ? progressView(p) : null;
    },
    findByLesson: async (lessonId) => db.progress.find((p) => p.lessonId === lessonId) ?? null,
    create: async (data) => {
      if (data.lessonId && db.progress.some((p) => p.lessonId === data.lessonId))
        throw conflictErr();
      const row = {
        id: db.seq.p++,
        lessonId: null,
        skills: null,
        difficulties: null,
        feedback: null,
        rating: null,
        recommendedActivities: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      db.progress.push(row);
      return progressView(row);
    },
    update: async (id, data) =>
      progressView(
        Object.assign(
          db.progress.find((p) => p.id === id),
          data,
          { updatedAt: new Date() },
        ),
      ),
    hasLink: async ({ teacherId, studentId }) =>
      db.lessons.some(
        (l) => l.teacherId === teacherId && l.studentId === studentId && l.status !== 'CANCELADA',
      ) ||
      db.enrollments.some(
        (e) => e.teacherId === teacherId && e.studentId === studentId && e.status !== 'ENCERRADA',
      ),
  };

  const auditFilter = (f = {}) =>
    db.audit.filter(
      (a) => (!f.action || a.action === f.action) && (!f.resource || a.resource === f.resource),
    );
  const auditRepository = {
    create: async (data) => {
      const row = {
        id: db.seq.g++,
        actorId: null,
        resourceId: null,
        createdAt: new Date(),
        ...data,
      };
      db.audit.push(row);
      return row;
    },
    list: async ({ skip, take, ...f } = {}) =>
      page(auditFilter(f), { skip, take, orderBy: { id: 'desc' } }),
    count: async (f = {}) => auditFilter(f).length,
  };

  const materialView = (m) => ({
    ...m,
    author: pickUser(m.authorId),
    instrument: m.instrumentId ? pickInstrument(m.instrumentId) : null,
  });
  const materialFilter = (f = {}) =>
    db.materials.filter(
      (m) =>
        (!f.authorId || m.authorId === f.authorId) &&
        (!f.instrumentId || m.instrumentId === f.instrumentId) &&
        (!f.type || m.type === f.type) &&
        (!f.search || ci(m.title, f.search)) &&
        (!f.scope ||
          f.scope.instrumentIds.includes(m.instrumentId) ||
          f.scope.lessonIds.includes(m.lessonId)),
    );
  const materialRepository = {
    list: async ({ skip, take, orderBy, ...f } = {}) =>
      page(materialFilter(f), { skip, take, orderBy: orderBy ?? { id: 'desc' } }).map(materialView),
    count: async (f = {}) => materialFilter(f).length,
    findById: async (id) => {
      const m = db.materials.find((x) => x.id === id);
      return m ? materialView(m) : null;
    },
    create: async (data) => {
      const row = {
        id: db.seq.m++,
        description: null,
        instrumentId: null,
        lessonId: null,
        createdAt: new Date(),
        ...data,
      };
      db.materials.push(row);
      return materialView(row);
    },
    remove: async (id) => {
      db.materials = db.materials.filter((m) => m.id !== id);
    },
  };

  const STATUSES = ['AGENDADA', 'CONCLUIDA', 'CANCELADA', 'FALTA'];
  const statusMap = (lessons) => {
    const map = Object.fromEntries(STATUSES.map((st) => [st, 0]));
    for (const l of lessons) map[l.status] += 1;
    return map;
  };
  const isUpcoming = (l, today, nowTime) =>
    l.status === 'AGENDADA' && (l.date > today || (l.date === today && l.time > nowTime));
  const byDate = (dir) => (a, b) => (a.date + a.time).localeCompare(b.date + b.time) * dir;
  const uniqueBy = (rows) => [...new Map(rows.map((r) => [r.id, r])).values()];

  const dashboardRepository = {
    adminSummary: async ({ startDate, endDate } = {}) => {
      const inPeriod = db.lessons.filter(
        (l) => (!startDate || l.date >= startDate) && (!endDate || l.date <= endDate),
      );
      const months = {};
      for (const l of inPeriod.filter((x) => x.status === 'CONCLUIDA')) {
        months[l.date.slice(0, 7)] = (months[l.date.slice(0, 7)] ?? 0) + 1;
      }
      const perTeacher = {};
      for (const l of inPeriod) perTeacher[l.teacherId] = (perTeacher[l.teacherId] ?? 0) + 1;
      const perInstrument = db.instruments
        .map((i) => ({
          instrumentId: i.id,
          name: i.name,
          students: new Set(
            db.enrollments
              .filter((e) => e.status === 'ATIVA' && e.instrumentId === i.id)
              .map((e) => e.studentId),
          ).size,
        }))
        .filter((r) => r.students > 0)
        .sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
      return {
        students: db.users.filter((u) => u.role === 'ALUNO' && u.active).length,
        teachers: db.users.filter((u) => u.role === 'PROFESSOR' && u.active).length,
        instruments: db.instruments.length,
        activeEnrollments: db.enrollments.filter((e) => e.status === 'ATIVA').length,
        statusCounts: statusMap(inPeriod),
        studentsByInstrument: perInstrument,
        lessonsByMonth: Object.entries(months)
          .sort()
          .map(([month, lessons]) => ({ month, lessons })),
        topTeachers: Object.entries(perTeacher)
          .map(([teacherId, lessons]) => ({
            teacherId: Number(teacherId),
            name: pickUser(Number(teacherId))?.name ?? '',
            lessons,
          }))
          .sort((a, b) => b.lessons - a.lessons)
          .slice(0, 5),
      };
    },
    teacherSummary: async (teacherId, { today, nowTime }) => {
      const mine = db.lessons.filter((l) => l.teacherId === teacherId);
      const ids = [
        ...mine.filter((l) => l.status !== 'CANCELADA').map((l) => l.studentId),
        ...db.enrollments
          .filter((e) => e.teacherId === teacherId && e.status === 'ATIVA')
          .map((e) => e.studentId),
      ];
      const ratings = db.progress
        .filter((p) => p.teacherId === teacherId && p.rating)
        .map((p) => p.rating);
      return {
        statusCounts: statusMap(mine),
        upcoming: mine
          .filter((l) => isUpcoming(l, today, nowTime))
          .sort(byDate(1))
          .slice(0, 5)
          .map(withRelations),
        history: mine
          .filter((l) => l.status !== 'AGENDADA')
          .sort(byDate(-1))
          .slice(0, 5)
          .map(withRelations),
        students: uniqueBy(ids.map(pickUser)),
        availability: db.availabilities.filter((a) => a.teacherId === teacherId && a.active),
        progressCount: db.progress.filter((p) => p.teacherId === teacherId).length,
        averageRating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      };
    },
    studentSummary: async (studentId, { today, nowTime }) => {
      const mine = db.lessons.filter((l) => l.studentId === studentId);
      const active = mine.filter((l) => l.status !== 'CANCELADA');
      const enr = db.enrollments.filter((e) => e.studentId === studentId);
      return {
        statusCounts: statusMap(mine),
        upcoming: mine
          .filter((l) => isUpcoming(l, today, nowTime))
          .sort(byDate(1))
          .slice(0, 5)
          .map(withRelations),
        history: mine
          .filter((l) => l.status !== 'AGENDADA')
          .sort(byDate(-1))
          .slice(0, 5)
          .map(withRelations),
        enrollments: enr.map(enrollmentView),
        progress: db.progress
          .filter((p) => p.studentId === studentId)
          .sort((a, b) => b.id - a.id)
          .slice(0, 5)
          .map(progressView),
        teachers: uniqueBy([
          ...active.map((l) => pickUser(l.teacherId)),
          ...enr.map((e) => pickUser(e.teacherId)),
        ]),
        instruments: uniqueBy([
          ...active.map((l) => pickInstrument(l.instrumentId)),
          ...enr.map((e) => pickInstrument(e.instrumentId)),
        ]),
      };
    },
  };

  return {
    userRepository,
    instrumentRepository,
    lessonRepository,
    availabilityRepository,
    enrollmentRepository,
    progressRepository,
    auditRepository,
    materialRepository,
    dashboardRepository,
  };
}
