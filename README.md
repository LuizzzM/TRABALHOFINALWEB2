# 🎵 Tom Music — Back-End

API REST de um sistema web para escola de música: cadastro e autenticação de usuários (aluno, professor e administrador), catálogo de instrumentos e agendamento de aulas.

Trabalho final da disciplina **Desenvolvimento Web II** — IFNMG, Campus Salinas.

**Equipe:** [Filipe Santos, Helberth Renan, Lucas Luidy, Luiz Augusto, Míriam Souza]
**Deploy:** [URL pública da API] · **Documentação (Swagger):** `[URL]/api/docs`

---

## Sumário

1. [Tecnologias](#tecnologias)
2. [Requisitos atendidos](#requisitos-atendidos)
3. [Modelo de dados](#modelo-de-dados)
4. [Arquitetura](#arquitetura)
5. [Endpoints](#endpoints)
6. [Como rodar localmente](#como-rodar-localmente)
7. [Variáveis de ambiente](#variáveis-de-ambiente)
8. [Testes](#testes)
9. [Deploy](#deploy)
10. [Usuários de demonstração](#usuários-de-demonstração)
11. [Fluxo de colaboração](#fluxo-de-colaboração)

## Tecnologias

Node.js 18+ · Express · Prisma ORM · PostgreSQL (Neon) · JWT + bcrypt · Zod · Multer · Swagger UI · Vitest + Supertest · GitHub Actions

## Requisitos atendidos

| Requisito | Como foi atendido |
|---|---|
| Colaboração via Pull Requests | Template de PR em `.github/` e CI no GitHub Actions |
| Banco de dados (3+ entidades, 1:N) | `User`, `Instrument` e `Lesson`, com relações 1:N |
| Arquitetura em camadas | Rotas → middlewares → controllers → services → repositories |
| Testes automatizados | 47 testes com Vitest e Supertest, repositórios em memória |
| Validação e tratamento de erros | Schemas Zod, classe `AppError` e `errorHandler` central |
| Upload de arquivos | Avatar do usuário (JPG, PNG ou WEBP, até 2 MB) |
| Documentação | Este README e Swagger em `/api/docs` |
| Autenticação | JWT, senhas com bcrypt e permissões por perfil |
| Deploy público | [Render ou Vercel] com banco no Neon |

## Modelo de dados

- **User** — nome, e-mail (único), senha (hash), telefone, perfil (`ALUNO`, `PROFESSOR`, `ADMIN`), avatar.
- **Instrument** — nome (único), descrição.
- **Lesson** — data, horário, status (`AGENDADA`, `CONCLUIDA`, `CANCELADA`), observações.

Relações (1:N):
- um **User** (aluno) possui várias **Lesson**;
- um **User** (professor) possui várias **Lesson**;
- um **Instrument** possui várias **Lesson**.

O esquema completo está em `backend/prisma/schema.prisma`.

## Arquitetura

```
backend/
├── prisma/            # schema, migrations e seed
├── src/
│   ├── routes/        # definição das rotas
│   ├── middlewares/   # autenticação, validação, upload e erros
│   ├── controllers/   # entrada e saída HTTP
│   ├── services/      # regras de negócio
│   ├── repositories/  # acesso a dados (Prisma)
│   ├── validators/    # schemas Zod
│   ├── docs/          # especificação OpenAPI
│   └── utils/         # AppError, helpers
└── tests/             # testes automatizados
```

Os repositórios são injetados em `createApp`: em produção usam o Prisma, e nos testes usam implementações em memória, o que deixa a suíte rápida e sem dependência de banco.

Regras de negócio principais:
- horários fixos de 08:00 a 18:00;
- não é possível agendar no passado nem em horário já ocupado pelo professor (`409`);
- aluno só pode cancelar a aula ou editar observações;
- apenas administradores criam instrumentos e removem usuários ou aulas.

## Endpoints

Todos os caminhos começam com `/api`. A documentação interativa fica em `/api/docs`.

| Método | Rota | Acesso |
|---|---|---|
| GET | `/health` | Público |
| POST | `/auth/register` · `/auth/login` | Público |
| GET | `/auth/me` | Autenticado |
| GET | `/instruments` · `/instruments/:id` | Público |
| POST · PATCH · DELETE | `/instruments` · `/instruments/:id` | Admin |
| GET | `/users/teachers` | Autenticado |
| GET | `/users` | Admin e professor |
| POST · DELETE | `/users` · `/users/:id` | Admin |
| GET · PATCH | `/users/:id` | Autenticado (regras de permissão no service) |
| POST | `/users/:id/avatar` | O próprio usuário ou admin |
| GET | `/lessons` · `/lessons/:id` · `/lessons/availability` | Autenticado |
| POST · PATCH | `/lessons` · `/lessons/:id` | Autenticado (regras por perfil) |
| DELETE | `/lessons/:id` | Admin |

Rotas protegidas exigem o cabeçalho `Authorization: Bearer <token>`.

Códigos de erro usados: `400` dados inválidos, `401` não autenticado, `403` sem permissão, `404` não encontrado, `409` conflito de horário ou estado, `422` regra de negócio violada.

## Como rodar localmente

Pré-requisitos: Node.js 18 ou superior e um banco PostgreSQL (por exemplo, no [Neon](https://neon.tech)).

```bash
git clone [URL do repositório]
cd [pasta do projeto]
npm install

cp backend/.env.example .env     # preencha DATABASE_URL e JWT_SECRET
npm run db:generate
npm run db:push                  # cria as tabelas
npm run db:seed                  # cria usuários e instrumentos de exemplo
npm start                        # http://localhost:3000
```

Swagger: http://localhost:3000/api/docs

Scripts disponíveis: `start`, `dev` (com `--watch`), `test`, `db:generate`, `db:push`, `db:seed`.

## Variáveis de ambiente

| Variável | Descrição | Padrão |
|---|---|---|
| `DATABASE_URL` | String de conexão PostgreSQL | obrigatória |
| `JWT_SECRET` | Segredo de assinatura do token | obrigatória em produção |
| `JWT_EXPIRES_IN` | Validade do token | `1d` |
| `PORT` | Porta do servidor | `3000` |
| `CORS_ORIGIN` | Origens permitidas, separadas por vírgula | `*` |
| `UPLOAD_DIR` | Pasta dos uploads | `backend/uploads` |
| `BLOB_READ_WRITE_TOKEN` | Opcional: guarda avatares no Vercel Blob | — |

> Nunca envie o arquivo `.env` ao repositório.

## Testes

```bash
npm test
```

São 47 testes cobrindo autenticação, instrumentos, aulas, permissões de usuário, upload de avatar e segurança básica. O GitHub Actions executa a suíte em cada Pull Request e em cada push na `main`.

## Deploy

### Render (somente a API)

1. Crie um banco no Neon e copie a `DATABASE_URL`.
2. No Render, escolha **New → Blueprint** e aponte para o repositório (usa o `render.yaml`).
3. Informe `DATABASE_URL` quando solicitado. O `JWT_SECRET` é gerado automaticamente.
4. Para servir apenas a API, adicione a variável `FRONTEND_DIR=/inexistente`.
5. Teste `https://<seu-servico>.onrender.com/api/health` e `/api/docs`.

No plano gratuito o serviço "dorme" após inatividade: abra o `/api/health` alguns minutos antes de apresentar. Arquivos enviados ficam em disco efêmero e são perdidos a cada novo deploy.

## Usuários de demonstração

Criados pelo seed (`npm run db:seed`):

| Perfil | E-mail | Senha |
|---|---|---|
| Administrador | admin@tommusic.com | admin123 |
| Professor | professor@tommusic.com | prof123 |
| Aluno | joao@email.com | 123456 |

Use apenas em demonstração. Troque ou remova essas contas em um ambiente real.

## Fluxo de colaboração

- Branch `main` protegida; todo trabalho em branches próprias.
- Mudanças entram por Pull Request, com o template em `.github/pull_request_template.md`.
- O PR só é aprovado com testes passando e revisão de pelo menos um colega.

## Licença

MIT
