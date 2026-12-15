# Roteiro de apresentação — 19 minutos (1 de margem)

| Etapa | Tempo | Slides |
|---|---:|---|
| Introdução | 1 min | 1 |
| Problema, objetivo e justificativa | 2 min | 2–4 |
| Modelo conceitual | 2 min | 5 |
| Arquitetura | 3 min | 6–7 |
| Testes e qualidade | 3 min | 8–9 |
| Demonstração prática (Bruno) | 6 min | 10 |
| Conclusão | 2 min | 11–12 |
| **Total** | **19 min** | |

> Fale com as suas palavras; o texto abaixo é um guia. Só afirme o que a demonstração e o código mostram.

**1. Capa (1 min)** — *Tom Music: plataforma de gestão acadêmica e acompanhamento pedagógico para escolas de música.* "Bom dia. Eu sou o Renan e vou apresentar o back-end do Tom Music, o sistema que centraliza agenda, matrículas e evolução dos alunos de uma escola de música. Vou mostrar o problema, o banco, a arquitetura, como testei e, no final, funcionando."

**2. Problema (0:40)** — "Escolas pequenas controlam aula em planilha e mensagem. O resultado é professor com duas aulas no mesmo horário, aluno marcando fora da disponibilidade, nenhum histórico do que foi ensinado e nenhum indicador de frequência. Eu não fiz pesquisa de mercado; esses são os problemas que o sistema resolve tecnicamente."

**3. Objetivo e justificativa (0:80)** — "O objetivo é uma API que garanta essas regras. A justificativa é técnica: regra crítica não pode depender do front-end nem de uma consulta antes do INSERT, porque duas requisições simultâneas passam pela consulta juntas. Por isso o conflito é barrado no banco."

**4. Funcionalidades (incluído acima)** — Autenticação por perfil (aluno, professor, admin), aulas com máquina de estados, disponibilidade do professor, matrículas, evolução pedagógica, dashboard com indicadores reais, materiais e auditoria.

**5. Modelo conceitual (2 min)** — Mostre `modelo-conceitual.png`. "Oito entidades. O usuário tem um perfil. Professor ministra e aluno assiste várias aulas, e cada aula é de um instrumento. A matrícula liga aluno, professor e instrumento, e guarda o histórico. A disponibilidade pertence ao professor. A evolução nasce de uma aula concluída. Material e auditoria completam. Só apresento o conceitual: sem tipos nem chaves." Decisão de destaque: histórico não é apagado, usuário com histórico é desativado.

**6. Arquitetura (1:30)** — Mostre o diagrama de camadas. "Rotas, validação com Zod, controllers, services, repositories, Prisma e PostgreSQL. Regra de negócio só no service. Repositório é o único que fala com o banco."

**7. Decisões técnicas (1:30)** — "Injeção de dependências: nos testes troco o Prisma por repositório em memória e injeto o relógio, para testar fuso e meia-noite. Zod valida e descarta campos extras. JWT com papel lido do banco. Prisma com migrations versionadas. Pino para log estruturado sem token. Helmet e CSP."

**8. Segurança e regras (1:30)** — "Controle por perfil e por dono do recurso. Estados finais não voltam. Aula futura não conclui. Fuso de Brasília, não UTC. Não existe exclusão que apague histórico. Upload valida o conteúdo do arquivo, não só o tipo."

**9. Testes e cobertura (1:30)** — "São 184 testes automatizados e 17 contra PostgreSQL real, inclusive 10 requisições simultâneas disputando um horário: uma passa e nove recebem 409. A cobertura medida é de 95% das instruções, 89% dos ramos; os repositórios Prisma ficam de fora desse número porque são validados nos testes de integração. Também testei as telas em jsdom e rodei a coleção do Bruno: 88 verificações."

**10. Demonstração (6 min)** — siga `DEMONSTRACAO.md`.

**11. Desafios (1 min)** — Corrida no agendamento; fuso horário; preservar histórico; manter compatibilidade com o que já existia; remover dados simulados do front.

**12. Trabalhos futuros e conclusão (1 min)** — "Recuperação de senha por e-mail, módulo financeiro, notificações, duração variável de aula, testes em navegador real. O projeto continua como base para uma escola real. Obrigado."
