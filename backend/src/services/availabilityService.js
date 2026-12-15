import { conflict, forbidden, notFound, unprocessable } from '../utils/AppError.js';
import { windowsOverlap } from '../utils/availability.js';
import { localDateTime } from '../utils/clock.js';

export function createAvailabilityService({
  availabilityRepository,
  userRepository,
  now = () => new Date(),
  timeZone,
  audit,
}) {
  const mustFind = async (id) => {
    const row = await availabilityRepository.findById(id);
    if (!row) throw notFound('Disponibilidade não encontrada');
    return row;
  };
  const canManage = (actor, teacherId) => actor.role === 'ADMIN' || actor.id === teacherId;

  const ensureNoOverlap = async (candidate, excludeId) => {
    const others = await availabilityRepository.listByTeacher(candidate.teacherId);
    const clash = others.find(
      (o) => o.id !== excludeId && o.active && candidate.active && windowsOverlap(candidate, o),
    );
    if (clash) throw conflict('Esta janela se sobrepõe a outra já cadastrada para o mesmo dia');
  };

  return {
    async list(actor, { teacherId } = {}) {
      const target = actor.role === 'PROFESSOR' ? actor.id : teacherId;
      if (!target) throw unprocessable('Informe o professor (teacherId)');
      if (!canManage(actor, target)) throw forbidden();
      return availabilityRepository.listByTeacher(target);
    },

    async create(actor, data) {
      const teacherId = actor.role === 'PROFESSOR' ? actor.id : data.teacherId;
      if (!teacherId) throw unprocessable('Informe o professor (teacherId)');
      if (actor.role === 'PROFESSOR' && data.teacherId && data.teacherId !== actor.id)
        throw forbidden();
      const teacher = await userRepository.findById(teacherId);
      if (!teacher || teacher.role !== 'PROFESSOR') throw notFound('Professor não encontrado');
      // Disponibilidade em data passada nunca seria agendável.
      if (data.date && data.date < localDateTime(now(), timeZone).date) {
        throw unprocessable('Não é possível cadastrar disponibilidade em data passada');
      }
      const row = {
        teacherId,
        weekday: data.weekday ?? null,
        date: data.date ?? null,
        startTime: data.startTime,
        endTime: data.endTime,
        available: data.available,
        active: data.active,
      };
      await ensureNoOverlap(row);
      return availabilityRepository.create(row);
    },

    async update(actor, id, data) {
      const row = await mustFind(id);
      if (!canManage(actor, row.teacherId)) throw forbidden();
      const next = { ...row, ...data };
      if (next.startTime >= next.endTime)
        throw unprocessable('startTime deve ser anterior a endTime');
      await ensureNoOverlap(next, id);
      return availabilityRepository.update(id, data);
    },

    // Remover uma janela não cancela nem altera aulas já agendadas.
    async remove(actor, id) {
      const row = await mustFind(id);
      if (!canManage(actor, row.teacherId)) throw forbidden();
      await availabilityRepository.remove(id);
      if (actor.role === 'ADMIN')
        await audit?.record(actor, 'availability.delete', 'TeacherAvailability', id);
    },
  };
}
