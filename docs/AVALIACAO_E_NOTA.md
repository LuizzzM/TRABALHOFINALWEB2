# Auditoria final (olhar de professor rigoroso) e nota estimada

## O que foi verificado de fato
`npm ci` em pasta limpa · ESLint e Prettier sem erros · 184 testes (18 arquivos) · 17 testes com PostgreSQL real · cobertura medida · `npm run build` · migrations em banco vazio **e** em banco já populado · seed idempotente · servidor real subido (health, readiness, login, dashboard, Swagger, site, CSP, logs sem segredos) · coleção Bruno completa: 88/88 assertivas.

## Problemas que um avaliador rigoroso ainda pode apontar
| Ponto | Gravidade | Situação |
|---|---|---|
| Deploy público, link do Swagger e repositório GitHub não existem ainda | **Alta** (entregáveis) | Depende de você; passo a passo em `GUIA_DE_USO.md` |
| Proposta oficial do Notion não foi lida; matriz usa IDs provisórios | Alta | Compare com a proposta e ajuste a matriz |
| Senha do Neon exposta no `.env.example` original | Alta | Rotacionar (`SEGURANCA.md`) |
| Front testado só em jsdom, nunca em navegador real | Média | Abra as 4 páginas em cada perfil antes de apresentar |
| CI e Docker escritos, **não executados** | Média | Rode no GitHub/Docker |
| 8 vulnerabilidades altas transitivas no `npm audit` | Média | Documentado; exige atualização maior de Prisma/Blob |
| Token em `localStorage`; CSP permite scripts *inline* | Média | Documentado |
| Aula de duração fixa; sem recuperação de senha | Baixa | Trabalhos futuros |
| Conteúdo promocional estático (vídeos/depoimentos) no site | Baixa | É conteúdo institucional, não dado do sistema |

## Nota estimada (distribuição interna **não oficial**)
| Critério | Peso | Estimativa | Justificativa |
|---|---:|---:|---|
| Funcionamento e completude | 14 | 12–13 | Funcionalidades extensas e testadas; falta validação visual em navegador e deploy comprovado |
| Organização e padronização | 8 | 7–8 | Camadas respeitadas, lint/format/CI, nomenclatura mantida |
| Documentação | 8 | 7 | README, Swagger conferido por teste, modelo conceitual, roteiro; matriz provisória |
| Relevância | 6 | 5 | Problema claro e tratado; sem dados reais de uso (e isso está declarado) |
| Tempo e apresentação | 4 | 2–3 | Roteiro de 19 min pronto; não é possível medir a apresentação |
| **Total** | **40** | **≈ 33–36** | |

**Isto é uma estimativa, não uma garantia de 40/40.** Para se aproximar do máximo: publicar o deploy e conferir `/api/docs` e `/api/health/ready` online; criar o repositório público com PRs/commits organizados; ler a proposta do professor e ajustar a matriz; ensaiar a demonstração no Bruno; testar as telas no navegador.
