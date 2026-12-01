# Pesquisa técnica — Spec 01

**Data**: 2026-11-30
**Base**: [spec.md](spec.md) e constituição v1.0.0.
**Resultado**: decisões de arquitetura resolvidas; sem esclarecimentos bloqueantes.

A pesquisa verifica documentação oficial e metadados públicos do registro npm. Ela não
substitui instalação, build ou teste de integração, que pertencem à implementação.
As escolhas de organização, limites e estratégia de teste abaixo são decisões do projeto.

## R1 — Baseline de versões e formato de módulos

**Decision**: Node.js 24.22.3 LTS e npm 11.13.0; TypeScript 5.9.3; NestJS 11.2.12 para common/core/platform-express/testing;
CLI 11.0.24; ConfigModule 4.0.4; Drizzle ORM 0.45.4; Drizzle Kit 0.31.11;
pg 8.23.1; Zod 4.6.7; tsx 4.23.15. Instalar também rxjs 7.8.2,
reflect-metadata 0.2.2 e tipos Node/pg compatíveis. Fixar resoluções no lockfile raiz.

**Rationale**: a combinação Nest 11/CLI 11/TypeScript 5.9 foi verificada no registro npm;
CLI 11 declara TypeScript 5.9.3 e ConfigModule 4 aceita Nest 11. Node 24 é uma linha LTS.
Escolher módulos CommonJS nos dois pacotes, com `module` e `moduleResolution` em `Node16`,
`type: commonjs`, decorators e emissão de metadata habilitados no backend. Isso permite
exports tipados por subpath sem introduzir migração de formato de módulos nesta fundação.

**Alternatives considered**: Nest 12/ESM e TypeScript mais novo não são necessários para o
escopo. Não misturar suas majors com CLI 11. O runtime Nest deve passar pelo compilador
TypeScript; `tsx` não será o executor dos controllers ou testes de DI que dependem de metadata.

**Fontes**: [Node 24.22.3](https://nodejs.org/en/blog/release/v24.22.3),
[Node releases](https://nodejs.org/en/about/previous-releases),
[Nest CLI](https://docs.nestjs.com/cli/usages),
[TypeScript module Node16](https://www.typescriptlang.org/docs/handbook/modules/reference.html),
[pacote CLI 11](https://www.npmjs.com/package/@nestjs/cli/v/11.0.24),
[ConfigModule 4](https://www.npmjs.com/package/@nestjs/config/v/4.0.4).
Versões dos demais pacotes foram consultadas por `npm view` em 2026-11-30.
A máquina de planejamento tem Node 24.16.0/npm 11.13.0, Docker 28.4.0 e Compose 2.39.2;
nenhuma atualização foi executada. A implementação registra Node 24.22.3 em .nvmrc.

## R2 — Workspaces e primeira compilação

**Decision**: manter os cinco scripts raiz exigidos. `@nexus/shared` exporta JavaScript
compilado e declarações de `dist`; a API declara `@nexus/shared: "*"`.
Usar prehooks da API para compilar shared antes de `build`, `start:dev`, `db:generate`,
`db:migrate`, `db:studio` e dos comandos de teste. O build da API usa CLI 11/tsc.

**Rationale**: link local não gera os artefatos compilados. O npm não ordena scripts
por grafo de dependências; `--workspaces` segue a ordem declarada. Os prehooks preservam
os scripts pedidos e fazem a primeira chamada funcionar após instalação limpa.

**Alternatives considered**: importar fontes TypeScript do pacote vizinho ou apontar
exports a `src` quebra a fronteira do build. Turborepo está reservado à Spec 07.
Alterações posteriores no shared exigem nova compilação ou reinício do comando de desenvolvimento.

**Fontes**: [npm Workspaces](https://docs.npmjs.com/cli/v11/using-npm/workspaces/),
[npm lifecycle scripts](https://docs.npmjs.com/cli/v11/using-npm/scripts/).

## R3 — Ambiente raiz e validação única

**Decision**: manter schemas portáveis `EnvSchema` e `DatabaseEnvSchema` em shared.
A API adapta/reexporta em `src/config/env.schema.ts`; ConfigModule usa sua função `validate`.
Um subpath separado `@nexus/shared/node` fornece a localização absoluta do `.env` raiz e
carregamento Node para ferramentas. Seu arquivo `dist/node.js` e a fonte `src/node.ts`
têm a mesma profundidade relativa ao root. O index portável não reexporta esse módulo Node.

O Drizzle carrega esse `.env` explicitamente por `process.loadEnvFile` e valida sua configuração
com `DatabaseEnvSchema`. Variáveis já fornecidas pelo processo têm precedência. Arquivo ausente
é permitido se os valores necessários vierem do ambiente; configuração ausente é erro.
Erros de validação exibem nomes dos campos, nunca seus valores ou a URL de conexão.

**Rationale**: scripts npm executam no diretório do pacote. Usar simplesmente `.env` no cwd
não encontra a configuração raiz. O helper compartilhado mantém o caminho estável no runtime,
no Drizzle e nos testes compilados, sem inserir APIs Node no futuro bundle web.

**Alternatives considered**: duplicar schemas na API viola a constituição. Não usar
`validationSchema: ZodObject` como se fosse integração automática do ConfigModule 4.
Carregar o arquivo no Drizzle não pressupõe a inicialização de NestJS.

**Fontes**: [Nest configuration](https://docs.nestjs.com/techniques/configuration),
[Node process.loadEnvFile](https://nodejs.org/docs/latest-v24.x/api/process.html#processloadenvfilepath),
[Drizzle config](https://orm.drizzle.team/docs/drizzle-config-file).

## R4 — pgvector, extensão e histórico inicial

**Decision**: manter `pgvector/pgvector:pg17`, pgvector >=0.8.0, `vector(768)` e HNSW
por `vector_cosine_ops`, com `m=16`, `ef_construction=64`. Gerar a primeira migration
pelo Kit estável escolhido e inserir `CREATE EXTENSION IF NOT EXISTS vector;` antes
do primeiro uso do tipo, com separador de instrução compatível com o SQL gerado.
Versionar SQL ajustado, journal e snapshots antes de aplicá-los.

**Rationale**: Drizzle não provisiona a extensão automaticamente. Uma instalação limpa
precisa recebê-la pelo próprio histórico de migrations, sem script de inicialização externo.
O pgvector suporta as dimensões e os parâmetros pedidos; iterative scans existem desde 0.8.0.
Sua configuração em consultas de busca será aplicada somente na spec de MCP.

**Alternatives considered**: `drizzle-kit push`, script Docker separado ou preparação manual
pelo operador não cumprem o histórico solicitado. Não adotar preview do Kit por mudanças
no layout documentado; o nome exato do SQL deve ser obtido do Kit 0.31, não adivinhado.
Se a migration inicial for regenerada antes da primeira entrega, revisar novamente a extensão.
Depois de aplicada, corrigir por nova migration, sem reescrever o histórico executado.

**Fontes**: [Drizzle vector](https://orm.drizzle.team/docs/guides/vector-similarity-search),
[Drizzle generate](https://orm.drizzle.team/docs/drizzle-kit-generate),
[Drizzle migrate](https://orm.drizzle.team/docs/drizzle-kit-migrate),
[pgvector HNSW e iterative scans](https://github.com/pgvector/pgvector#hnsw).

## R5 — Integridade e limites reais do schema

**Decision**: reproduzir todos os campos e padrões do schema fornecido. Preservar CHECKs
explícitos de status, tipo de vínculo e autorrelação, unicidades e FKs CASCADE/SET NULL.
Não converter campos textuais em enums nativos nem acrescentar triggers, RLS ou novas tabelas.
Manter `status=indexed` e `updated_at` com valor inicial, sem atualização automática presumida.

**Rationale**: `text({enum: ...})` fornece inferência TypeScript; não substitui CHECK no banco.
A anotação JSONB de objeto também não é um validador SQL. `google_id UNIQUE` não torna seu
valor imutável e FKs de vínculos não validam igualdade de proprietário/ambiente. Esses limites
não serão apresentados como garantias da migration. Nesta spec, só health é exposto;
as camadas futuras devem cumprir os invariantes antes de disponibilizar operações de dados.

**Alternatives considered**: restrições extras de tamanho de hash, faixa de weight,
positividade de contagens, objeto JSON ou lista de permissões não constam do schema pedido.
Não ampliar o modelo para implementar autorização antecipadamente.

**Fontes**: [Drizzle column types](https://orm.drizzle.team/docs/column-types/pg),
[Drizzle constraints](https://orm.drizzle.team/docs/indexes-constraints),
[PostgreSQL 17 constraints](https://www.postgresql.org/docs/17/ddl-constraints.html).

## R6 — Pool único, DI global e encerramento

**Decision**: criar provider `PG_POOL` singleton e derivar dele `DRIZZLE_DB`, tipado com o
schema completo. `DatabaseModule` global implementa `OnApplicationShutdown` e aguarda
`pool.end()`. O bootstrap habilita hooks SIGINT/SIGTERM. Testes chamam `app.close()`.
Tratar `pool.error` com mensagem sanitizada para falhas de conexões ociosas.

**Rationale**: o pool não pode ficar escondido numa factory sem proprietário do encerramento.
Configuração válida permite subir a API mesmo se o banco estiver fora; a falha é observável
pelo health. Criar pool não exige consulta obrigatória no bootstrap.

**Alternatives considered**: múltiplos pools por módulo ou `allowExitOnIdle` como substituto
de `end()` não oferecem o ciclo de vida esperado. Não instalar Terminus nesta etapa.

**Fontes**: [Nest lifecycle](https://docs.nestjs.com/fundamentals/lifecycle-events),
[node-postgres Pool](https://node-postgres.com/apis/pool).

## R7 — Health e falhas controladas

**Decision**: a cada chamada, executar `SELECT 1` e consultar `pg_extension` pela extensão
`vector` usando a conexão real. Comparar a versão por componentes numéricos contra 0.8.0;
versão ausente ou ilegível não pode produzir sucesso. Respostas e códigos estão no OpenAPI.
Usar `connectionTimeoutMillis=2000`, `query_timeout=2000` e `statement_timeout=2000` no pool,
com `max=10`. São limites iniciais de engenharia, não um SLA de produto.

**Rationale**: timeout de conexão não limita consulta lenta. Duas operações sequenciais podem
consumir mais de um limite; testes devem observar término limitado sem prometer 2s totais.
O health não consulta registros de usuário nem executa buscas vetoriais.

**Alternatives considered**: sucesso baseado no bootstrap, resposta com versão fixa,
comparação lexicográfica e devolver erro bruto do driver produzem diagnósticos incorretos.

**Fontes**: [node-postgres client configuration](https://node-postgres.com/apis/client),
[node-postgres Pool](https://node-postgres.com/apis/pool).

## R8 — Verificação isolada e segurança dos testes

**Decision**: usar test runner nativo do Node com testes TypeScript previamente compilados,
`@nestjs/testing`11 e HTTP via fetch nativo. Unidades cobrem validação sanitizada, versões e
respostas; integração usa PostgreSQL 17 real, migrations reais e registros sintéticos.
O harness cria banco `nexus_test_<sufixo>` por execução e só remove o nome que ele próprio criou.
Não usa o banco `nexus` para testes destrutivos, não recebe nome arbitrário para apagar e
não remove volumes. A role local do container permite provisionar esse banco isolado.

**Rationale**: constraints, extensões e cascatas precisam ser verificadas no banco real.
Usar SAVEPOINT ou transação independente após cada erro esperado, pois uma violação aborta
sua transação. Vetores sintéticos são não nulos; o índice por cosseno não inclui vetor zero.
Verificar definição dos índices no catálogo, sem exigir uso pelo planner em tabela pequena.

**Alternatives considered**: banco em memória e mocks de constraints não demonstram o contrato.
O caso de versão 0.7 e erros específicos pode usar doubles controlados; não instalar extensão
antiga ou removê-la do ambiente de desenvolvimento para provocar essas condições.

**Fontes**: [Node test runner](https://nodejs.org/docs/latest-v24.x/api/test.html),
[Nest testing](https://docs.nestjs.com/fundamentals/testing),
[pgvector indexing](https://github.com/pgvector/pgvector#indexing).
