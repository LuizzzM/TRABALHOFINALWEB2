# Arquitetura do Tom Music

## Camadas

```mermaid
flowchart TD
    C[Cliente: navegador / Bruno] --> R[Rotas Express]
    R --> M[Middlewares: log, rate limit, Helmet/CSP, CORS, autenticação JWT, autorização por perfil]
    M --> V[Validação Zod]
    V --> K[Controllers: traduzem HTTP em chamadas]
    K --> S[Services: regras de negócio]
    S --> P[Repositories: acesso a dados]
    P --> O[Prisma ORM]
    O --> D[(PostgreSQL)]
    S -. injeção .-> T[Repositories em memória: usados nos testes]
```

| Camada | Responsabilidade | Exemplo |
|---|---|---|
| Rotas (`routes/index.js`) | Mapear URL + método, perfis permitidos e schema de validação | `POST /api/lessons` → `authorize` → `validate` |
| Middlewares | Preocupações transversais | `auth.js`, `errorHandler.js`, `upload.js` |
| Validators (Zod) | Entrada tipada; campos desconhecidos são descartados | `schemas.js` |
| Controllers | Só HTTP: lê `req.valid`, chama o service, escolhe o status | `lessonController.js` |
| Services | **Regras de negócio** (conflitos, estados, permissões por propriedade, fuso) | `lessonService.js`, `lessonStatus.js` |
| Repositories | Único ponto que fala com o banco; traduz erro de unicidade em 409 | `lessonRepository.js` |
| Prisma + PostgreSQL | Persistência e **integridade final** (índices parciais, FKs, CHECKs) | `schema.prisma`, `migrations/` |

## Injeção de dependências

`createApp({ repositories, config, now, healthCheck, logger })` monta tudo. Isso permite:
- trocar Prisma por repositórios em memória nos testes (rápidos, sem banco);
- **injetar o relógio** (`now`) para testar meia-noite, fuso e "aula já começou" de forma determinística;
- injetar `healthCheck` para testar o readiness com falha e timeout.

Limitação: o repositório em memória não reproduz índices, FKs nem concorrência. Por isso existem os testes de integração com PostgreSQL real.

## Fluxo de um agendamento

```mermaid
sequenceDiagram
    participant A as Aluno
    participant API as Express
    participant S as lessonService
    participant DB as PostgreSQL
    A->>API: POST /api/lessons (JWT)
    API->>API: autentica, valida (Zod)
    API->>S: create(actor, dados)
    S->>S: data/hora no fuso da escola, disponibilidade, matrícula, usuários ativos
    S->>S: consulta prévia de conflito (rápida, mensagem clara)
    S->>DB: INSERT
    alt outra requisição ocupou o horário no mesmo instante
        DB-->>S: violação do índice único parcial (P2002)
        S-->>A: 409 Horário já ocupado
    else
        DB-->>A: 201 Aula criada
    end
```

A consulta prévia **não** é a garantia: a garantia é o índice único parcial do PostgreSQL (testado com 10 requisições simultâneas).

## Front-end

HTML, CSS e JavaScript puro, servido pelo próprio Express (ou pela CDN da Vercel). `js/api.js` centraliza as chamadas e a sessão (401 em qualquer chamada limpa o token e volta ao login). `js/painel.js` reúne componentes comuns; cada perfil tem seu script (`dashboard-admin|prof|aluno.js`, `gerenciamento.js`). Nenhuma tela usa dados fictícios: sem dados, mostra estado vazio; com erro, mostra a mensagem real.

## Deploy

| Ambiente | Como |
|---|---|
| Vercel (principal) | Estáticos em `public/` na CDN; `api/index.js` → `backend/src/server.js` como função; Neon (PostgreSQL); Blob para avatares |
| Render | `render.yaml` (`prisma migrate deploy` no build, sem seed) |
| Docker | `docker-compose.yml` (app + PostgreSQL), opcional |

Migrations de produção são aplicadas manualmente; seed nunca roda a cada inicialização.
