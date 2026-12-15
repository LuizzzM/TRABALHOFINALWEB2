# 🎵 Tom Music

**Plataforma integrada de gestão acadêmica e acompanhamento pedagógico para escolas de música.**

Trabalho final da disciplina **Desenvolvimento Web II** — Sistemas de Informação, IFNMG (Campus Salinas).
Back-end em Node.js/Express com PostgreSQL e Prisma, documentado em Swagger, com front-end em HTML/CSS/JavaScript puro servido pelo mesmo domínio.

**Equipe:** Filipe Santos, Helberth Renan, Lucas Luidy, Luiz Augusto e Míriam Souza.
- **Swagger (documentação interativa):** `/api/docs`
- **Health check:** `/api/health` (liveness) e `/api/health/ready` (readiness, consulta o banco)
- **Requisitos e evidências:** [docs/MATRIZ_REQUISITOS.md](docs/MATRIZ_REQUISITOS.md)

> Links de deploy e credenciais de demonstração **não estão neste repositório** (ver [Deploy](#29-deploy) e [Seed](#21-seed)).

---

## 1. Problema, objetivo e justificativa

Escolas de música pequenas costumam controlar agenda, matrículas e evolução dos alunos em planilhas e mensagens. Isso gera **conflitos de horário**, aulas marcadas fora da disponibilidade do professor, **falta de histórico** e nenhum indicador de frequência.

**Objetivo geral:** oferecer uma API e um painel web que centralizem agenda, matrículas e acompanhamento pedagógico, com regras de negócio garantidas pelo servidor e pelo banco.

**Objetivos específicos**
- Impedir duas aulas no mesmo horário para o mesmo professor ou aluno, inclusive sob concorrência (índice único parcial no PostgreSQL).
- Controlar o ciclo de vida da aula por uma máquina de estados explícita.
- Permitir que cada professor defina a própria disponibilidade.
- Registrar matrículas e a evolução musical do aluno, preservando o histórico.
- Exibir indicadores calculados com dados reais (sem números inventados).

> Este projeto é acadêmico: não há pesquisa de mercado nem usuários reais medidos. Os benefícios descritos são os que a implementação garante tecnicamente.

## 2. Funcionalidades

| Área | O que faz |
|---|---|
| Autenticação | Cadastro público de aluno, login com JWT, sessão expirada tratada no front |
| Usuários | CRUD por perfil, avatar (JPG/PNG/WEBP, conteúdo validado), desativação em vez de exclusão quando há histórico |
| Instrumentos | CRUD (escrita só ADMIN) |
| Aulas | Agendamento sem conflitos, reagendamento, estados AGENDADA/CONCLUIDA/CANCELADA/FALTA, horários livres |
| Disponibilidade | Janelas semanais ou por data, bloqueios, ativação/desativação, tratamento de sobreposição |
| Matrículas | Aluno + professor + instrumento; ATIVA ↔ SUSPENSA → ENCERRADA; histórico |
| Evolução pedagógica | Registro por aula concluída: conteúdo, habilidades, dificuldades, feedback, nota 1–5, atividades |
| Dashboard | Indicadores por perfil, com fórmulas devolvidas na resposta |
| Materiais | Links https de partituras, exercícios e referências por instrumento ou aula |
| Auditoria | Registro somente leitura de operações sensíveis (ADMIN) |
| Operação | Paginação/filtros/ordenação, logs estruturados, health/readiness |

## 3. Perfis de acesso

| Perfil | Pode |
|---|---|
| **ALUNO** | Ver/cancelar as próprias aulas, agendar, ver matrículas, evolução, materiais e indicadores próprios |
| **PROFESSOR** | Gerir aulas vinculadas (concluir, falta, cancelar), definir disponibilidade, registrar evolução, cadastrar materiais, ver alunos vinculados |
| **ADMIN** | Tudo administrativo: usuários, instrumentos, matrículas, indicadores gerais, auditoria — sujeito às mesmas regras de integridade |

## 4. Tecnologias

Node.js 22 · Express 4 · PostgreSQL 16 · Prisma 6 · Zod 4 · JWT (jsonwebtoken) · bcryptjs · Helmet · CORS · express-rate-limit · Multer · Pino/pino-http · Swagger UI · Vitest 5 · Supertest · jsdom · ESLint · Prettier · GitHub Actions · Vercel (+ Blob) · Render · Docker Compose (opcional).

## 5. Arquitetura

```
Rotas → Middlewares/validação (Zod) → Controllers → Services → Repositories → Prisma → PostgreSQL
```

As dependências são **injetadas** em `createApp`. Em produção os repositórios usam Prisma; nos testes, repositórios **em memória** com a mesma interface (testes rápidos e determinísticos). Detalhes e diagramas: [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## 6. Estrutura de diretórios

```
├── api/index.js              entrada serverless (Vercel)
├── backend/
│   ├── prisma/               schema, migrations versionadas, seed
│   ├── src/                  config, controllers, services, repositories, routes, middlewares, validators, utils, docs
│   └── tests/                unitários/API (memória), frontend (jsdom), integration (PostgreSQL real)
├── public/                   front-end (HTML/CSS/JS puro)
├── docs/                     modelo conceitual, arquitetura, requisitos, apresentação, coleção Bruno
├── Dockerfile · docker-compose.yml · render.yaml · vercel.json
└── .github/workflows/ci.yml
```

## 7. Modelo conceitual

Entidades: **Usuário** (aluno, professor, admin), **Instrumento**, **Aula**, **Matrícula**, **Disponibilidade**, **Evolução do aluno**, **Material**, **Auditoria**. Diagrama e decisões: [docs/MODELO_CONCEITUAL.md](docs/MODELO_CONCEITUAL.md) (Mermaid) e [docs/modelo-conceitual.svg](docs/modelo-conceitual.svg).

## 8. Regras de negócio

**Aulas**
- Professor e aluno não podem ter duas aulas `AGENDADA` no mesmo dia/hora (409). Garantido por **índices únicos parciais** no banco, não só por consulta prévia.
- Horário comparado no **fuso da escola** (`SCHOOL_TIMEZONE`, padrão `America/Sao_Paulo`), nunca em UTC.
- Só agenda dentro da disponibilidade do professor; sem janelas cadastradas vale a grade padrão 08:00–18:00 (compatibilidade).
- Usuário desativado não agenda.
- Aluno **com matrícula** só agenda com o professor e instrumento de uma matrícula ATIVA; aluno **sem nenhuma matrícula** (cadastros anteriores) agenda normalmente.

**Máquina de estados**

| Atual | Novo | Perfil | Condição |
|---|---|---|---|
| AGENDADA | CONCLUIDA | professor da aula, ADMIN | o horário da aula já começou (senão 422) |
| AGENDADA | FALTA | professor da aula, ADMIN | o horário da aula já começou (senão 422) |
| AGENDADA | CANCELADA | aluno da aula, professor da aula, ADMIN | sempre |
| CONCLUIDA / CANCELADA / FALTA | qualquer | — | estados finais (409), valem também para ADMIN |

`SOLICITADA` não foi criado: o agendamento direto continua como padrão.

**Usuários:** ninguém altera o próprio perfil; não se rebaixa/exclui o último ADMIN; não se troca o perfil de quem tem aulas, matrículas ou registros; excluir quem tem histórico **desativa** (200) e preserva tudo (FKs `RESTRICT`).

**Indicadores**
- Taxa de presença = concluídas ÷ (concluídas + faltas) × 100
- Taxa de cancelamento = canceladas ÷ total de aulas × 100
- Sem dados → `null` (nunca NaN).

## 9. Instalação

Pré-requisitos: **Node.js ≥ 22.12** e um PostgreSQL (local ou Neon).

```bash
npm ci
cp backend/.env.example .env      # edite com os seus valores
npm run db:generate
npm run db:migrate
npm run db:seed                   # opcional: dados de demonstração
npm run dev                       # http://localhost:3000
```

## 10. Variáveis de ambiente

Veja `backend/.env.example`. Principais: `DATABASE_URL`, `JWT_SECRET` (≥ 32 caracteres), `CORS_ORIGIN`, `SCHOOL_TIMEZONE`, `BLOB_READ_WRITE_TOKEN`, `LOG_LEVEL`. Em produção a aplicação **não sobe** sem `JWT_SECRET` e `DATABASE_URL`. O `.env` está no `.gitignore`.

## 11. Docker (opcional)

```bash
cp .env.docker.example .env       # defina POSTGRES_PASSWORD e JWT_SECRET
docker compose up --build         # app + PostgreSQL (volume e health checks)
docker compose run --rm app npm run db:seed
```
> A configuração Docker foi escrita e revisada, mas **não foi executada** no ambiente em que o projeto foi desenvolvido (sem Docker disponível). Teste com `docker compose config` e `docker compose up` antes de depender dela.

## 12. Banco de dados, migrations e seed

- Migrations versionadas em `backend/prisma/migrations/` (4). **Produção: `npm run db:migrate` (`prisma migrate deploy`)**; nunca `db push` nem `migrate reset`.
- Há constraints que o Prisma não representa no schema (índices únicos parciais, `CHECK`); estão nas migrations SQL.
- Banco já criado com `db push`? Veja o *baseline* em [docs/GUIA_DE_USO.md](docs/GUIA_DE_USO.md).

### 21. Seed
`npm run db:seed` é **idempotente**. Sem `SEED_PASSWORD`, gera uma senha aleatória e a mostra **uma vez**. Cria instrumentos, 3 contas (ADMIN, PROFESSOR, ALUNO) e dados `[DEMO]`: aulas em todos os estados, matrículas, disponibilidade, evolução e materiais. Em produção exige `SEED_ALLOW_PRODUCTION=true` e `SEED_PASSWORD`. Nenhuma senha fica no código.

## 13. Autenticação e API

`POST /api/auth/login` → `{ token, user }`. Envie `Authorization: Bearer <token>`. No Swagger use **Authorize**. O papel vem do banco a cada requisição (token forjado com outro papel não eleva privilégio).

```bash
curl -X POST $BASE/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@tommusic.com","password":"<sua senha>"}'
curl $BASE/api/dashboard/summary -H "Authorization: Bearer $TOKEN"
curl "$BASE/api/users?role=ALUNO&page=1&limit=10&sortBy=name" -H "Authorization: Bearer $TOKEN"
```

Paginação: com `page`/`limit` a resposta é `{ data, pagination }`; sem eles continua um array (contrato original). Limite máximo 100.
Coleção Bruno: `docs/bruno/TomMusic` (ambientes Local e Publicado; senhas em variáveis secretas).

## 14. Testes e cobertura

```bash
npm test                    # API (repositórios em memória) + front-end (jsdom)
npm run test:coverage       # relatório em coverage/
DATABASE_URL_TEST=postgresql://.../tommusic_test npm run test:integration
npm run lint && npm run format:check
```

Resultados verificados (pasta limpa, `npm ci`):

| Verificação | Resultado |
|---|---|
| Testes automatizados | **184 aprovados** em 18 arquivos (eram 47 em 6) |
| Testes com PostgreSQL real | **17 aprovados** em 2 arquivos |
| Cobertura (`src/`, exceto `server.js` e repositories Prisma) | **95,27 %** instruções · **89,48 %** ramos · **95,55 %** funções · **97,53 %** linhas |
| ESLint / Prettier | sem erros |

Os repositories Prisma e o SQL do dashboard **não** entram nesse percentual; são validados pelos testes de integração (corrida de 10 requisições simultâneas, índices únicos, FKs, CHECKs, migrations em banco vazio e populado). Os testes de integração **apagam o schema** do banco informado e só rodam se o nome do banco contiver `test`.

## 15. Segurança

JWT HS256 com expiração e papel lido do banco; bcrypt; validação Zod em toda entrada (campos desconhecidos descartados: sem *mass assignment*); controle por perfil **e** por propriedade do recurso; filtros nunca ampliam o acesso; CSP restritiva (Express e `vercel.json` idênticas, com teste), Helmet, CORS restrito em produção; rate limit (login/cadastro e geral); erros internos sem stack trace; logs sem token/senha; upload com validação por assinatura do arquivo; auditoria imutável pela API. Análise completa, rotação de credenciais e `npm audit`: [docs/SEGURANCA.md](docs/SEGURANCA.md).

## 16. CI/CD

`.github/workflows/ci.yml`: Node 22, `npm ci`, Prisma generate, lint, formatação, migrations em PostgreSQL de serviço, testes + cobertura, testes de integração, build e resumo de cobertura. **Não foi executado no GitHub** neste ambiente (não há acesso); foi validado localmente comando a comando.

## 17. Deploy

Estratégia principal: **Vercel** (front estático na CDN + `api/index.js` serverless) com **Neon** (PostgreSQL) e **Vercel Blob** (avatares). Alternativa: Render (`render.yaml`) ou Docker.

1. Configure na Vercel: `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`, `BLOB_READ_WRITE_TOKEN`, `SCHOOL_TIMEZONE`.
2. Aplique as migrations **da sua máquina** (`npm run db:migrate`) — nunca no build.
3. Teste `/api/health/ready`, `/api/docs`, login e um agendamento.

Passo a passo completo e checklist: [docs/GUIA_DE_USO.md](docs/GUIA_DE_USO.md). **Nada foi publicado a partir deste ambiente.**

## 18. Matriz de requisitos

[docs/MATRIZ_REQUISITOS.md](docs/MATRIZ_REQUISITOS.md) — a proposta oficial (Notion) estava inacessível; os requisitos listados são provisórios, derivados dos critérios informados.

## 19. Desafios enfrentados

Condição de corrida nos agendamentos (resolvida no banco), fuso horário (UTC × horário da escola), preservar o histórico ao excluir usuários, compatibilidade com dados e contratos anteriores (paginação opcional, regra de matrícula só para quem já tem matrícula) e retirada de dados simulados do front.

## 20. Trabalhos futuros

Recuperação de senha por e-mail, módulo financeiro, notificações por e-mail/WhatsApp, durações de aula variáveis (exigiria proteção por intervalo), upload de partituras com varredura de arquivos, *refresh token* e cookies HttpOnly, testes visuais em navegador real (Playwright).

## 22. Autoria e licença

Autor: Helberth Renan Gomes de Sousa — Sistemas de Informação, IFNMG Campus Salinas. Licença: ver [LICENSE](LICENSE).
