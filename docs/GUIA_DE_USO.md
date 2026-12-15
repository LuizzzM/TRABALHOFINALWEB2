# Guia de uso e publicação

## 1. Primeira execução local
```bash
node -v                              # precisa ser 22.12 ou superior
npm ci
cp backend/.env.example .env         # edite: DATABASE_URL e JWT_SECRET (>= 32 caracteres)
npm run db:generate
npm run db:migrate
SEED_PASSWORD="UmaSenhaForte123" npm run db:seed    # opcional (dados de demonstração)
npm run dev                          # http://localhost:3000  ·  Swagger: /api/docs
```
Contas do seed: `admin@tommusic.com`, `professor@tommusic.com`, `joao@email.com` (senha = `SEED_PASSWORD`). Sem `SEED_PASSWORD`, o seed gera uma senha e mostra uma vez.

## 2. ANTES de publicar: credenciais
Siga `docs/SEGURANCA.md` (seção 1): **troque a senha do banco no Neon** e gere um novo `JWT_SECRET`.

## 3. Banco Neon já existente (criado com `db push`)
Faça um backup/branch no Neon e então, **uma única vez**:
```bash
npx prisma migrate resolve --applied 20261028205431_init
npm run db:migrate
```
Se a migration `20261201000002_lesson_integrity` parar com "Existem aulas AGENDADAS em conflito", nada foi alterado: resolva as duplicidades e rode `npx prisma migrate resolve --rolled-back 20261201000002_lesson_integrity` e `npm run db:migrate` de novo.
Consultas para achar os conflitos:
```sql
SELECT "teacherId", date, time, COUNT(*) FROM "Lesson" WHERE status='AGENDADA' GROUP BY 1,2,3 HAVING COUNT(*)>1;
SELECT "studentId", date, time, COUNT(*) FROM "Lesson" WHERE status='AGENDADA' GROUP BY 1,2,3 HAVING COUNT(*)>1;
```
Banco novo e vazio: apenas `npm run db:migrate`. **Nunca** use `migrate reset` nem `db push` em produção.

## 4. GitHub
```bash
git init && git add . && git status    # NÃO pode aparecer .env nem node_modules
git commit -m "Tom Music: versão final"
```
Crie o repositório **público**, envie e (se a disciplina pedir) trabalhe em branches com Pull Requests. O CI roda sozinho.

## 5. Deploy na Vercel
1. Importe o repositório. *Build command* e *output* já estão em `vercel.json`.
2. Variáveis de ambiente: `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN` (seu domínio, ex.: `https://seu-app.vercel.app`), `SCHOOL_TIMEZONE`, `BLOB_READ_WRITE_TOKEN` (avatares).
3. Aplique as migrations **da sua máquina** (seção 3), apontando `DATABASE_URL` para o Neon.
4. Opcional: seed no banco de demonstração:
   `NODE_ENV=production SEED_ALLOW_PRODUCTION=true SEED_DEMO_DATA=true SEED_PASSWORD="..." npm run db:seed`
5. Confira online: `/api/health/ready`, `/api/docs`, login, um agendamento.
6. No Bruno, use o ambiente **Publicado** (troque `baseUrl`).

## 6. Testes
```bash
npm test                  # 184 testes (sem banco)
npm run test:coverage     # relatório em coverage/index.html
DATABASE_URL_TEST="postgresql://USUARIO:SENHA@localhost:5432/tommusic_test" npm run test:integration
```
A integração **apaga o schema** do banco informado; o nome do banco precisa conter "test".

## 7. Bruno
`docs/bruno/TomMusic` → *Open Collection* → ambiente Local → preencha as senhas → rode `01-Autenticacao` → siga as pastas (roteiro em `DEMONSTRACAO.md`).

## 8. Checklist final
- [ ] Senha do Neon trocada e `JWT_SECRET` novo
- [ ] Repositório público sem `.env`
- [ ] Migrations aplicadas no Neon · health/ready OK online
- [ ] Link do Swagger (`<seu-dominio>/api/docs`) anotado
- [ ] Credenciais de demonstração entregues ao professor por canal seguro (não no README)
- [ ] Páginas abertas em navegador nos 3 perfis
- [ ] Proposta do professor conferida contra `docs/MATRIZ_REQUISITOS.md`
- [ ] Demonstração ensaiada (19 min)
