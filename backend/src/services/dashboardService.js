import { localDateTime } from '../utils/clock.js';

// Fórmulas dos indicadores (sempre devolvidas na resposta, para a apresentação e o Swagger).
export const FORMULAS = {
  presenceRate:
    'aulas concluídas / (aulas concluídas + faltas) × 100; null quando não há aulas concluídas nem faltas',
  cancellationRate: 'aulas canceladas / total de aulas do período × 100; null quando não há aulas',
  averageRating:
    'média das avaliações (1 a 5) dos registros pedagógicos; null quando não há avaliações',
  lessonsByMonth: 'quantidade de aulas CONCLUÍDAS por mês (AAAA-MM)',
  studentsByInstrument: 'alunos distintos com matrícula ATIVA por instrumento',
};

// Percentual com 1 casa decimal; divisão por zero vira null (nunca NaN nem número inventado).
export const pct = (num, den) => (den === 0 ? null : Math.round((num / den) * 1000) / 10);

const lessonCounts = (c) => ({
  agendadas: c.AGENDADA,
  concluidas: c.CONCLUIDA,
  canceladas: c.CANCELADA,
  faltas: c.FALTA,
  total: c.AGENDADA + c.CONCLUIDA + c.CANCELADA + c.FALTA,
});
const indicators = (c) => ({
  presenceRate: pct(c.CONCLUIDA, c.CONCLUIDA + c.FALTA),
  cancellationRate: pct(c.CANCELADA, c.AGENDADA + c.CONCLUIDA + c.CANCELADA + c.FALTA),
});

export function createDashboardService({ dashboardRepository, now = () => new Date(), timeZone }) {
  return {
    async summary(actor, { startDate, endDate } = {}) {
      const { date: today, time: nowTime } = localDateTime(now(), timeZone);

      if (actor.role === 'ADMIN') {
        const r = await dashboardRepository.adminSummary({ startDate, endDate });
        return {
          role: 'ADMIN',
          period: { startDate: startDate ?? null, endDate: endDate ?? null },
          totals: {
            activeStudents: r.students,
            teachers: r.teachers,
            instruments: r.instruments,
            activeEnrollments: r.activeEnrollments,
          },
          lessons: lessonCounts(r.statusCounts),
          indicators: indicators(r.statusCounts),
          studentsByInstrument: r.studentsByInstrument,
          lessonsByMonth: r.lessonsByMonth,
          topTeachers: r.topTeachers,
          formulas: FORMULAS,
        };
      }

      if (actor.role === 'PROFESSOR') {
        const r = await dashboardRepository.teacherSummary(actor.id, { today, nowTime });
        return {
          role: 'PROFESSOR',
          lessons: lessonCounts(r.statusCounts),
          indicators: {
            ...indicators(r.statusCounts),
            averageRating: r.averageRating === null ? null : Math.round(r.averageRating * 10) / 10,
          },
          upcomingLessons: r.upcoming,
          lessonHistory: r.history,
          students: r.students,
          availability: r.availability,
          progressRecords: r.progressCount,
          formulas: FORMULAS,
        };
      }

      const r = await dashboardRepository.studentSummary(actor.id, { today, nowTime });
      return {
        role: 'ALUNO',
        lessons: lessonCounts(r.statusCounts),
        indicators: indicators(r.statusCounts),
        upcomingLessons: r.upcoming,
        lessonHistory: r.history,
        teachers: r.teachers,
        instruments: r.instruments,
        enrollments: r.enrollments,
        progress: r.progress,
        // Feedbacks e atividades vêm dos registros pedagógicos mais recentes.
        recommendedActivities: r.progress
          .filter((p) => p.recommendedActivities)
          .map((p) => ({
            progressId: p.id,
            text: p.recommendedActivities,
            createdAt: p.createdAt,
          })),
        formulas: FORMULAS,
      };
    },
  };
}
