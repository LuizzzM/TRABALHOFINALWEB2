import { forbidden, notFound, unprocessable } from '../utils/AppError.js';
import { listMaybePaged } from '../utils/pagination.js';

export function createMaterialService({
  materialRepository,
  lessonRepository,
  enrollmentRepository,
  instrumentRepository,
}) {
  return {
    async list(actor, query = {}) {
      const { page: _p, limit: _l, sortBy: _s, sortOrder: _o, ...filters } = query;
      let scope = {};
      if (actor.role === 'PROFESSOR') scope = { authorId: actor.id };
      if (actor.role === 'ALUNO') {
        const [lessons, enrollments] = await Promise.all([
          lessonRepository.list({ studentId: actor.id }),
          enrollmentRepository.list({ studentId: actor.id }),
        ]);
        scope = {
          scope: {
            instrumentIds: [...new Set([...lessons, ...enrollments].map((x) => x.instrumentId))],
            lessonIds: lessons.map((l) => l.id),
          },
        };
      }
      return listMaybePaged(materialRepository, { ...filters, ...scope }, query, { id: 'desc' });
    },

    async create(actor, data) {
      if (data.instrumentId && !(await instrumentRepository.findById(data.instrumentId))) {
        throw notFound('Instrumento não encontrado');
      }
      if (data.lessonId) {
        const lesson = await lessonRepository.findById(data.lessonId);
        if (!lesson) throw notFound('Aula não encontrada');
        if (actor.role === 'PROFESSOR' && lesson.teacherId !== actor.id)
          throw forbidden('Esta aula pertence a outro professor');
        if (!data.instrumentId) data = { ...data, instrumentId: lesson.instrumentId };
      }
      if (!data.instrumentId && !data.lessonId)
        throw unprocessable('Informe instrumentId ou lessonId');
      return materialRepository.create({ ...data, authorId: actor.id });
    },

    async remove(actor, id) {
      const m = await materialRepository.findById(id);
      if (!m) throw notFound('Material não encontrado');
      if (actor.role !== 'ADMIN' && m.authorId !== actor.id) throw forbidden();
      await materialRepository.remove(id);
    },
  };
}
