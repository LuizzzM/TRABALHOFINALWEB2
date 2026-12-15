import { conflict, forbidden, notFound, unprocessable } from '../utils/AppError.js';
import { listMaybePaged } from '../utils/pagination.js';
import { localDayStartUtc } from '../utils/clock.js';

const TEXT_FIELDS = [
  'content',
  'skills',
  'difficulties',
  'feedback',
  'rating',
  'recommendedActivities',
];
const pickText = (data) =>
  Object.fromEntries(TEXT_FIELDS.filter((k) => data[k] !== undefined).map((k) => [k, data[k]]));

export function createProgressService({
  progressRepository,
  lessonRepository,
  userRepository,
  enrollmentRepository,
  timeZone,
}) {
  const mustFind = async (id) => {
    const row = await progressRepository.findById(id);
    if (!row) throw notFound('Registro de evolução não encontrado');
    return row;
  };
  const canSee = (actor, p) =>
    actor.role === 'ADMIN' || p.studentId === actor.id || p.teacherId === actor.id;

  return {
    async list(actor, query = {}) {
      const {
        startDate,
        endDate,
        page: _p,
        limit: _l,
        sortBy: _s,
        sortOrder: _o,
        ...filters
      } = query;
      const range = {
        ...(startDate && { from: localDayStartUtc(startDate, timeZone) }),
        // fim exclusivo: início do dia seguinte
        ...(endDate && {
          to: localDayStartUtc(
            new Date(Date.parse(`${endDate}T00:00:00Z`) + 86400000).toISOString().slice(0, 10),
            timeZone,
          ),
        }),
      };
      const scope =
        actor.role === 'ALUNO'
          ? { studentId: actor.id }
          : actor.role === 'PROFESSOR'
            ? { teacherId: actor.id }
            : {};
      return listMaybePaged(progressRepository, { ...filters, ...range, ...scope }, query, {
        createdAt: 'desc',
      });
    },

    async getById(actor, id) {
      const p = await mustFind(id);
      if (!canSee(actor, p)) throw forbidden();
      return p;
    },

    // Somente professores registram evolução (administradores apenas acompanham).
    async create(actor, data) {
      let { studentId, instrumentId } = data;
      let lessonId = null;
      if (data.lessonId) {
        const lesson = await lessonRepository.findById(data.lessonId);
        if (!lesson) throw notFound('Aula não encontrada');
        if (lesson.teacherId !== actor.id) throw forbidden('Esta aula pertence a outro professor');
        if (lesson.status !== 'CONCLUIDA')
          throw unprocessable('Só é possível registrar evolução de aula concluída');
        if (await progressRepository.findByLesson(lesson.id))
          throw conflict('Esta aula já possui um registro de evolução');
        // Aluno e instrumento vêm da aula: nada é duplicado nem pode ser forjado.
        ({ studentId, instrumentId } = lesson);
        lessonId = lesson.id;
      } else {
        const student = await userRepository.findById(studentId);
        if (!student || student.role !== 'ALUNO') throw notFound('Aluno não encontrado');
        if (!(await progressRepository.hasLink({ teacherId: actor.id, studentId }))) {
          throw forbidden('Você só acompanha alunos com quem tem aula ou matrícula');
        }
      }
      return progressRepository.create({
        ...pickText(data),
        lessonId,
        studentId,
        instrumentId,
        teacherId: actor.id,
      });
    },

    // Apenas o professor autor altera (aluno, aula e instrumento são imutáveis).
    async update(actor, id, data) {
      const p = await mustFind(id);
      if (p.teacherId !== actor.id)
        throw forbidden('Apenas o professor autor pode alterar o registro');
      return progressRepository.update(id, pickText(data));
    },

    // Histórico acadêmico consolidado de um aluno.
    async studentHistory(actor, studentId) {
      const student = await userRepository.findById(studentId);
      if (!student || student.role !== 'ALUNO') throw notFound('Aluno não encontrado');
      const allowed =
        actor.role === 'ADMIN' ||
        actor.id === studentId ||
        (actor.role === 'PROFESSOR' &&
          (await progressRepository.hasLink({ teacherId: actor.id, studentId })));
      if (!allowed) throw forbidden();
      const teacherScope = actor.role === 'PROFESSOR' ? { teacherId: actor.id } : {};
      const [enrollments, lessonList, progress] = await Promise.all([
        enrollmentRepository.list({ studentId, ...teacherScope }),
        lessonRepository.list({ studentId, ...teacherScope }),
        progressRepository.list({ studentId, ...teacherScope }),
      ]);
      return {
        student: { id: student.id, name: student.name },
        enrollments,
        lessons: lessonList,
        progress,
      };
    },
  };
}
