# Matriz de rastreabilidade de requisitos

> **Aviso:** a proposta oficial do professor (Notion) estava **inacessível** durante o desenvolvimento. Os IDs `RP-xx` são **provisórios** e derivam dos critérios, entregáveis e estrutura de apresentação informados pelo aluno. Quando a proposta puder ser lida, compare e acrescente o que faltar.

Status: **Atendido** · **Parcial** · **Não verificável** (depende de algo fora do repositório).

## A. Requisitos provisórios (entregáveis e critérios)

| ID | Requisito | Implementação / evidência | Status |
|---|---|---|---|
| RP-01 | Repositório público no GitHub com o back-end | Estrutura pronta; `.gitignore` protege segredos. A criação do repositório é sua | Não verificável |
| RP-02 | README descrevendo como os requisitos foram atendidos | `README.md` + esta matriz | Atendido |
| RP-03 | Link do deploy funcional do back-end | `vercel.json`, `render.yaml`, `Dockerfile`; subida real validada localmente (health, login, Swagger). Nada publicado | Não verificável |
| RP-04 | Credenciais de demonstração fornecidas com segurança | Seed com senha configurável/gerada; nada versionado; Bruno com senhas em variável secreta | Atendido (entrega depende de você) |
| RP-05 | Link da documentação Swagger | `GET /api/docs` (OpenAPI com Bearer JWT, teste rota×spec). Link público só existe após o deploy | Parcial |
| RP-06 | Documentação do trabalho no GitHub | `README.md`, `docs/*` | Atendido |
| RP-07 | Organização e padronização | Camadas, ESLint, Prettier, CI, scripts npm | Atendido |
| RP-08 | Funcionamento e completude | 184 testes + 17 com PostgreSQL real + 88 assertivas Bruno + subida real. Navegador real **não** testado (só jsdom) | Atendido (com ressalva) |
| RP-09 | Relevância | Posicionamento e problemas tratados no README | Atendido |
| RP-10 | Apresentação de 20 minutos | `docs/APRESENTACAO_ROTEIRO.md` (19 min) | Não verificável |
| RP-11 | Banco: apenas modelo conceitual | `docs/MODELO_CONCEITUAL.md`, `.svg`, `.png` | Atendido |
| RP-12 | Arquitetura, testes, demonstração e evidências | `docs/ARQUITETURA.md`, README (testes), `docs/DEMONSTRACAO.md` + coleção Bruno | Atendido |
| RP-13 | Desafios, trabalhos futuros e continuidade | README (seções 19 e 20), roteiro | Atendido |

## B. Funcionalidades implementadas (complementam os requisitos)

| ID | Funcionalidade | Endpoint(s) | Teste(s) | Status |
|---|---|---|---|---|
| F-01 | Cadastro e login (JWT) | `POST /api/auth/register`, `/login`, `GET /auth/me` | `auth.test.js`, `hardening.test.js` | Atendido |
| F-02 | Usuários por perfil, desativação, proteção do último admin | `/api/users` | `users.test.js`, `lessonRules.test.js` | Atendido |
| F-03 | Avatar com validação de conteúdo | `POST /api/users/{id}/avatar` | `hardening.test.js`, `storage.test.js` | Atendido |
| F-04 | Instrumentos | `/api/instruments` | `instruments.test.js` | Atendido |
| F-05 | Agendamento sem conflito (inclusive concorrente) | `POST /api/lessons` | `lessons.test.js`, `integration/lessons.int.test.js` | Atendido |
| F-06 | Máquina de estados e fuso horário | `PATCH /api/lessons/{id}` | `lessonRules.test.js` | Atendido |
| F-07 | Disponibilidade do professor | `/api/availability`, `GET /lessons/availability` | `availability.test.js` | Atendido |
| F-08 | Matrículas | `/api/enrollments`, `GET /students/{id}/history` | `enrollments.test.js` | Atendido |
| F-09 | Acompanhamento pedagógico | `/api/progress` | `progress.test.js` | Atendido |
| F-10 | Dashboard com indicadores reais | `GET /api/dashboard/summary` | `dashboard.test.js`, `integration/modules.int.test.js` | Atendido |
| F-11 | Materiais didáticos (links https) | `/api/materials` | `materials.test.js` | Atendido |
| F-12 | Paginação, filtros e ordenação | listagens | `pagination.test.js` | Atendido |
| F-13 | Health/readiness, logs, auditoria | `/api/health`, `/api/health/ready`, `/api/audit-logs` | `hardening.test.js` | Atendido |
| F-14 | Swagger equivalente às rotas | `/api/docs` | `openapi.test.js` | Atendido |
| F-15 | Front-end sem dados simulados | `public/` | `frontend.test.js` | Atendido (jsdom) |
