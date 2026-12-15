# Segurança

## 1. Credenciais — AÇÃO SUA (obrigatória antes de publicar)

A `DATABASE_URL` real do banco Neon estava escrita em `backend/.env.example` (arquivo feito para ir ao GitHub). Considere-a **comprometida**.

1. No painel do Neon, **redefina a senha do usuário do banco** (ou crie outro usuário) e copie a nova connection string.
2. Atualize `DATABASE_URL` no seu `.env` local e nas variáveis da Vercel/Render.
3. Gere um novo `JWT_SECRET` (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) e atualize nos mesmos lugares. Isso desloga todos (esperado).
4. Antes do primeiro `git push`, confirme que nenhum segredo está no histórico:
   ```bash
   git log -p --all | grep -iE "postgresql://|neondb|JWT_SECRET=" 
   git status           # .env e node_modules NÃO podem aparecer
   ```
   Se algo aparecer em commits antigos, a rotação do item 1 é obrigatória; se o repositório for novo (`git init`), não há histórico a limpar.
5. Nunca publique tokens, senhas de demonstração ou o `.env`.

## 2. Revisão (OWASP Top 10)

| Categoria | Situação |
|---|---|
| A01 Controle de acesso | Por perfil **e** por propriedade (aula, matrícula, evolução, material). Filtros de query nunca ampliam o escopo (testado). O papel vem do banco, não do token |
| A02 Criptografia | Senhas com bcrypt; JWT HS256 com expiração; segredo ≥ 32 caracteres exigido em produção (aviso) |
| A03 Injeção | Prisma parametriza consultas; SQL cru só com *tagged template*; Zod valida e descarta campos extras; saída do front escapada (`escapeHtml`) |
| A04 Design inseguro | Regras críticas também no banco (índices parciais, FKs RESTRICT, CHECK) |
| A05 Configuração | Helmet + CSP restritiva (idêntica no Express e na Vercel, com teste), CORS restrito em produção, `x-powered-by` off, erros sem stack |
| A06 Componentes vulneráveis | Ver seção 3 |
| A07 Autenticação | Rate limit em login/cadastro (20/15 min) e geral (600/15 min); usuário desativado não entra nem com token antigo |
| A08 Integridade | Migrations versionadas; seed bloqueado em produção sem flag |
| A09 Logs | Pino estruturado com id da requisição; Authorization e cookies redigidos; senha/token não aparecem (teste) |
| A10 SSRF | Sem requisições a URLs fornecidas pelo usuário; materiais são só links exibidos ao usuário (https obrigatório) |

Upload: tipo declarado **e assinatura real** do arquivo (JPG/PNG/WEBP), limite de 2 MB, nome gerado pelo servidor, arquivo rejeitado é removido do disco, `/uploads` não permite *path traversal*.

## 3. `npm audit` (dependências de produção)

Corrigido sem `--force`: removida a dependência `npm` (indevida) e aplicado `npm audit fix` (zerou a vulnerabilidade **crítica**, `cross-spawn`).
Restam **8 de severidade alta**, todas transitivas de `prisma` (CLI/config) e `@vercel/blob`; a correção exige atualizar `prisma` para outra versão maior ou fazer *downgrade* do Blob, o que não foi feito para não quebrar o projeto. Reavalie com `npm audit` antes do deploy.

## 4. Limitações conhecidas

- O token JWT fica em `localStorage` (risco de roubo por XSS). Mitigações: escape de saída, CSP, sem HTML de terceiros. A CSP ainda permite scripts *inline* porque as páginas atuais usam `onclick`; removê-los permitiria uma CSP mais rígida (trabalho futuro).
- Rate limit em memória: em ambiente serverless é por instância (não é global).
- Não há recuperação de senha nem *refresh token*.
- Sem avatar no Blob (sem `BLOB_READ_WRITE_TOKEN`), arquivos vão para `/tmp` na Vercel e **não persistem**.
