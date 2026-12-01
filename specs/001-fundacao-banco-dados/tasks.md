---
description: "Tarefas executáveis da Spec 01 — Fundação & Banco de Dados"
---

# Tasks: Spec 01 — Fundação & Banco de Dados

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/health.openapi.yaml](contracts/health.openapi.yaml),
[contracts/local-development.md](contracts/local-development.md) e [quickstart.md](quickstart.md).

**Prerequisites**: constituição v1.0.0 e desenho aprovado; Node 24.22.3, npm 11.13.0,
Docker/Compose e permissão local para criar bancos e habilitar vector.

**Tests**: a spec exige cenários de verificação isolada; o plano define unidades e integração
real. As tarefas incluem apenas esses testes necessários para configuração, integridade,
contrato HTTP e ciclo de vida. Nenhuma suíte para funções das Specs 02–07.

**Organization**: seis fases, três histórias na ordem P1, P1, P2.

**Status**: 41/41 tarefas concluídas em 2026-12-01. Evidências em [validation.md](validation.md)
e [foundation-smoke-results.json](foundation-smoke-results.json); checklist de requisitos preservado.

## Format: `[ID] [P?] [Story] Description`

- Cada tarefa tem ID sequencial, caminho de destino e dependências explícitas quando necessárias.
- `[P]` identifica criação/edição em arquivos distintos na mesma janela de execução, após seus
  pré-requisitos. A aprovação dos testes depende de o comportamento correspondente existir.
- `[US1]`, `[US2]`, `[US3]` aparecem somente nas fases das histórias.
- As restrições de cada campo são transcritas literalmente do modelo nas tarefas de schema.
  Nulo “não” significa NOT NULL; Nulo “sim” significa que NULL é aceito.

## Path Conventions

Todos os caminhos de implementação são relativos à raiz do repositório. Backend em
`apps/api`, contratos em `packages/shared`, infraestrutura na raiz e evidências em
`specs/001-fundacao-banco-dados/validation.md`, a criar durante a implementação.
`apps/web/.gitkeep` apenas reserva o diretório. Nenhum arquivo de aplicação é criado agora.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: estabelecer workspaces, ferramentas e resolução de dependências sem comportamento de negócio.

- [X] T001 Criar `package.json`, `apps/api/package.json`, `packages/shared/package.json` e `apps/web/.gitkeep`: raiz privada nexus, workspaces apps/* e packages/*, nomes @nexus/api e @nexus/shared, dependência local “@nexus/shared”: “*”, versões da baseline de plan.md e os cinco scripts raiz exigidos. Configurar build/start:dev com CLI Nest 11, db:generate/migrate/studio com Drizzle Kit e test:unit/test:integration com test runner Node sobre JS compilado; prehooks da API constroem shared antes de cada comando consumidor, sem postinstall obrigatório.
- [X] T002 [P] Configurar `.nvmrc`, `tsconfig.base.json`, `packages/shared/tsconfig.json`, `apps/api/tsconfig.json`, `apps/api/tsconfig.build.json`, `apps/api/tsconfig.test.json` e `apps/api/nest-cli.json`: Node 24.22.3, TypeScript 5.9.3 strict, CommonJS com module/moduleResolution Node16, experimentalDecorators e emitDecoratorMetadata no backend/testes; shared gera JS/declarations em dist, API em dist e testes em dist-test sem executar Nest por tsx. Depende de T001.
- [X] T003 [P] Configurar `.gitignore` para .env real, node_modules, dist, dist-test e artefatos locais, preservando `.env.example`, migrations SQL e metadados Drizzle versionáveis. Depende de T001.
- [X] T004 Executar npm install na raiz, gerar `package-lock.json` único e confirmar npm ls @nexus/api @nexus/shared sem erro, usando os manifests de `package.json`, `apps/api/package.json` e `packages/shared/package.json`; não publicar pacotes nem introduzir dependências de fases futuras. Depende de T002 e T003.

**Checkpoint**: dois workspaces resolvidos localmente; ferramentas instaladas, sem exigir banco ou serviços externos.

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: fornecer contratos, ambiente Node e suporte isolado de testes usados pelas histórias.

Nenhuma história começa antes de T005–T008. Esta fase não cria tabelas de domínio nem endpoints.

- [X] T005 Definir fontes únicas de constantes em `packages/shared/src/constants.ts`: DocType “daily-log, architecture, meeting, snippet, reference, note.”; DocumentStatus “pending, indexed, failed.”; LinkType “explicit, semantic, entity.”; McpPermission “read, write.”; exportar tipos derivados sem enums SQL adicionais. Depende de T004.
- [X] T006 Configurar `packages/shared/src/index.ts` e os exports tipados de `packages/shared/package.json` para JS/declarations compilados e subpath @nexus/shared/node; manter o entrypoint principal portável, sem reexportar helpers Node ou fontes de outro workspace. Inicialmente exportar as constantes de T005; os schemas serão acrescentados nas respectivas histórias.
- [X] T007 Implementar `packages/shared/src/node.ts` com resolução absoluta do .env raiz ancorada no pacote shared e carregamento por process.loadEnvFile sem efeito colateral de importação, preservando precedência do ambiente do processo. Aceitar arquivo ausente quando as variáveis necessárias vierem do ambiente e oferecer diagnóstico sanitizado para falha de leitura; validar valores nas camadas consumidoras. Depende de T006.
- [X] T008 Implementar `apps/api/test/support/test-database.ts` e `apps/api/test/support/fixtures.ts`: provisionar banco próprio nexus_test_<sufixo> a partir de URL administrativa explícita, isolar URLs de subprocessos, fechar pools e remover somente o nome gerado pelo próprio harness em finally; permitir registro-prova sem tabelas de domínio, fixtures sintéticas com vetor não nulo e SAVEPOINT/transações independentes para erros esperados. Não remover volume nem banco de trabalho. Depende de T007; não importar schema de aplicação ainda inexistente.

**Checkpoint**: shared compila; módulos portáveis não importam Node; o suporte pode provisionar e limpar base descartável sem autenticação ou seed de negócio.

## Phase 3: User Story 1 - Preparar um ambiente local reproduzível (Priority: P1) — MVP da fundação

**Goal**: instalar o monorepo e iniciar banco persistente com configuração validada, sem migrations de domínio ou API de negócio.

**Independent Test**: instalar na raiz, executar Compose e verificar healthy; usar base-prova
própria para comparar um registro antes/depois do reinício sem remover volume. Validar erro
sanitizado para configuração ausente/inválida sem depender das seis tabelas ou do health.

### Tests for User Story 1

- [X] T009 [P] [US1] Escrever `apps/api/test/unit/environment.test.ts` cobrindo obrigatoriedade de DATABASE_URL, protocolos postgres/postgresql, NODE_ENV development/test/production, portas inteiras 1–65535, padrões locais, caminho raiz independente do cwd, precedência de variáveis do processo e diagnóstico sem URL/senha. Usar ambiente isolado e arquivos temporários sem editar .env do usuário; executar após T012–T014 e comprovar os cenários de US1.4.

### Implementation for User Story 1

- [X] T010 [P] [US1] Criar `docker-compose.yml` com serviço postgres, imagem pgvector/pgvector:pg17, container nexus-postgres, restart unless-stopped, porta ${POSTGRES_PORT:-5432}:5432, defaults POSTGRES_USER=nexus/POSTGRES_PASSWORD=nexus_dev/POSTGRES_DB=nexus, volume nexus_pgdata em /var/lib/postgresql/data e healthcheck pg_isready com intervalo 5s, timeout 5s e retries 5.
- [X] T011 [P] [US1] Criar `.env.example` com NODE_ENV=development, PORT=3000, POSTGRES_USER=nexus, POSTGRES_PASSWORD=nexus_dev, POSTGRES_DB=nexus, POSTGRES_PORT=5432 e DATABASE_URL=postgresql://nexus:nexus_dev@localhost:5432/nexus; documentar URL obrigatória sem fallback silencioso e atualização coordenada da URL ao mudar a porta.
- [X] T012 [US1] Implementar EnvSchema e DatabaseEnvSchema em `packages/shared/src/env.schema.ts` e exportá-los em `packages/shared/src/index.ts`; aplicar exatamente os domínios, limites e padrões de contracts/local-development.md, ignorando variáveis alheias do processo sem rejeitar PATH e afins. DATABASE_URL não ganha valor padrão; erros identificam campos, nunca valores. Depende de T009 e T011.
- [X] T013 [US1] Implementar adaptação em `apps/api/src/config/env.schema.ts`, consumindo os schemas e o helper Node do shared sem duplicação; fornecer validate síncrono do ConfigModule e caminho explícito do .env raiz. Garantir que valores do processo prevaleçam e que a projeção DatabaseEnvSchema fique disponível ao Drizzle. Depende de T012.
- [X] T014 [US1] Criar bootstrap mínimo em `apps/api/src/app.module.ts` e `apps/api/src/main.ts`, com ConfigModule global usando validate, reflect-metadata e porta validada; somente infraestrutura de inicialização, sem pool obrigatório, health ou rotas de dados nesta etapa. Configuração inválida deve encerrar com código não zero e mensagem sanitizada. Depende de T013.
- [X] T015 [US1] Executar T009, instalação/resolução dos workspaces, Compose healthy e persistência de registro-prova após stop/start sem remover volume; usar T008 em banco próprio, sem schema de domínio, e registrar comandos/resultados em `specs/001-fundacao-banco-dados/validation.md`. Verificar também porta configurável e ausência de credenciais Google/R2/IA; preservar .env existente. Depende de T010–T014.

**Checkpoint**: US1 entregue e verificável sem US2/US3. Este é um incremento da fundação,
não o MVP MCP utilizável, reservado à Spec 05. Continuar as próximas fases para concluir a Spec 01.

## Phase 4: User Story 2 - Estabelecer a base de dados completa (Priority: P1)

**Goal**: entregar as seis entidades, relações e índices por migrations reproduzíveis em banco zerado.

**Independent Test**: usar banco descartável e registros sintéticos; aplicar migrations duas
vezes, inspecionar catálogos e exercitar rejeições/exclusões sem iniciar Nest ou usar MCP.

### Tests for User Story 2

- [X] T016 [P] [US2] Escrever `apps/api/test/integration/migrations.test.ts` usando T008: banco sem extensão, primeira migration contendo vector antes de seu primeiro uso, reaplicação sem duplicar registros, seis tabelas públicas, colunas/nulidades/padrões, índices GIN/HNSW e seus parâmetros. Cobrir também aplicação quando vector já estiver habilitado; não exigir que o planner use HNSW em tabela pequena. Executar após T025.
- [X] T017 [P] [US2] Escrever `apps/api/test/integration/schema-integrity.test.ts` com constraints reais: unicidades simples/compostas, FKs inválidas, status e link_type inválidos, autorrelação, dimensão diferente de 768, campos opcionais e defaults. Cobrir hash repetido em posições distintas, posição igual em documentos diferentes, arestas direcionadas e cascatas de usuário/documento/token com auditorias preservadas por SET NULL; usar SAVEPOINT e vetores não nulos. Executar após T025.

### Implementation for User Story 2

Todas as seis tarefas de schema abaixo editam `schema.ts` e são sequenciais. Aplicar as
convenções comuns literais do modelo: “id uuid PRIMARY KEY DEFAULT gen_random_uuid()”,
“created_at” com padrão “now()” e “updated_at” sem trigger/atualização automática.
Não acrescentar CHECKs ou tabelas além do modelo; manter google_id imutável como contrato
futuro, sem afirmar que UNIQUE o implementa.

- [X] T018 [US2] Declarar users em `apps/api/src/database/schema.ts`, com unicidades google_id/email, todos os campos e restrições literais abaixo; usar tipos do shared quando aplicável e não implementar login ou trigger de identidade. Depende de T015.
  - `id`: tipo “uuid”; Nulo “não”; regra literal “Chave primária gerada.”
  - `google_id`: tipo “text”; Nulo “não”; regra literal “Único; identidade imutável como contrato de negócio.”
  - `email`: tipo “text”; Nulo “não”; regra literal “Único.”
  - `name`: tipo “text”; Nulo “sim”; regra literal “Sem padrão.”
  - `avatar_url`: tipo “text”; Nulo “sim”; regra literal “Sem padrão.”
  - `is_active`: tipo “boolean”; Nulo “não”; regra literal “true.”
  - `last_login_at`: tipo “timestamptz”; Nulo “sim”; regra literal “Sem padrão.”
  - `created_at`: tipo “timestamptz”; Nulo “não”; regra literal “now().”
  - `updated_at`: tipo “timestamptz”; Nulo “não”; regra literal “now().”

- [X] T019 [US2] Declarar documents em `apps/api/src/database/schema.ts` após users, preservando os campos abaixo, chk_documents_status e índices idx_documents_filters(user_id, environment, project, doc_type), idx_documents_date(user_id, doc_date) e idx_documents_metadata GIN(metadata). Usar “somente `pending`, `indexed`, `failed`.” para o CHECK e constantes compartilhadas para inferência; não mudar o padrão indexed nem criar storage/ingestão. Depende de T018.
  - `id`: tipo “uuid”; Nulo “não”; regra literal “Chave primária gerada.”
  - `user_id`: tipo “uuid”; Nulo “não”; regra literal “FK users.id, ON DELETE CASCADE.”
  - `r2_key`: tipo “text”; Nulo “não”; regra literal “Único globalmente; convenção futura inclui user_id.”
  - `title`: tipo “text”; Nulo “não”; regra literal “Sem padrão.”
  - `content_hash`: tipo “text”; Nulo “não”; regra literal “SHA-256 por contrato; sem CHECK adicional de formato.”
  - `environment`: tipo “text”; Nulo “não”; regra literal “Ambiente do documento.”
  - `project`: tipo “text”; Nulo “sim”; regra literal “Sem padrão.”
  - `doc_type`: tipo “text”; Nulo “não”; regra literal “note.”
  - `mime_type`: tipo “text”; Nulo “não”; regra literal “text/markdown.”
  - `doc_date`: tipo “date”; Nulo “sim”; regra literal “Sem padrão.”
  - `metadata`: tipo “jsonb”; Nulo “não”; regra literal “Objeto vazio.”
  - `status`: tipo “text”; Nulo “não”; regra literal “indexed; CHECK em pending/indexed/failed.”
  - `error_message`: tipo “text”; Nulo “sim”; regra literal “Sem padrão.”
  - `created_at`: tipo “timestamptz”; Nulo “não”; regra literal “now().”
  - `updated_at`: tipo “timestamptz”; Nulo “não”; regra literal “now().”

- [X] T020 [US2] Declarar document_chunks em `apps/api/src/database/schema.ts` com os campos abaixo, uq_chunks_doc_index UNIQUE(document_id, chunk_index), idx_chunks_doc_hash B-tree(document_id, chunk_hash) sem unicidade e idx_chunks_embedding_hnsw HNSW(embedding vector_cosine_ops) “com `m = 16`, `ef_construction = 64`.”; não adicionar CHECK de positividade nem geração de embeddings. Depende de T019.
  - `id`: tipo “uuid”; Nulo “não”; regra literal “Chave primária gerada.”
  - `document_id`: tipo “uuid”; Nulo “não”; regra literal “FK documents.id, ON DELETE CASCADE.”
  - `chunk_index`: tipo “integer”; Nulo “não”; regra literal “Posição no documento.”
  - `heading_path`: tipo “text”; Nulo “sim”; regra literal “Caminho de cabeçalhos.”
  - `content`: tipo “text”; Nulo “não”; regra literal “Conteúdo do bloco.”
  - `chunk_hash`: tipo “text”; Nulo “não”; regra literal “SHA-256 por contrato; não é único globalmente.”
  - `token_count`: tipo “integer”; Nulo “sim”; regra literal “Sem padrão.”
  - `embedding`: tipo “vector(768)”; Nulo “não”; regra literal “Dimensão obrigatória.”
  - `created_at`: tipo “timestamptz”; Nulo “não”; regra literal “now().”

- [X] T021 [US2] Declarar document_links em `apps/api/src/database/schema.ts` com os campos abaixo, uq_links_source_target_type UNIQUE(source_document_id, target_document_id, link_type), idx_links_source/idx_links_target, chk_links_type “somente `explicit`, `semantic`, `entity`.” e chk_links_no_self “`source_document_id <> target_document_id`.”; não criar job de grafo nem presumir simetria ou faixa adicional de weight. Depende de T020.
  - `id`: tipo “uuid”; Nulo “não”; regra literal “Chave primária gerada.”
  - `source_document_id`: tipo “uuid”; Nulo “não”; regra literal “FK documents.id, ON DELETE CASCADE.”
  - `target_document_id`: tipo “uuid”; Nulo “não”; regra literal “FK documents.id, ON DELETE CASCADE.”
  - `link_type`: tipo “text”; Nulo “não”; regra literal “CHECK em explicit/semantic/entity.”
  - `weight`: tipo “real”; Nulo “não”; regra literal “1.0.”
  - `created_at`: tipo “timestamptz”; Nulo “não”; regra literal “now().”

- [X] T022 [US2] Declarar mcp_tokens em `apps/api/src/database/schema.ts` com os campos abaixo, token_hash único e idx_mcp_tokens_user(user_id); allowed_environments obrigatório sem default e permissions com o default literal fornecido. Não criar campo de token completo, emissão/revogação, guard ou CLI/seed. Depende de T021.
  - `id`: tipo “uuid”; Nulo “não”; regra literal “Chave primária gerada.”
  - `user_id`: tipo “uuid”; Nulo “não”; regra literal “FK users.id, ON DELETE CASCADE.”
  - `name`: tipo “text”; Nulo “não”; regra literal “Nome da máquina/token.”
  - `token_prefix`: tipo “text”; Nulo “não”; regra literal “Prefixo identificável.”
  - `token_hash`: tipo “text”; Nulo “não”; regra literal “SHA-256 único; sem token em texto puro.”
  - `allowed_environments`: tipo “text[]”; Nulo “não”; regra literal “Sem padrão.”
  - `permissions`: tipo “text[]”; Nulo “não”; regra literal “ARRAY['read', 'write']::text[].”
  - `is_active`: tipo “boolean”; Nulo “não”; regra literal “true.”
  - `expires_at`: tipo “timestamptz”; Nulo “sim”; regra literal “NULL representa ausência de expiração.”
  - `last_used_at`: tipo “timestamptz”; Nulo “sim”; regra literal “Sem padrão.”
  - `created_at`: tipo “timestamptz”; Nulo “não”; regra literal “now().”

- [X] T023 [US2] Declarar mcp_audit_logs em `apps/api/src/database/schema.ts` com os campos abaixo e idx_audit_user_created(user_id, created_at); preservar user_id/token_id nulos quando os registros referenciados forem removidos, sem logging MCP em runtime. Depende de T022.
  - `id`: tipo “uuid”; Nulo “não”; regra literal “Chave primária gerada.”
  - `user_id`: tipo “uuid”; Nulo “sim”; regra literal “FK users.id, ON DELETE SET NULL.”
  - `token_id`: tipo “uuid”; Nulo “sim”; regra literal “FK mcp_tokens.id, ON DELETE SET NULL.”
  - `tool_name`: tipo “text”; Nulo “não”; regra literal “Sem padrão.”
  - `payload`: tipo “jsonb”; Nulo “sim”; regra literal “Objeto por contrato TypeScript.”
  - `latency_ms`: tipo “integer”; Nulo “sim”; regra literal “Sem padrão.”
  - `created_at`: tipo “timestamptz”; Nulo “não”; regra literal “now().”

- [X] T024 [US2] Configurar `apps/api/drizzle.config.ts` com schema ./src/database/schema.ts, saída ./drizzle, dialect postgresql, strict=true e verbose=true; carregar .env raiz via shared/node, validar DatabaseEnvSchema e usar DATABASE_URL sem non-null assertion nem exposição de credenciais. Preservar scripts db:* e prehooks de shared em `apps/api/package.json`. Depende de T023 e T013.
- [X] T025 [US2] Gerar a migration inicial em `apps/api/drizzle/0000_foundation.sql` e metadados em `apps/api/drizzle/meta/` com npm run db:generate -w @nexus/api -- --name=foundation; inserir “CREATE EXTENSION IF NOT EXISTS vector;” antes do primeiro uso de vector e preservar separadores do Kit. Entregar SQL, journal e snapshots juntos; usar generate/migrate, nunca push ou init script externo. Depende de T024.
- [X] T026 [US2] Executar T016/T017 em base própria, aplicar npm run db:migrate duas vezes e confirmar que npm run db:generate com schema inalterado não propõe diff; verificar ausência de FTS e schema público com exatamente seis tabelas de domínio, além do journal interno permitido. Registrar resultados de catálogos, constraints e reconexão em `specs/001-fundacao-banco-dados/validation.md`; não reescrever histórico já aplicado. Depende de T025.

**Checkpoint**: US2 funciona com somente o banco; US1 permanece válido. Nenhuma rota de dados,
consulta vetorial, autorização ou ingestão foi antecipada.

## Phase 5: User Story 3 - Verificar a prontidão e encerrar a API (Priority: P2)

**Goal**: conectar Nest ao modelo tipado, oferecer GET /health confiável e fechar o pool no encerramento.

**Independent Test**: executar unidades e HTTP real contra banco isolado; verificar 200,
503 por dependência/versão, versão real, perda/recuperação e encerramento por app.close/SIGINT/SIGTERM.

### Tests for User Story 3

- [X] T027 [P] [US3] Escrever `apps/api/test/unit/health.test.ts` para SELECT 1 e consulta de extversion em toda chamada, comparação numérica de 0.8.0/0.10.0/0.7.4/versão ilegível, extensão ausente, timeout/erro do driver e falha após sucesso anterior; conferir ausência de mensagens brutas ou credenciais. Depende de T026; executar após T034.
- [X] T028 [P] [US3] Escrever `apps/api/test/unit/health-contract.test.ts` e helper `apps/api/test/support/http.ts` com TestingModule e pipeline HTTP em memória para validar corpos e status de contracts/health.openapi.yaml, Cache-Control no-store, GET /health sem autenticação e ausência de rotas de dados; comparar as respostas com schemas Zod do shared. Depende de T026; executar após T036.
- [X] T029 [P] [US3] Escrever `apps/api/test/integration/health.test.ts` com T008: HTTP 503 PGVECTOR_MISSING antes da migration na base própria, HTTP 200 com versão real após migrate e HTTP 503 DATABASE_UNAVAILABLE em conexão isolada inacessível/rejeitada. Não parar banco de trabalho nem instalar versão antiga; verificar término da falha dentro do orçamento externo de 10s. Depende de T026; executar após T036.
- [X] T030 [P] [US3] Escrever `apps/api/test/integration/shutdown.test.ts` e fixture de processo em `apps/api/test/support/application-process.ts`, com verificação isolada de DI/shutdown em `apps/api/test/unit/database-lifecycle.test.ts`: abrir conexões reais, exercitar app.close e processos filhos com SIGINT/SIGTERM, observar saída limpa, zero conexões remanescentes desses processos e nova conexão funcional. Identificar conexões por processo/base de teste sem afetar outras APIs. Depende de T026; executar após T036.

### Implementation for User Story 3

- [X] T031 [US3] Implementar respostas em `packages/shared/src/health.schema.ts` e reexportar em `packages/shared/src/index.ts`, refletindo integralmente contracts/health.openapi.yaml: sucesso status ok/database connected/versão real e falhas DATABASE_UNAVAILABLE, PGVECTOR_MISSING, PGVECTOR_UNSUPPORTED com nulidade e mensagens fixas correspondentes. Não importar APIs Node no entrypoint portável. Depende de T027/T028 para os contratos de teste escritos.
- [X] T032 [US3] Implementar `apps/api/src/database/database.provider.ts` com tokens PG_POOL e DRIZZLE_DB, tipo DrizzleDb baseado no schema completo, um único Pool por aplicação e factory Drizzle derivada dele; configurar application_name nexus-api, max=10, connectionTimeoutMillis=2000, query_timeout=2000 e statement_timeout=2000. Tratar pool.error com log sanitizado, sem consulta de bootstrap que impeça health 503. Depende de T023 e T031.
- [X] T033 [US3] Implementar `apps/api/src/database/database.module.ts` global, exportando DRIZZLE_DB e mantendo referência injetada ao mesmo PG_POOL; OnApplicationShutdown deve aguardar pool.end(), sem usar allowExitOnIdle como substituto. Depende de T032.
- [X] T034 [US3] Implementar `apps/api/src/health/health.service.ts` com DRIZZLE_DB real: executar SELECT 1 e buscar extversion em pg_extension para extname=vector a cada chamada, aceitar versão numérica >=0.8.0 e classificar falhas conforme o contrato Zod. Não cachear resultado, fixar versão no código de resposta ou devolver erro bruto; falha de query/timeout resulta em DATABASE_UNAVAILABLE. Depende de T033 e T031.
- [X] T035 [US3] Implementar `apps/api/src/health/health.controller.ts` e `apps/api/src/health/health.module.ts` expondo somente GET /health sem autenticação, HTTP 200 para sucesso e 503 para as falhas controladas, Content-Type application/json e Cache-Control no-store. Depende de T034.
- [X] T036 [US3] Integrar DatabaseModule/HealthModule em `apps/api/src/app.module.ts` e habilitar hooks SIGINT/SIGTERM em `apps/api/src/main.ts`; preservar validação de ambiente e permitir que configuração válida com banco indisponível inicie a API para responder 503. Confirmar que app.close aciona a mesma liberação de pool. Depende de T035.
- [X] T037 [US3] Executar npm run build:api e os comandos test:unit/test:integration definidos em `apps/api/package.json`, incluindo T027–T030; confirmar metadata de decorators, contratos compartilhados disponíveis sem build manual anterior e zero erros/warnings de tipagem. Registrar resultados em `specs/001-fundacao-banco-dados/validation.md`. Depende de T036.
- [X] T038 [US3] Seguir o cenário real do `specs/001-fundacao-banco-dados/quickstart.md`: observar 200, parar/iniciar o postgres sem remover volume, observar 503 e recuperação para 200 sem reiniciar API, depois encerrar a API e confirmar pool fechado. Registrar versão real e evidência de recuperação/encerramento em `specs/001-fundacao-banco-dados/validation.md`, sem segredos. Depende de T037.

**Checkpoint**: as três histórias estão verificadas. A Spec 01 oferece apenas a fundação e
health; o servidor MCP e o primeiro usuário/token continuam nas specs próprias.

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: consolidar documentação e evidências da entrega completa sem ampliar o escopo.

- [X] T039 Atualizar `README.md`, `.env.example` e `specs/001-fundacao-banco-dados/quickstart.md` com pré-requisitos efetivamente utilizados, comandos raiz, build automático de shared, baseline de versões, geração inicial/aplicação de migrations, testes isolados e limites do health. Explicar que a extensão já está na migration entregue e que reinício preserva volume; manter comandos documentados executáveis. Depende de T038.
- [X] T040 Validar instalação limpa em diretório temporário contendo os manifests, lockfile e fontes desta entrega, sem remover artefatos do workspace do usuário: npm install, build:api, db:generate/db:migrate com prehooks, unidades e migrations reais em base descartável; iniciar e encerrar db:studio para verificar seu carregamento. Registrar evidências de SC-001–SC-007 em `specs/001-fundacao-banco-dados/validation.md`. Repetir somente para comprovar a primeira execução após todas as integrações, não para ampliar a suíte. Depende de T039.
- [X] T041 Revisar aderência final de `apps/api/src/`, `packages/shared/src/`, `apps/api/drizzle/` e `specs/001-fundacao-banco-dados/validation.md` à constituição, FR-001–FR-022 e aos contratos; confirmar seis tabelas, HNSW/GIN, pool único, schemas compartilhados, ausência de rotas/serviços futuros e inexistência de token em texto puro no schema. Vincular cada resultado de aceite à evidência e concluir os marcadores de `specs/001-fundacao-banco-dados/tasks.md` somente após verificações passarem. Depende de T040.

## Dependencies & Execution Order

### Phase Dependencies

```text
T001 -> {T002, T003} -> T004
T004 -> T005 -> T006 -> T007 -> T008
T008 -> US1 (T009-T015)
US1 -> US2 (T016-T026)
US2 -> US3 (T027-T038)
US3 -> Revisão final (T039-T041)
```

### User Story Dependencies

| História | Pré-requisitos | Incremento e validação isolada |
| --- | --- | --- |
| US1 — P1 | Setup e Foundational | Instalação + configuração + Compose/volume, sem tabelas de domínio ou API de dados. |
| US2 — P1 | US1 validada; usa ambiente e harness prontos | Migrations e integridade com somente PostgreSQL, sem Nest em execução. |
| US3 — P2 | US2 validada; usa schema completo e banco migrado | Health/lifecycle com testes HTTP/DI isolados e banco próprio. |
| Revisão final | Todas as histórias | Reprodutibilidade completa e rastreabilidade do aceite. |

Independência aqui significa possibilidade de verificar cada incremento sem executar
comportamentos das histórias posteriores. As dependências de infraestrutura e schema são
reais e não permitem implementar as três histórias integralmente ao mesmo tempo.

### Within Each User Story

- Escrever testes previstos antes do comportamento correspondente; executá-los assim que
  as dependências estiverem disponíveis e distinguir falha de contrato de falha de tooling.
- Manter modelo antes de adaptador, adaptador antes de serviço e serviço antes de endpoint.
- Nenhum checkpoint declara conclusão até os comandos e critérios da história passarem.
- T018–T023 não têm [P]: compartilham schema.ts e seguem a ordem das FKs.
- T025 só segue após as seis tabelas e config; T026 precisa de T016/T017 escritos.
- T037 precisa de T027–T030 escritos e de toda a integração até T036.
- validation.md é atualizado sequencialmente nos checkpoints; não é alvo de tarefas paralelas.

### Parallel Opportunities

- Janela de Setup após T001: T002 e T003 em arquivos distintos.
- Janela de US1 após T008: T009, T010 e T011; escrita de testes, Compose e exemplo env.
- Janela de US2 após T015: T016 e T017; testes diferentes, sem edição concorrente do schema.
- Janela de US3 após T026: T027, T028, T029 e T030; arquivos de teste/suporte distintos.
- Onze tarefas têm [P]. Isso indica quatro janelas possíveis, não execução paralela automática
  nem autorização para ignorar fases. Restante sequencial por dependências ou arquivos compartilhados.

## Parallel Example: User Story 1

```text
Pré-requisito: T001-T008 concluídas.
T009: apps/api/test/unit/environment.test.ts
T010: docker-compose.yml
T011: .env.example
Depois: T012 -> T013 -> T014 -> T015.
```

## Parallel Example: User Story 2

```text
Pré-requisito: US1 concluída em T015.
T016: apps/api/test/integration/migrations.test.ts
T017: apps/api/test/integration/schema-integrity.test.ts
Depois: T018 -> T019 -> T020 -> T021 -> T022 -> T023 -> T024 -> T025 -> T026.
```

## Parallel Example: User Story 3

```text
Pré-requisito: US2 concluída em T026.
T027: apps/api/test/unit/health.test.ts
T028: apps/api/test/unit/health-contract.test.ts
T029: apps/api/test/integration/health.test.ts
T030: apps/api/test/integration/shutdown.test.ts + test/support/application-process.ts
Depois: T031 -> T032 -> T033 -> T034 -> T035 -> T036 -> T037 -> T038.
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Concluir T001–T008 para fornecer ferramentas e suporte comuns.
2. Concluir US1 em T015 e demonstrar instalação, configuração e persistência local isoladas.
3. Validar o incremento antes de seguir. US1 é MVP da fundação; não conclui a Spec 01 nem
   antecipa o marco MCP utilizável da Spec 05.

### Incremental Delivery

1. US1 torna o ambiente reproduzível.
2. US2 estabelece as seis entidades e sua integridade, sem endpoints de negócio.
3. US3 conecta a API e demonstra saúde e encerramento reais.
4. T039–T041 concluem documentação, primeira execução e evidências de todos os critérios.

### Parallel Team Strategy

Usar apenas as quatro janelas descritas quando houver equipe disponível. Fora delas,
manter um responsável por arquivo compartilhado e avançar sequencialmente. Esta geração
não inicia agentes de implementação nem executa as tarefas.

## Validação complementar automatizada

As verificações ainda pendentes de T015, T038 e T040 podem ser executadas por
`node scripts/validate-foundation.mjs` em terminal com acesso a Docker/rede local.
O script usa bancos e diretório próprios, reinicia somente postgres do Compose,
verifica 200→503→200 sem reiniciar a API, confere persistência do registro-prova,
executa a instalação limpa e inicia/encerra Studio. Salva o resultado em
`specs/001-fundacao-banco-dados/foundation-smoke-results.json`.
Não altera marcadores de tarefas ou checklists automaticamente.

## Requirement Coverage

| Requisitos | Tarefas de implementação/verificação |
| --- | --- |
| FR-001–FR-003 | T001–T007, T014–T015 e T040: workspaces, comandos e fronteiras. |
| FR-004–FR-005 | T010–T011 e T015: Compose, exemplo env e persistência. |
| FR-006–FR-007 | T005–T007, T009, T012–T013 e T024: Zod, carregamento e validação. |
| FR-008–FR-010 | T016, T018–T026 e T040: seis entidades, histórico e geração sem diff. |
| FR-011–FR-015 | T017–T023 e T026: unicidades, domínios, FKs, exclusões e índices. |
| FR-016–FR-017 | T030, T032–T033, T036–T038: DI global e ciclo de vida. |
| FR-018–FR-019 | T027–T029, T031, T034–T038: consultas reais e contrato HTTP. |
| FR-020 | T002, T006, T037 e T040: build strict e primeira execução. |
| FR-021–FR-022 | T008, T015, T026, T038 e T041: isolamento de testes e escopo da fundação. |

| Resultado mensurável | Evidência a registrar em validation.md |
| --- | --- |
| SC-001 | T015 e T040: fluxo local completo sem credenciais externas. |
| SC-002 | T016–T017 e T026: seis entidades e regras verificadas no banco real. |
| SC-003 | T016/T026: segunda aplicação preserva registros sem duplicar estrutura. |
| SC-004 | T027–T029 e T038: todos os estados de saúde, sem falso positivo. |
| SC-005 | T015/T038: registro-prova preservado após reinício real do container. |
| SC-006 | T030 e T038: encerramento aguardado, zero conexões remanescentes. |
| SC-007 | T037/T040: build iniciado na raiz sem etapa manual de shared. |

## Notes

- Total: 41 tarefas — Setup 4; Foundational 4; US1 7; US2 11; US3 12; revisão final 3.
- Todas as tarefas têm checkbox, ID e caminho; tarefas de histórias têm o rótulo correspondente.
- Os 57 campos das seis entidades foram transcritos com tipo, nulidade e regra literal;
  manter também as restrições de índices e FKs descritas em cada tarefa.
- Tipagem de enum/JSONB não adiciona validação SQL. Não introduzir CHECKs extras, RLS,
  triggers de identidade ou updated_at, seed de negócio ou regras de autorização antecipadas.
- Preservar .env do usuário e arquivos não relacionados; testes usam somente bancos próprios.
- Toda alteração de banco usa generate/migrate. Migrations aplicadas não são reescritas.
- A geração de tasks.md termina aqui; implementação começa com `$speckit-implement`.
