# Modelo conceitual do banco de dados — Tom Music

> A apresentação exige **somente o modelo conceitual**: entidades, relacionamentos, cardinalidades e significado. Chaves, tipos e índices (modelo lógico/físico) estão em `backend/prisma/schema.prisma` e **não** fazem parte deste diagrama.

Versão visual exportável: [modelo-conceitual.svg](modelo-conceitual.svg). Versão editável (Mermaid):

```mermaid
erDiagram
    USUARIO ||--o{ AULA : "ministra (professor)"
    USUARIO ||--o{ AULA : "assiste (aluno)"
    INSTRUMENTO ||--o{ AULA : "é tema de"
    USUARIO }o--o{ USUARIO : "MATRICULA: aluno x professor"
    MATRICULA }o--|| INSTRUMENTO : "para"
    USUARIO ||--o{ MATRICULA : "aluno matriculado"
    USUARIO ||--o{ MATRICULA : "professor responsável"
    USUARIO ||--o{ DISPONIBILIDADE : "define (professor)"
    AULA |o--o| EVOLUCAO : "gera"
    USUARIO ||--o{ EVOLUCAO : "registra (professor)"
    USUARIO ||--o{ EVOLUCAO : "é avaliado (aluno)"
    INSTRUMENTO ||--o{ EVOLUCAO : "refere-se a"
    USUARIO ||--o{ MATERIAL : "publica"
    INSTRUMENTO |o--o{ MATERIAL : "apoia"
    AULA |o--o{ MATERIAL : "apoia"
    USUARIO |o--o{ AUDITORIA : "realiza"
```

## Entidades

| Entidade | Significado |
|---|---|
| **Usuário** | Pessoa do sistema com um perfil: aluno, professor ou administrador |
| **Instrumento** | Instrumento ensinado pela escola |
| **Aula** | Encontro de um professor com um aluno sobre um instrumento, em data e hora, com um estado |
| **Matrícula** | Vínculo formal aluno–professor–instrumento (entidade associativa; histórico) |
| **Disponibilidade** | Janela em que o professor atende (semanal ou numa data) ou bloqueio |
| **Evolução** | Registro pedagógico do professor sobre o aluno (conteúdo, feedback, nota, atividades) |
| **Material** | Link didático associado a um instrumento ou aula |
| **Auditoria** | Registro de operação sensível feita por um usuário |

## Relacionamentos e cardinalidades

| Relacionamento | Cardinalidade | Significado |
|---|---|---|
| Professor **ministra** Aula | 1 : N | Um professor ministra várias aulas; cada aula tem um professor |
| Aluno **assiste** Aula | 1 : N | Um aluno assiste a várias aulas; cada aula tem um aluno |
| Instrumento **é tema de** Aula | 1 : N | Cada aula trata de um instrumento |
| Aluno–Professor–Instrumento **via Matrícula** | N : M | Um aluno pode estudar com vários professores/instrumentos e vice-versa; a matrícula guarda situação e histórico |
| Professor **define** Disponibilidade | 1 : N | Um professor tem várias janelas; sem janelas vale a grade padrão |
| Aula **gera** Evolução | 0..1 : 1 | Uma aula concluída tem no máximo um registro de evolução |
| Professor **registra** / Aluno **é avaliado em** Evolução | 1 : N | Cada registro tem um professor autor e um aluno |
| Usuário **publica** Material | 1 : N | Autor do material |
| Instrumento/Aula **apoia** Material | 0..1 : N | Material pode ser ligado a um instrumento e/ou aula |
| Usuário **realiza** Auditoria | 0..1 : N | Quem executou a operação (preservada mesmo se o usuário deixar de existir) |

## Decisões de modelagem

1. **Um único tipo "Usuário" com perfil**, em vez de três entidades: aluno, professor e admin compartilham dados de acesso; as regras diferem por perfil, não por estrutura.
2. **Histórico acima de limpeza:** aulas, matrículas e evolução usam exclusão *restrita*; usuário com histórico é **desativado** (exclusão lógica). Evolução nunca é apagada.
3. **Matrícula como entidade associativa** (e não só uma tabela de junção): tem situação (ATIVA/SUSPENSA/ENCERRADA), data de encerramento e observações. Uma matrícula não encerrada por trio aluno–professor–instrumento (regra garantida no banco).
4. **Disponibilidade opcional e compatível:** professores antigos não recebem registros; a ausência de janelas mantém o comportamento anterior. Bloqueios são janelas com `available = false`.
5. **Evolução não duplica dados:** quando ligada a uma aula, aluno, professor e instrumento vêm da própria aula.
6. **Conflitos de horário no banco:** índices únicos parciais (professor+data+hora e aluno+data+hora, apenas aulas AGENDADA) — aulas canceladas/concluídas/faltas não bloqueiam horários.
7. **Auditoria enxuta:** só quem, o quê, em qual recurso e quando; sem dados pessoais.
8. **Sem duração variável:** a aula ocupa uma hora fixa; durações diferentes exigiriam proteção por intervalo (trabalho futuro).
