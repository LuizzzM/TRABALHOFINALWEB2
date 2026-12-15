import { badRequest, conflict, forbidden, notFound, unprocessable } from '../utils/AppError.js';
import { listMaybePaged } from '../utils/pagination.js';

// ATIVA <-> SUSPENSA; qualquer uma -> ENCERRADA (estado final, preserva o histórico).
const TRANSITIONS = {
  ATIVA: ['SUSPENSA', 'ENCERRADA'],
  SUSPENSA: ['ATIVA', 'ENCERRADA'],
  ENCERRADA: [],
};

export function createEnrollmentService({
  enrollmentRepository,
  userRepository,
  instrumentRepository,
  audit,
}) {
  const mustFind = async (id) => {
    const row = await enrollmentRepository.findById(id);
    if (!row) throw notFound('Matrícula não encontrada');
    return row;
  };
  const canSee = (actor, e) =>
    actor.role === 'ADMIN' || e.studentId === actor.id || e.teacherId === actor.id;

  return {
    async list(actor, query = {}) {
      const { page: _p, limit: _l, sortBy: _s, sortOrder: _o, ...filters } = query;
      const scope =
        actor.role === 'ALUNO'
          ? { studentId: actor.id }
          : actor.role === 'PROFESSOR'
            ? { teacherId: actor.id }
            : {};
      // O escopo vem por último: filtros da query não contornam o controle de acesso.
      return listMaybePaged(enrollmentRepository, { ...filters, ...scope }, query, { id: 'desc' });
    },

    async getById(actor, id) {
      const e = await mustFind(id);
      if (!canSee(actor, e)) throw forbidden();
      return e;
    },

    async create(actor, data) {
      const [student, teacher, instrument] = await Promise.all([
        userRepository.findById(data.studentId),
        userRepository.findById(data.teacherId),
        instrumentRepository.findById(data.instrumentId),
      ]);
      if (!student || student.role !== 'ALUNO')
        throw unprocessable('studentId deve ser de um aluno');
      if (!teacher || teacher.role !== 'PROFESSOR')
        throw unprocessable('teacherId deve ser de um professor');
      if (!instrument) throw notFound('Instrumento não encontrado');
      if (student.active === false || teacher.active === false)
        throw unprocessable('Usuário desativado não pode ser matriculado');
      if (await enrollmentRepository.findOpen(data)) {
        throw conflict(
          'Já existe matrícula ativa ou suspensa deste aluno com este professor e instrumento',
        );
      }
      const created = await enrollmentRepository.create(data);
      await audit?.record(actor, 'enrollment.create', 'Enrollment', created.id);
      return created;
    },

    async update(actor, id, data) {
      const current = await mustFind(id);
      if (current.status === 'ENCERRADA')
        throw conflict('Matrícula encerrada não pode ser alterada (histórico preservado)');
      const patch = { ...(data.notes !== undefined && { notes: data.notes }) };
      if (data.status && data.status !== current.status) {
        if (!TRANSITIONS[current.status].includes(data.status)) {
          throw badRequest(`Transição inválida: ${current.status} → ${data.status}`);
        }
        patch.status = data.status;
        if (data.status === 'ENCERRADA') patch.endedAt = new Date();
      }
      const updated = await enrollmentRepository.update(id, patch);
      if (patch.status)
        await audit?.record(actor, `enrollment.${patch.status.toLowerCase()}`, 'Enrollment', id);
      return updated;
    },
  };
}
