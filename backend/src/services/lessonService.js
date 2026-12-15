import { badRequest, conflict, forbidden, notFound, unprocessable } from '../utils/AppError.js';
import { SLOTS } from '../validators/schemas.js';
import { isPastLocal } from '../utils/clock.js';
import { computeAllowedTimes } from '../utils/availability.js';
import { listMaybePaged } from '../utils/pagination.js';
import { TRANSITIONS } from './lessonStatus.js';

export function createLessonService({
  lessonRepository,
  userRepository,
  instrumentRepository,
  availabilityRepository, // opcional: sem ele vale a grade padrão de horários
  enrollmentRepository, // opcional: regra de matrícula (ver create)
  audit, // opcional: auditoria de alterações administrativas
  now = () => new Date(), // injetável para facilitar testes
  timeZone, // fuso da escola (padrão America/Sao_Paulo)
}) {
  // Compara no horário local da escola, não em UTC.
  const isPast = (date, time) => isPastLocal(date, time, now(), timeZone);

  const mustFind = async (id) => {
    const lesson = await lessonRepository.findById(id);
    if (!lesson) throw notFound('Aula não encontrada');
    return lesson;
  };

  // Horários em que o professor atende (disponibilidade cadastrada ou grade padrão).
  const allowedTimes = async (teacherId, date) => {
    const windows = availabilityRepository
      ? await availabilityRepository.listByTeacher(teacherId)
      : [];
    return computeAllowedTimes({ windows, date, slots: SLOTS });
  };
  const ensureAvailable = async (teacherId, date, time) => {
    if (!(await allowedTimes(teacherId, date)).has(time)) {
      throw unprocessable('O professor não atende nesse dia/horário');
    }
  };

  const isParticipant = (actor, lesson) =>
    actor.role === 'ADMIN' || lesson.studentId === actor.id || lesson.teacherId === actor.id;

  const ensureNoConflict = async ({ teacherId, studentId, date, time, excludeId }) => {
    const found = await lessonRepository.findConflict({
      teacherId,
      studentId,
      date,
      time,
      excludeId,
    });
    if (found) {
      throw conflict(
        found.teacherId === teacherId
          ? 'O professor já tem uma aula nesse horário'
          : 'O aluno já tem uma aula nesse horário',
      );
    }
  };

  return {
    list(actor, query = {}) {
      const { page: _p, limit: _l, sortBy: _s, sortOrder: _o, ...filters } = query;
      const scope =
        actor.role === 'ALUNO'
          ? { studentId: actor.id }
          : actor.role === 'PROFESSOR'
            ? { teacherId: actor.id }
            : {};
      // O escopo vem por último: nenhum filtro da query consegue contorná-lo.
      return listMaybePaged(lessonRepository, { ...filters, ...scope }, query);
    },

    async availability({ teacherId, date }) {
      const teacher = await userRepository.findById(teacherId);
      if (!teacher || teacher.role !== 'PROFESSOR') throw notFound('Professor não encontrado');
      const taken = new Set(await lessonRepository.takenTimes({ teacherId, date }));
      const allowed = await allowedTimes(teacherId, date);
      return SLOTS.map((time) => ({
        time,
        available: allowed.has(time) && !taken.has(time) && !isPast(date, time),
      }));
    },

    async getById(actor, id) {
      const lesson = await mustFind(id);
      if (!isParticipant(actor, lesson)) throw forbidden();
      return lesson;
    },

    async create(actor, data) {
      let { teacherId, studentId } = data;
      if (actor.role === 'ALUNO') studentId = actor.id;
      if (actor.role === 'PROFESSOR') teacherId = actor.id;
      if (!teacherId) throw badRequest('Informe o professor (teacherId)');
      if (!studentId) throw badRequest('Informe o aluno (studentId)');

      const [teacher, student, instrument] = await Promise.all([
        userRepository.findById(teacherId),
        userRepository.findById(studentId),
        instrumentRepository.findById(data.instrumentId),
      ]);
      if (!teacher || teacher.role !== 'PROFESSOR') throw notFound('Professor não encontrado');
      if (!student || student.role !== 'ALUNO') throw notFound('Aluno não encontrado');
      if (teacher.active === false || student.active === false) {
        throw unprocessable('Usuário desativado não pode ter aulas agendadas');
      }
      if (!instrument) throw notFound('Instrumento não encontrado');

      if (isPast(data.date, data.time)) {
        throw unprocessable('Não é possível agendar aulas no passado');
      }
      await ensureAvailable(teacherId, data.date, data.time);

      // Matrícula: aluno que já possui matrículas só agenda com um vínculo ATIVO (professor +
      // instrumento). Alunos sem nenhuma matrícula (cadastros anteriores) seguem como antes.
      if (enrollmentRepository) {
        const mine = await enrollmentRepository.listForStudent(studentId);
        const ok = mine.some(
          (e) =>
            e.status === 'ATIVA' &&
            e.teacherId === teacherId &&
            e.instrumentId === data.instrumentId,
        );
        if (mine.length > 0 && !ok) {
          throw unprocessable(
            'O aluno não possui matrícula ativa com este professor e instrumento',
          );
        }
      }
      await ensureNoConflict({ teacherId, studentId, date: data.date, time: data.time });

      return lessonRepository.create({
        date: data.date,
        time: data.time,
        notes: data.notes,
        teacherId,
        studentId,
        instrumentId: data.instrumentId,
      });
    },

    async update(actor, id, data) {
      const lesson = await mustFind(id);
      if (!isParticipant(actor, lesson)) throw forbidden();

      if (actor.role === 'ALUNO') {
        // Aluno só pode cancelar ou editar observações.
        if (data.date || data.time || (data.status && data.status !== 'CANCELADA')) {
          throw forbidden('Alunos só podem cancelar a aula ou editar observações');
        }
      }

      const changesStatus = data.status !== undefined && data.status !== lesson.status;
      const rescheduled =
        (data.date !== undefined && data.date !== lesson.date) ||
        (data.time !== undefined && data.time !== lesson.time);

      // Aulas finalizadas preservam o histórico: nem ADMIN reagenda ou muda o estado.
      // (Observações continuam editáveis apenas por ADMIN.)
      if (lesson.status !== 'AGENDADA') {
        if (changesStatus || rescheduled) {
          throw conflict(
            `Aula ${lesson.status.toLowerCase()} não pode mudar de estado nem ser reagendada`,
          );
        }
        if (actor.role !== 'ADMIN') throw conflict('Apenas aulas agendadas podem ser alteradas');
      }

      if (changesStatus) {
        const rule = TRANSITIONS[lesson.status]?.[data.status];
        if (!rule) throw conflict(`Transição inválida: ${lesson.status} → ${data.status}`);
        if (!rule.roles.includes(actor.role))
          throw forbidden('Seu perfil não pode realizar esta transição');
        if (rule.requiresStarted && !isPast(lesson.date, lesson.time)) {
          throw unprocessable('Só é possível concluir ou marcar falta depois do horário da aula');
        }
      }

      const date = data.date ?? lesson.date;
      const time = data.time ?? lesson.time;
      if (rescheduled) {
        if (isPast(date, time)) throw unprocessable('Não é possível reagendar para o passado');
        await ensureAvailable(lesson.teacherId, date, time);
        await ensureNoConflict({
          teacherId: lesson.teacherId,
          studentId: lesson.studentId,
          date,
          time,
          excludeId: id,
        });
      }
      const updated = await lessonRepository.update(id, data);
      if (actor.role === 'ADMIN') await audit?.record(actor, 'lesson.update', 'Lesson', id);
      return updated;
    },

    async remove(actor, id) {
      await mustFind(id);
      await lessonRepository.remove(id);
      await audit?.record(actor, 'lesson.delete', 'Lesson', id);
    },
  };
}
