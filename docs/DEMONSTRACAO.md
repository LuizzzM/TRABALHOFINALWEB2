# Roteiro de demonstração (6 min) — Bruno

## Preparação (antes de apresentar)
1. Banco migrado e populado: `npm run db:migrate` e `SEED_PASSWORD="<senha>" npm run db:seed`.
2. Servidor no ar (`npm run dev` ou o deploy). Abra `/api/docs` e `/api/health/ready` para conferir.
3. No Bruno: *Open Collection* → `docs/bruno/TomMusic`. Escolha o ambiente **Local** (ou **Publicado**, depois de ajustar `baseUrl`) e preencha as três senhas (variáveis secretas).
4. Rode **uma vez** a pasta `01-Autenticacao` para guardar os tokens.
5. Tenha o navegador logado como admin, professor e aluno em abas separadas (opcional).

## Sequência (6 min)
| Tempo | Cenário | O que mostrar no Bruno | Resultado esperado |
|---|---|---|---|
| 0:30 | Saúde | `00-Saude` (liveness e readiness) | 200 / `ready` (banco responde) |
| 1:30 | **Administrador** | `02-Administrador`: indicadores, alunos paginados, instrumentos, matrícula, auditoria | Números reais do banco; matrícula 201 (ou 409 se já existe); auditoria lista a operação |
| 1:15 | **Professor** | `03-Professor`: painel, janela de disponibilidade, evolução, material | 201; painel com presença e média |
| 1:15 | **Aluno** | `04-Aluno`: horários livres → agendar (201) → painel → cancelar | Horários respeitam a disponibilidade |
| 1:30 | **Segurança e consistência** | `05-Seguranca-e-consistencia` | 401 sem token · 403 aluno em `/users` · **409 mesmo horário** · 400 dados inválidos · 422 passado e conclusão antecipada · 400 `limit=101` · 403 auditoria |

Fechamento (opcional, 15 s): mostre o terminal com `npm test` (184 testes) ou o relatório `coverage/index.html`.

Se quiser mostrar o site: faça login em `login.html` com os mesmos usuários e abra o painel de cada perfil.

## Plano de contingência
- **Sem internet/deploy fora do ar:** use o ambiente **Local** (servidor e banco na sua máquina) — a demonstração inteira funciona offline.
- **Banco local indisponível:** `docker compose up` (se tiver Docker) ou mostre os testes: `npm test` roda sem banco; `npm run test:integration` usa PostgreSQL local de testes.
- **Bruno com problema:** use o Swagger (`/api/docs`) com *Authorize*, ou `curl` (exemplos no README).
- **Último recurso:** slides com prints dos resultados (tire os prints antes, a partir de uma execução real).
