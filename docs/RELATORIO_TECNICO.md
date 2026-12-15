# Relatório técnico final

## Resumo executivo
**Estado original:** Express + Prisma + PostgreSQL com 3 entidades, 21 endpoints de negócio, 47 testes (6 arquivos). Problemas relevantes: senha real do banco em arquivo de exemplo e `.gitignore` insuficiente; condição de corrida e comparação de data em UTC nos agendamentos; sem máquina de estados; exclusão em cascata apagava histórico; CI e `render.yaml` quebrados; front com dados simulados (JSONPlaceholder, `Math.random`), contadores sobrescritos por números fixos e formulários que só fingiam salvar.
**Situação final:** 8 entidades, 39 endpoints de negócio + 2 de health, 184 testes + 17 de integração, cobertura medida, CI e Docker configurados, Swagger conferido por teste, documentação e coleção Bruno. Pendências estão em `AVALIACAO_E_NOTA.md`.

## Antes e depois
| Indicador | Antes | Depois |
|---|---|---|
| Testes | 47 (6 arquivos), todos passando | 184 (18 arquivos) + 17 com PostgreSQL real |
| Cobertura | não medida | 95,27 % instruções · 89,48 % ramos · 95,55 % funções · 97,53 % linhas (exclui `server.js` e repositories Prisma) |
| Endpoints | 21 de negócio | 39 de negócio + 2 de health |
| Entidades | 3 | 8 (+ disponibilidade, matrícula, evolução, material, auditoria) |
| Migrations | 1 | 4 (testadas em banco vazio e populado) |
| Documentação | sem README completo; Swagger parcial | README, Swagger completo com teste rota×spec, 10 documentos em `docs/`, coleção Bruno |
| Segurança | segredo exposto; CSP/CORS abertos; stack trace vazando em falha de boot | segredo removido (rotação sua); CSP, CORS restrito, rate limit, logs redigidos, upload por assinatura, auditoria |
| CI/CD | quebrado (diretório e Node incompatíveis) | Node 22, PostgreSQL de serviço, lint, testes, cobertura, integração, build |

## Principais correções
| Problema | Severidade | Solução | Evidência |
|---|---|---|---|
| Segredo real em `.env.example` | Crítica | Placeholder; `.gitignore`; validação de ambiente | revisão + `env.test.js` |
| Corrida em agendamentos | Crítica | Índices únicos parciais + tradução P2002→409 | 10 simultâneas: 1×201, 9×409 (PostgreSQL) |
| Data/hora em UTC | Alta | `utils/clock.js` + `SCHOOL_TIMEZONE` | `lessonRules.test.js` (meia-noite) |
| Estados sem regra | Alta | Máquina de estados + FALTA | tabela no README + testes |
| Cascata apagava histórico | Alta | FKs RESTRICT + desativação | `lessonRules`, integração |
| Dados simulados no front | Alta | Telas reais por perfil; remoção de `Math.random`/JSONPlaceholder | `frontend.test.js` |
| Contadores sobrescritos no painel do professor | Alta | Script inline removido | `frontend.test.js` |
| `BADGE` sem FALTA quebrava painéis | Média | `statusBadge` único | `frontend.test.js` |
| CI/render.yaml inválidos | Alta | Reescritos | execução local dos comandos |

## Decisões e compatibilidade
Paginação opcional (sem `page/limit` o array original continua); regra de matrícula só para quem já tem matrícula; disponibilidade padrão para professores sem janelas; `DELETE /users/:id` pode responder 200 (desativado) em vez de 204; estado `SOLICITADA` não criado.

## Ações que dependem de você
Rotacionar credenciais; criar repositório público; aplicar migrations no Neon (baseline se o banco veio de `db push`); configurar variáveis na Vercel; publicar e testar; ler a proposta oficial e ajustar a matriz; ensaiar a demonstração.
