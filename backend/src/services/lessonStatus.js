// Máquina de estados das aulas. Só AGENDADA pode mudar de estado; os demais são finais
// (preserva o histórico). Não existe SOLICITADA: o agendamento é direto, como já era.
//
// | Atual    | Novo      | Perfil                         | Condição                          |
// |----------|-----------|--------------------------------|-----------------------------------|
// | AGENDADA | CONCLUIDA | PROFESSOR da aula, ADMIN       | horário da aula já começou        |
// | AGENDADA | FALTA     | PROFESSOR da aula, ADMIN       | horário da aula já começou        |
// | AGENDADA | CANCELADA | ALUNO da aula, PROFESSOR, ADMIN| sempre (enquanto AGENDADA)        |
export const TRANSITIONS = {
  AGENDADA: {
    CONCLUIDA: { roles: ['PROFESSOR', 'ADMIN'], requiresStarted: true },
    FALTA: { roles: ['PROFESSOR', 'ADMIN'], requiresStarted: true },
    CANCELADA: { roles: ['ALUNO', 'PROFESSOR', 'ADMIN'], requiresStarted: false },
  },
  CONCLUIDA: {},
  CANCELADA: {},
  FALTA: {},
};
