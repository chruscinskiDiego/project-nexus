# Nexus

Fundação do servidor MCP remoto Nexus: monorepo npm com API NestJS, contratos Zod
compartilhados e PostgreSQL 17 com pgvector. Esta etapa expõe `GET /health` e estabelece
as seis tabelas centrais; autenticação, storage, ingestão e ferramentas MCP seguem o roadmap.

## Requisitos e ambiente local

Node 24 (baseline `.nvmrc`: 24.22.3), npm 11.13.0 e Docker Compose v2 com daemon disponível.
A porta local padrão do banco é 5432; a API usa 3000. O usuário local do PostgreSQL precisa
poder criar bancos para executar a suíte de integração.

```sh
test -f .env || cp .env.example .env
npm install
docker compose up -d --wait
npm run db:migrate
npm run build:api
npm run dev:api
```

A instalação na raiz resolve `@nexus/api` e `@nexus/shared` localmente. Os comandos da API
compilam shared antes de consumi-lo; não é preciso publicá-lo ou compilá-lo manualmente.
Mudanças em shared exigem reiniciar o comando de desenvolvimento para recompilá-lo.

O `.env` é carregado por caminho absoluto na raiz. Variáveis do processo prevalecem.
`DATABASE_URL` é obrigatória para API e ferramentas de banco; não há fallback silencioso.
Ao mudar `POSTGRES_PORT`, ajuste também a porta da URL. Todos os padrões locais estão
em `.env.example`; nenhum segredo de Google/R2/IA é necessário nesta spec.

## Comandos

| Comando na raiz | Finalidade |
| --- | --- |
| `npm run dev:api` | API em watch com Nest CLI/TypeScript e metadata de decorators. |
| `npm run build:api` | Build strict de shared e API. |
| `npm run db:generate` | Gera diferenças do schema Drizzle; nenhuma migration nova se não houve alteração. |
| `npm run db:migrate` | Aplica o histórico pendente, inclusive a extensão vector na primeira aplicação. |
| `npm run db:studio` | Inicia o explorador local do banco. |
| `npm run test:unit -w @nexus/api` | Unidades e contrato HTTP em memória, sem banco ou porta TCP. |
| `npm run test:integration -w @nexus/api` | Migrations, integridade, health e shutdown em PostgreSQL real. |

Os testes de integração criam bancos próprios `nexus_test_<sufixo>`, passam suas URLs
explicitamente às migrations e removem somente os bancos que criaram. Não removem volumes
ou o banco de trabalho. Fixtures são sintéticas; nenhum usuário/token real é criado.

## Saúde e encerramento

```sh
curl -i http://localhost:3000/health
```

HTTP 200 indica conexão válida e pgvector >=0.8.0, informando a versão realmente instalada:

```json
{"status":"ok","database":"connected","pgvectorVersion":"0.8.1"}
```

Falhas retornam HTTP 503 com um motivo controlado: `DATABASE_UNAVAILABLE`, `PGVECTOR_MISSING`
ou `PGVECTOR_UNSUPPORTED`. A resposta não expõe URL, senha, erro bruto ou stack. O health
consulta a dependência a cada chamada e não substitui a verificação das tabelas/migrations.
Não exige autenticação nem acessa dados de usuários.

O pool é único por aplicação. Timeouts iniciais de conexão/consulta são 2 segundos cada;
isso não promete 2 segundos para a requisição inteira. O encerramento por Ctrl+C/SIGTERM
aguarda `pool.end()`. Use `docker compose stop` para parar a infraestrutura preservando dados.

## Modelo e migrations

O [schema Drizzle](apps/api/src/database/schema.ts) declara users, documents,
document_chunks, document_links, mcp_tokens e mcp_audit_logs. Chunks usam `vector(768)`
e HNSW por cosseno com m=16/ef_construction=64; documentos têm GIN de metadados e filtros
relacionais. Não há busca textual ou consulta vetorial em runtime nesta fase.

A migration inicial foi gerada por Drizzle Kit e inclui `CREATE EXTENSION IF NOT EXISTS vector;`
antes de usar o tipo. SQL, journal e snapshots são versionados juntos. O operador não precisa
editar a migration inicial. Para alterações futuras, use generate, revise o SQL e aplique
migrate; não reescreva migrations já executadas nem substitua o fluxo por push.

Schemas de ambiente e respostas ficam em `packages/shared`. Seu entrypoint principal é
portável; helpers Node estão em `@nexus/shared/node`. `apps/web` está reservado para a Spec 07.
Os limites de integridade do schema e as regras de negócio futuras estão no modelo de dados.

Consulte o [guia de validação](specs/001-fundacao-banco-dados/quickstart.md),
o [contrato HTTP](specs/001-fundacao-banco-dados/contracts/health.openapi.yaml)
e o [registro das verificações desta execução](specs/001-fundacao-banco-dados/validation.md).

Para as verificações complementares de reinício, recuperação e instalação limpa com Studio:

```sh
node scripts/validate-foundation.mjs
```

Esse comando reinicia o postgres local preservando o volume, utiliza dados temporários e
salva um relatório em `specs/001-fundacao-banco-dados/foundation-smoke-results.json`.
