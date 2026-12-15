# Perguntas prováveis do professor — com respostas baseadas no código

1. **Por que essa arquitetura?** Separa responsabilidades: rota→validação→controller→service→repository→Prisma. A regra de negócio fica só no service, o que permite testá-la sem HTTP nem banco.
2. **Qual a responsabilidade dos repositories?** Ser o único acesso ao banco e traduzir erros (ex.: violação de unicidade vira 409). Services nunca importam Prisma.
3. **Por que injeção de dependências?** `createApp` recebe repositórios, relógio, logger e health check. Nos testes entram repositórios em memória e um relógio fixo.
4. **Como garante que duas aulas não ocupem o mesmo horário?** Consulta prévia no service (mensagem clara) **e** índices únicos parciais no PostgreSQL (professor+data+hora e aluno+data+hora para aulas AGENDADA).
5. **Como trata condição de corrida?** O índice do banco é a garantia: se duas requisições passam da consulta juntas, a segunda falha com `P2002`, que o repository converte em 409. Teste: 10 simultâneas → 1 sucesso, 9 conflitos (PostgreSQL real).
6. **Como funciona a autenticação?** Login devolve JWT (HS256, expiração configurável). O middleware verifica a assinatura e **recarrega o usuário do banco**; o papel do token não é confiável.
7. **Autenticação × autorização?** Autenticação: quem é você (JWT). Autorização: o que pode fazer (`authorize(perfis)` na rota + checagem de propriedade no service).
8. **Como o Prisma ajuda?** Modelo declarativo, migrations versionadas, consultas parametrizadas e client tipado. Constraints que ele não expressa (índices parciais, CHECK) estão em SQL nas migrations.
9. **Como o banco garante integridade?** FKs (`RESTRICT` no histórico), unicidade, índices parciais, CHECK (nota 1–5, dia da semana 0–6, janela início<fim) e enums.
10. **Por que Zod?** Valida e tipa a entrada na borda; descarta campos desconhecidos (evita *mass assignment*); mensagens consistentes (400).
11. **Como trata erros internos?** `errorHandler` devolve `{ error: "Erro interno do servidor" }` (500) sem stack; o detalhe vai para o log com o id da requisição. Erros esperados do Prisma viram 409/404.
12. **Teste unitário × integração?** Unitários/API usam memória (rápidos, determinísticos). Integração usa PostgreSQL real para provar constraints, migrations e concorrência.
13. **Por que repositórios em memória?** Velocidade e determinismo (e relógio injetado). Limitação: não reproduzem índices, FKs nem concorrência — por isso há integração.
14. **Como o Swagger foi implementado?** `docs/openapi.js` (OpenAPI 3) servido por `swagger-ui-express` em `/api/docs`, com Bearer JWT. Um teste compara as rotas reais do Express com a especificação.
15. **Como funciona o CI?** GitHub Actions: Node 22, `npm ci`, Prisma generate, lint, formatação, migrations em PostgreSQL de serviço, testes + cobertura, integração e build. *(Não executei no GitHub; validei os comandos localmente.)*
16. **Como protege dados pessoais?** `passwordHash` nunca sai (teste em vários endpoints); listagens por perfil; professor só vê alunos ativos; logs sem token/senha; auditoria sem dados pessoais.
17. **Como foi o deploy?** Configurado para Vercel + Neon + Blob (alternativas: Render e Docker). Migrations manuais, nunca no build. *(Diga a situação real do seu deploy no dia.)*
18. **Como funciona a paginação?** `page`/`limit` (máx. 100), `sortBy`/`sortOrder` com lista permitida, `search`, filtros. Sem `page/limit` devolve array (contrato antigo); com eles, `{ data, pagination }`.
19. **Maior desafio técnico?** Garantir o conflito de horário sob concorrência e preservar o histórico ao excluir usuários, sem quebrar o que já existia.
20. **Limitações atuais?** Aula de duração fixa (1 h), sem recuperação de senha, token em `localStorage`, rate limit por instância em serverless, testes visuais só em jsdom.
21. **Por que desativar em vez de excluir usuário?** Aulas, matrículas e evolução são histórico acadêmico. FKs `RESTRICT` impedem apagar; o service desativa e responde 200 `{ deactivated: true }`.
22. **Como evita elevação de privilégio?** Cadastro público sempre cria ALUNO; só ADMIN altera perfil; ninguém altera o próprio; token forjado com role ADMIN é ignorado (papel vem do banco).
23. **Como trata o fuso horário?** `SCHOOL_TIMEZONE` (padrão America/Sao_Paulo). `utils/clock.js` converte com `Intl`; nunca decide data local com `toISOString()`. Testes na virada do dia.
24. **Como a disponibilidade afeta agendamentos?** Sem janelas, vale a grade 08:00–18:00 (compatibilidade). Com janelas, só horários dentro de janela ativa e fora de bloqueios. Mudar a disponibilidade não cancela aulas existentes.
25. **E a matrícula?** Aluno que já tem matrícula só agenda com professor+instrumento de uma matrícula ATIVA; aluno sem nenhuma segue agendando (compatibilidade com cadastros antigos).
26. **Quais são os estados da aula?** AGENDADA → CONCLUIDA/FALTA (só depois do horário), CANCELADA. Estados finais não voltam, nem para ADMIN.
27. **Como são calculados os indicadores?** Presença = concluídas ÷ (concluídas + faltas); cancelamento = canceladas ÷ total; sem dados, `null`. A resposta inclui as fórmulas.
28. **Como protege o upload?** Tipo declarado + assinatura real do arquivo, 2 MB, nome gerado, remoção em caso de rejeição, Blob em produção.
29. **O que é a auditoria?** Tabela `AuditLog` (quem, o quê, qual recurso, quando) escrita só pelo back-end; a API apenas lê (ADMIN). Falha na auditoria não derruba a operação.
30. **Como evita XSS?** Saída escapada no front, CSP restritiva, sem HTML do usuário. Limitação: as páginas usam `onclick`, então a CSP ainda permite *inline*.
31. **Por que 409 e 422?** 409: conflito de estado/recurso (horário ocupado, duplicidade, transição inválida). 422: regra de negócio violada (passado, indisponível, antes do horário).
32. **Como evita expor erros do banco?** Readiness devolve só `ready`/`unavailable`; erros do Prisma são traduzidos; nada de connection string ou mensagem interna na resposta.
33. **Como testou o front-end?** Páginas reais carregadas em jsdom conversando com a API real (Express + memória): conferem o que aparece e o que é gravado. Não substitui teste em navegador real.
34. **Onde está a prova de que funciona de ponta a ponta?** Servidor real em PostgreSQL migrado e populado + coleção Bruno com 88 verificações, e os 17 testes de integração.
