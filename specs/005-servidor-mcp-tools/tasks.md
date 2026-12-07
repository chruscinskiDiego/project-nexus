---
description: 'Tarefas executáveis da Spec 05 — Servidor MCP & Tools Core'
---

# Tasks: Spec 05 — Servidor MCP & Tools Core

**Input**: Artefatos em `specs/005-servidor-mcp-tools/`; seleção explícita do usuário: `005`.

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [restrições de origem](constraints.md), [contratos](contracts/mcp-tools.md), [HTTP](contracts/mcp-http.openapi.json), [schemas](contracts/mcp-tools.schema.json), [serviços internos](contracts/internal-services.md), [quickstart.md](quickstart.md) e [constituição 3.0.0](../../.specify/memory/constitution.md).

**Governança**: C1 da análise da Spec 05 remediado pela emenda constitucional 3.0.0 aprovada em 2026-12-06. Mantidos o padrão de dez resultados, o máximo público de vinte, o máximo efetivo min(20, MCP_MAX_SEARCH_LIMIT) e T024 com override20; nenhuma tarefa adicionada, removida ou executada por essa remediação.

**Created**: 2026-12-06. **Estado**: 66/66 tarefas concluídas; implementação, gates locais e aceites consolidados em [validation.md](validation.md). O ciclo R2/Gemini real foi executado pelo operador e corroborado pelo agente por leituras restritas. Branch Git existente: `feat/genkit`.

**Tests**: Exigidos expressamente por FR-030/FR-031 e SC-001–SC-010. Escrever os testes de cada comportamento antes da implementação relacionada; observar falha funcional quando o comportamento ainda estiver ausente. Testes de contrato já satisfeitos podem registrar cobertura sem introduzir regressão artificial. Compilação isolada não substitui execução. Usar node:test/fixtures atuais; R2/Gemini fake em testes automáticos e PostgreSQL temporário nas integrações.

**Organization**: Setup, fundação, cinco fases por história em ordem de prioridade e acabamento. Componentes compartilhados ficam na fundação; comportamento de domínio em sua história. Cada checkpoint identifica o que já pode ser demonstrado e distingue módulo de teste de endpoint integrado à aplicação principal.

## Format: `[ID] [P?] [Story] Description`

- `[P]` indica trabalho em arquivos distintos que pode ocorrer em paralelo **depois de cumprir os pré-requisitos declarados**. Não autoriza editar o mesmo arquivo ou executar gates/mutações de dependências concorrentemente.
- `[US1]`–`[US5]` correspondem às histórias da spec; setup, fundação e acabamento não têm rótulo de história.
- Caminhos são relativos à raiz. As citações em tarefas de contrato preservam literalmente restrições de [data-model.md](data-model.md); limites e refinamentos adicionais vêm dos schemas e contratos vinculados.
- Checklists de qualidade são revisão documental, não implementação. Consultar `checklists/requirements.md` sem alterar seus marcadores durante implement.

## Phase 1: Setup — Shared Infrastructure

**Purpose**: Preparar dependência, fixtures e registro das evidências sem alterar contratos de specs anteriores.

- [X] T001 Conferir `specs/005-servidor-mcp-tools/checklists/requirements.md`, `specs/005-servidor-mcp-tools/plan.md`, `.specify/memory/constitution.md` e o estado Git; iniciar `specs/005-servidor-mcp-tools/validation.md` com baseline, versões e gates planejados, separando provas locais, pesquisa, testes reais e confirmações do operador. Reutilizar seis tabelas sem migration; preservar `.env` e alterações preexistentes.
- [X] T002 Instalar `@modelcontextprotocol/sdk@1.32.2` com versão exata em `apps/api/package.json` e `package-lock.json`; incluir `dist-test/src/mcp/*.spec.js` em test:unit, preservando os globs anteriores e o runner de integração. Manter Zod4.6.7, alias zod-genkit e SDKs atuais; não executar instalação/mutação do lockfile em paralelo.
- [X] T003 [P] Criar `apps/api/test/support/mcp-fixtures.ts` com dois usuários, tokens read/write/read+write, estados revogado/expirado/inativo, múltiplos ambientes, notas indexed/pending/failed com/sem projeto e vetores unitários com similaridades distintas; ampliar o S3 fake para GET com ETag, CAS, conflitos e resultados ambíguos sem serviços reais. Contextos respeitam a restrição “`userId`/`tokenId` UUID; `allowedEnvironments` não vazio, único e canônico conforme Spec02; permissions read e/ou write.”
- [X] T004 [P] Preparar os perfis sintéticos existentes em `apps/api/test/support/auth-fixtures.ts` e `apps/api/test/support/install-auth-env.ts` para os defaults MCP e autoridade de teste, preservando seed/storage reduzidos; manter estes arquivos separados das fixtures de T003 e do ledger de T001. O futuro pool de locks deve ser substituído pelo banco temporário e nenhum token/chave real pode entrar em fixtures.

## Phase 2: Foundational — Blocking Prerequisites

**Purpose**: Contratos, configuração, erros e autorização compartilhados. Nenhuma história começa antes de T013.

- [X] T005 [P] Escrever `apps/api/test/unit/mcp-contract.test.ts` para schemas de entrada/saída/erro: trim, campos extras recusados, limites, enum de docType, UUIDs, nulabilidade, calendário0001–9999, count/matches e contagens inteiras. Usar `specs/005-servidor-mcp-tools/contracts/mcp-tools.schema.json` como referência; cobrir datas impossíveis, anos0001/0099, bissexto, número não finito e ausência de seletor de identidade.
- [X] T006 [P] Escrever `apps/api/test/unit/mcp-environment.test.ts` para defaults, faixas, fuso inválido e `defaultLimit <= min(20, configuredMax)`, incluindo max configurado50 que não amplia contrato público20 e URLs canônicas com esquema inválido; provar que schemas reduzidos de seed/storage em `packages/shared/src/env.schema.ts` continuam independentes das novas variáveis.
- [X] T007 Implementar inputs estritos Zod4 em `packages/shared/src/schemas/mcp-tools.schema.ts`, reusando docTypeSchema e sem migrar Zod Genkit. Preservar literalmente: “Consulta após trim de2–1.000; environment1–60 e project1–100 opcionais; docType do enum existente; limit inteiro1–20; minSimilarity finito0–1.” Para escrita: “Resumo após trim de3–8.000; ambiente obrigatório1–60, projeto opcional1–100, data opcional gregoriana YYYY-MM-DD dos anos0001–9999, tags opcionais até20 strings com trim e mínimo1.” Para listagem: “Input: environment opcional1–60 após trim.” Refinar calendário sem modificar o schema antigo da Spec03; tags mantêm o limite de tamanho de domínio não especificado, e todos os campos desconhecidos são recusados.
- [X] T008 Implementar outputs, McpToolErrorPayload e tipos inferidos em `packages/shared/src/schemas/mcp-tools.schema.ts`, reexportando em `packages/shared/src/index.ts`. Preservar: “count é tamanho da lista, máximo20”; “Cada match tem documentId UUID, title, r2Key, environment, project nullable, docType, docDate nullable, headingPath nullable, content e similarity numérica.” No resultado de escrita: “Resultado: r2Key, relativePath, date, environment, project nullable, createdNewFile e indexedChunks inteiro não negativo.” Em projetos: “Output `{ allowedEnvironments, projects }`” e “Cada projeto é par environment/project, documentCount positivo e lastUpdatedAt ISO.” Validar campos obrigatórios, enum existente de notas, datas, números finitos, lista máxima20 e coerência count/matches; copiar exatamente os13 códigos, estágios e campos requeridos/opcionais do contrato de erro, incluindo “Em log_work, incluir saved boolean/null e indexed boolean quando há estado de persistência relevante; caminhos somente após validação de escopo.”
- [X] T009 Atualizar `.env.example` e `packages/shared/src/env.schema.ts` com MCP_DEFAULT_SIMILARITY_THRESHOLD numérico0–1/default0.65, MCP_DEFAULT_SEARCH_LIMIT inteiro1–20/default10, MCP_MAX_SEARCH_LIMIT inteiro1–50/default20 e MCP_DEFAULT_TIMEZONE string não vazia/defaultAmerica/Sao_Paulo; validar fuso com Intl e a relação dos limites antes de servir requests. `apps/api/src/config/env.schema.ts` permanece fachada; URLs canônicas de Host/Origin devem ser HTTP/HTTPS válidas, sem criar validação divergente ou novas variáveis obrigatórias.
- [X] T010 [P] Criar erro tipado em `apps/api/src/mcp/mcp-tool.error.ts` e portas internas específicas em `apps/api/src/mcp/mcp-runtime.contracts.ts` para executor das três ferramentas e escritor de auditoria, usando os tipos compartilhados de T008 e tokens DI explícitos. Preservar “`saved:null` significa resultado desconhecido, não ausência confirmada.” Não acoplar o factory a classes concretas ainda não entregues, não expor credenciais nem ocultar incompatibilidade com any/casts; as portas permitem testar transporte isolado e serão ligadas aos serviços reais em T056.
- [X] T011 [P] Escrever `apps/api/src/mcp/mcp-authorization.spec.ts` para read/write independentes, trim+lowercase antes de autorizar ambiente explícito, ausência de ampliação de escopo, ambiente omitido limitado ao token e recusa antes de chamar executores externos; usar os contextos válidos e inválidos controlados de `apps/api/test/support/mcp-fixtures.ts`.
- [X] T012 Implementar as funções compartilhadas de autorização em `apps/api/src/mcp/mcp-authorization.ts`, reutilizadas pelos métodos de domínio e pelo adaptador; usuário/token vêm somente do contexto validado e nunca de argumentos. Não renomear ambiente indexado com lower(d.environment), não modificar o guard da Spec02 nem confundir write com read.
- [X] T013 Executar build de `packages/shared` e `apps/api` e os unitários de fundação pelos scripts existentes em `apps/api/package.json`; registrar vermelho/verde aplicável, descoberta efetiva do novo glob, códigos e compatibilidade dos contratos em `specs/005-servidor-mcp-tools/validation.md`. Fundação pronta exige T005/T006/T011 verdes, sem declarar transporte/ferramentas já implementados.

**Checkpoint**: contratos e autorização prontos. Nenhuma tabela, sessão, fila ou recurso de specs futuras introduzido.

## Phase 3: User Story 1 — Conectar meu assistente à memória autorizada (Priority: P1)

**Goal**: Inicialização, descoberta de três tools, autenticação e isolamento stateless com lifecycle seguro.

**Independent Test**: SDK Client real contra Nest de teste, guard real e banco temporário; executores/auditor controlados fornecidos por portas DI. Provar contratos sem depender de notas ou handlers de domínio ainda não implementados. Essa etapa é um marco de conexão, não o MVP completo.

### Tests for User Story 1

- [X] T014 [P] [US1] Escrever `apps/api/test/unit/mcp-sdk-compatibility.test.ts` com SDK1.32.2, schemas Zod4 reais e imports públicos para initialize2025-11-25, tools/list com input/outputSchema e equivalência texto/structuredContent; testar output inválido, input de negócio recusado antes do executor e auditor chamado uma vez, sem campos privados do SDK ou mistura de Zod3/4. Verificar arguments ausente tratado como objeto vazio, recusa de params.task/task augmentation e aceitação dos metadados normais de protocolo suportados pelo SDK.
- [X] T015 [P] [US1] Escrever `apps/api/test/integration/mcp-http.test.ts` para POST sem token/revogado/expirado/inativo/JWT web401, autenticação indisponível503, duas identidades e chamadas intercaladas, initialize200 sem sessão, initialized202 e três tools mesmo com token restrito; revogar token após uma chamada válida e provar rejeição na próxima requisição. Cobrir Accept406, Content-Type415, versão não suportada400, arrays/batches400, JSON/envelopes inválidos, corpo acima do limite existente413, métodos JSON-RPC/tools desconhecidos e GET/DELETE autenticados405/Allow:POST ou sem credencial401.
- [X] T016 [P] [US1] Escrever `apps/api/src/mcp/mcp-http-policy.spec.ts` para Host bruto canônico com porta, Host ausente/duplicado/malformado, Origin ausente permitido e Origin inválido/duplicado/null negado403; confirmar que req.hostname e X-Forwarded-* não ampliam autoridade e que WEB_APP_URL só adiciona sua origem configurada.
- [X] T017 [P] [US1] Escrever `apps/api/test/integration/mcp-http-lifecycle.test.ts` para sucesso, falha em connect/handleRequest, fechamento antecipado, finish/close repetidos e headers já enviados; provar cleanup idempotente, ausência de sessão/cache e nenhuma dupla resposta, sem encerrar AppModule ou destacar escrita de diário em background.

### Implementation for User Story 1

- [X] T018 [US1] Implementar `apps/api/src/mcp/mcp-http-policy.ts` a partir de GOOGLE_CALLBACK_URL.host/origin e WEB_APP_URL.origin confiáveis; recusar Host/Origin inválidos conforme T016, aceitar máquina sem Origin e exigir proxy preservando Host canônico. Não confiar em forwarded headers, liberar aliases/portas arbitrárias ou abrir CORS genérico.
- [X] T019 [US1] Implementar `apps/api/src/mcp/mcp-server.factory.ts` com instância e contexto imutável por request, registro tipado das três tools e substituição pública de tools/call por `server.server.setRequestHandler(CallToolRequestSchema, handler)`. Usar portas de T010: medir antes da validação de negócio, safeParse estrito, autorização, executor, validação de output, texto+structuredContent idênticos e tentativa única de auditoria em finally; falha do gancho de auditoria preserva resultado principal. Input inválido de tool conhecida é erro auditado; nome desconhecido/envelope inválido é protocolo; tratar arguments ausente como objeto vazio, rejeitar params.task/task augmentation preservando metadados normais de protocolo e não anunciar resources/prompts/tasks ou usar mapas privados.
- [X] T020 [US1] Implementar `apps/api/src/mcp/mcp.controller.ts` com POST exclusivamente McpTokenGuard/McpContext, política de T018, um McpServer/transporte por request, sessionIdGenerator undefined, enableJsonResponse true, @Res direto e no-store. Recusar batches antes de criar servidor; conectar/delegar req.body; instalar finish/close/catch idempotentes antes de connect, sem dupla escrita ou fechamento de pools. GET/DELETE com mesmo guard retornam405/Allow:POST para credencial válida; manter cabeçalhos e erros do contrato HTTP.
- [X] T021 [US1] Criar `apps/api/test/support/mcp-app.ts` para montar Nest de teste com controller/factory reais e portas de executor/auditor controladas, reutilizando fixtures/guards/DB temporário; configurar autoridade de teste coerente com as requisições e facilitar override por ferramenta. Não ligar handlers fake ou placeholders ao `apps/api/src/app.module.ts`; integração de produção aguarda T056/T057.
- [X] T022 [US1] Executar T014–T017 usando `apps/api/package.json` e o helper T021, com SDK real e sem R2/Gemini reais; registrar handshake, três schemas,401/403/405/406/415/202, duas identidades e cleanup em `specs/005-servidor-mcp-tools/validation.md`. Distinguir endpoint no módulo de teste do futuro endpoint integrado ao AppModule.

**Checkpoint**: US1 demonstrável isoladamente com executores de teste; nenhuma resposta fake é publicada na aplicação principal.

## Phase 4: User Story 2 — Consultar conhecimento relevante sem expor outros ambientes (Priority: P1)

**Goal**: Busca semântica com contexto, filtros, corte, limites e isolamento.

**Independent Test**: Coleção vetorial determinística com dois usuários, múltiplos ambientes e mais de vinte candidatos; consulta pelo serviço e pelo adaptador MCP de teste.

### Tests for User Story 2

- [X] T023 [P] [US2] Escrever os cenários de busca em `apps/api/src/mcp/mcp-tools.service.spec.ts`: read obrigatório, ambiente negado sem embedding/SQL, filtro omitido preservando escopo, embedQuery antes de abrir transação, SET LOCAL e SELECT no mesmo tx, limite/corte/defaults, retorno vazio versus erro externo e arredondamento somente após elegibilidade.
- [X] T024 [P] [US2] Escrever `apps/api/test/integration/mcp-search.test.ts` com PostgreSQL temporário e vetores de similaridade conhecida, parâmetros contendo aspas, documentos indexed/pending/failed, usuários/ambientes cruzados e chunks repetidos por nota; provar default10, override20, máximo operacional menor, limite negado sem geração, nullable/date runtime e ausência de SET LOCAL residual após commit/rollback. Não exigir HNSW em EXPLAIN de tabela pequena.
- [X] T025 [P] [US2] Escrever `apps/api/test/unit/mcp-search-contract.test.ts` com factory/SDK e schema compartilhado para respostas matches/count, tipos/nulabilidade, erro de saída e texto/structuredContent equivalentes; demonstrar que campos extras/identidade e input inválido não chegam ao executor e não geram resultado falso vazio.

### Implementation for User Story 2

- [X] T026 [US2] Implementar searchMemory em `apps/api/src/mcp/mcp-tools.service.ts`, autorizando antes de embedQuery e gerando vetor768d/L2 pelo serviço existente antes da tx. Executar SET LOCAL hnsw.iterative_scan=strict_order e SELECT parametrizado pelo mesmo tx: usuário/status indexed/ANY(ambientes) e todos os filtros, corte real antes do arredondamento, ORDER BY distância ASC e LIMIT; usar sql.param para array, JSON.stringify(vector)::vector e nunca sql.raw de input. Retornar count/matches mapeados explicitamente para datas textuais, campos nullable e similaridade numérica arredondada, sem ampliar limites ou reduzir corte; falhas viram SEARCH_UNAVAILABLE.
- [X] T027 [US2] Ligar somente o executor real searchMemory ao helper `apps/api/test/support/mcp-app.ts`, mantendo outras operações controladas no módulo de teste até suas histórias; usar `apps/api/test/support/mcp-fixtures.ts` para verificar que o SQL e o retorno não dependem de metadado canônico corrigido silenciosamente nem de pós-filtragem JavaScript.
- [X] T028 [US2] Executar T023–T025 e a regressão HTTP relevante pelos scripts de `apps/api/package.json`; registrar SQL parametrizado, SET LOCAL/isolamento/limite/corte/ordem e zero geração em recusas em `specs/005-servidor-mcp-tools/validation.md`.

**Checkpoint**: busca real contra PostgreSQL temporário disponível no módulo de teste; dependências externas continuam fake nas suites.

## Phase 5: User Story 3 — Registrar uma atividade e encontrá-la imediatamente (Priority: P1)

**Goal**: Criar/anexar diário com preservação, CAS, coordenação entre instâncias e indexação imediata, distinguindo falha parcial.

**Independent Test**: Criar e anexar em diário controlado; recuperar pelo searchMemory de US2; duas instâncias usam o mesmo banco temporário e S3 fake versionado para comprovar ausência de perda e ordem de indexação.

### Tests for User Story 3

- [X] T029 [P] [US3] Acrescentar testes de logWork em `apps/api/src/mcp/mcp-tools.service.spec.ts`: write sem read permitido, read-only negado antes de lock/R2, ambiente/caminho/data inválidos, instante único, criação/append/tags/projeto, resultados indexed/skipped e failed/ignored/exceção, conflitos limitados e escrita ambígua sem reapendar.
- [X] T030 [P] [US3] Ampliar `apps/api/src/storage/note-parser.service.spec.ts` para API de edição: campos extras aninhados, ausência versus null, inferidos versus explícitos, tags, corpo anterior, environment canônico incompatível e raiz R2_VAULT_ROOT com case/espaços; ParsedNote anterior continua compatível.
- [X] T031 [P] [US3] Ampliar `apps/api/src/storage/r2-storage.service.spec.ts` para IfMatch forte exato, exclusão mútua com createOnly, ausência de fallback incondicional e compatibilidade do erro STORAGE_OBJECT_EXISTS; diferenciar412 de uma tentativa SDK de412 após retry/timeout/resposta perdida ou tentativas desconhecidas, sem expor erro cru.
- [X] T032 [P] [US3] Escrever testes de contrato e integração em `apps/api/test/integration/mcp-diary.test.ts` para LogWorkResult validado, equivalência texto/structuredContent e criação/append via transporte, frontmatter/corpo preservados, projeto de entrada sem reclassificar diário, busca seguinte sem filtro de projeto, ETag ausente/fraco, GET403/rede/bucket ausente sem PUT, conflito definitivo versus commit com resposta perdida e INDEXING_FAILED com nota intacta; banco temporário, S3 e Genkit fake.
- [X] T033 [P] [US3] Escrever `apps/api/test/integration/mcp-diary-concurrency.test.ts` com dois contextos Nest/pools de locks separados no mesmo banco temporário: lock ocupado/busy sem I/O, retry explícito após liberação preservando entradas, segundo diário paralelo, primeiro ingest atrasado sem regressão do índice, liberação em falha e perda de lock sem sucesso presumido; nenhuma conexão aponta ao banco real.
- [X] T034 [P] [US3] Escrever `apps/api/src/mcp/mcp-daily-lock.service.spec.ts` e `apps/api/src/mcp/mcp-clock.spec.ts` para pool limitado, aquisição não bloqueante, mesma conexão no unlock, cliente destruído se unlock falha, shutdown e conexão perdida; testar Intl com virada de dia/ano em São Paulo, data explícita e um instante congelado, sem depender do relógio real.

### Implementation for User Story 3

- [X] T035 [P] [US3] Implementar parseMarkdownNoteForUpdate em `apps/api/src/storage/note-parser.service.ts`, reusando parseMarkdownNote/readNoteYaml e retornando `{parsed,frontmatter}` explícito sem novos campos obrigatórios em ParsedNote. Preservar a restrição “Preservar title/environment/project/type/date/extras, mesclar tags em ordem por igualdade exata após trim e anexar ao corpo.” Não reconstruir frontmatter só de inferências; preservar valores/conteúdo sem prometer bytes/comentários YAML invariantes.
- [X] T036 [P] [US3] Estender PutObjectInput/putObject em `apps/api/src/storage/r2-storage.service.ts` com ifMatch mutuamente exclusivo com createOnly e classificação interna de conflito definitivo/resultado desconhecido antes do tradutor genérico descartar metadados SDK; preservar condições e erros legados da Spec03. Utilizar “conteúdo e ETag retornados pelo mesmo GET.” Recusar ETag fraco/inválido, manter aspas e não alterar retries globais ou usar HEAD negativo para provar fracasso de PUT ambíguo.
- [X] T037 [P] [US3] Implementar `apps/api/src/mcp/mcp-daily-lock.service.ts` com pool próprio max2 e timeouts de conexão/query/statement2s; pg_try_advisory_lock(hashtextextended(chave canônica parametrizada,0)), namespace diário+r2Key validada, sem transação aberta durante R2/Gemini. Preservar “Manter da primeira leitura ao resultado da ingestão; não abrir transação SQL longa externa.” Busy libera cliente e retorna DAILY_LOG_BUSY; unlock na mesma conexão em finally, destruir se falhar, supervisionar perda e encerrar pool no OnApplicationShutdown, sem usar PG_POOL principal ou criar fila/tabela.
- [X] T038 [P] [US3] Implementar o helper `apps/api/src/mcp/mcp-clock.ts` recebendo o instante da invocação, fuso e data opcional, com Intl.formatToParts/gregory/latn/h23. Preservar: “Date capturado uma única vez; componentes locais por Intl com calendário gregoriano/dígitos latinos/hourCycle h23. Congelado entre retries; data explícita substitui só a data do arquivo.” Não usar toISOString truncado para data local.
- [X] T039 [US3] Implementar a composição inicial de logWork em `apps/api/src/mcp/mcp-tools.service.ts`: validar write/ambiente/caminho antes de I/O, capturar instante, gerar caminho pelo parser e manter operação sob lock de T037. Preservar “Chave física: `{userId}/{relativePath}`” e caminho “[R2_VAULT_ROOT/]{environmentSlug}/diario/{YYYY}/{YYYY-MM-DD}.md”; novo frontmatter título Diário/data/environment/type daily-log/tags, sem project global, e entrada `## HH:mm — projeto` ou `## HH:mm`. Em existente, usar API de edição e igualdade exata de ambiente, mesclar tags sem duplicatas e manter campos/corpo anteriores; somente NotFound de objeto permite criação.
- [X] T040 [US3] Completar CAS/rebase de logWork em `apps/api/src/mcp/mcp-tools.service.ts`: criar com createOnly/IfNoneMatch:*, atualizar com IfMatch do GET, máximo três tentativas totais e apenas412 definitivo com attempts===1 permite reler/revalidar/remesclar a mesma entrada/instante. Três conflitos geram DAILY_LOG_CONFLICT/saved:false; timeout ou412 ambíguo gera WRITE_OUTCOME_UNKNOWN/saved:null/indexed:false sem novo append. createdNewFile reflete a escrita final, sendo false ao fazer merge após outro criador.
- [X] T041 [US3] Conectar ingestFile normal uma vez após PUT confirmado em `apps/api/src/mcp/mcp-tools.service.ts`, ainda sob lock e sem force. Preservar “`indexedChunks = ingestionResult.totalChunks`, inclusive quando a ingestão retorna skipped.” indexed/skipped permitem sucesso; failed/ignored/exceção geram INDEXING_FAILED/saved:true/indexed:false e instrução para reindexar sem novo append; perda de lock interrompe novas etapas e retorna estado parcial/indeterminado, sem rollback fictício do objeto nem sucesso presumido.
- [X] T042 [US3] Estender `apps/api/test/support/mcp-app.ts` para executor real logWork e override explícito do pool dedicado para o mesmo banco temporário; usar instâncias independentes de pool em T033, manter o SDK/transporte/guards reais e conferir que os testes nunca consultam DATABASE_URL real para locks.
- [X] T043 [US3] Executar T029–T034 e regressões de storage/busca/HTTP pertinentes pelos scripts de `apps/api/package.json`; registrar criação/append, calendário/fuso, CAS definitivo/ambíguo, busy/lock/shutdown, persistência parcial e recuperação imediata fake com banco real em `specs/005-servidor-mcp-tools/validation.md`. Não declarar ciclo R2/Gemini real aprovado por essa execução.

**Checkpoint**: US3 testada sem perda de entradas confirmadas, sem força implícita e com estados de falha honestos. Aceite pago/externo continua reservado a T065.

## Phase 6: User Story 4 — Descobrir projetos válidos antes de pesquisar (Priority: P2)

**Goal**: Informar filtros reais dentro do escopo, com contagens de documentos e atualização.

**Independent Test**: Dois usuários, projetos repetidos em ambientes distintos, notas com múltiplos chunks/sem projeto/pending/failed e token restrito; obter grupos, contagens e datas esperadas.

### Tests for User Story 4

- [X] T044 [P] [US4] Acrescentar cenários listProjects em `apps/api/src/mcp/mcp-tools.service.spec.ts`: read obrigatório, ambiente normalizado autorizado, recusa antes de SQL, ausência de filtro limitada ao token, grupos vazios e falha de consulta como PROJECTS_UNAVAILABLE.
- [X] T045 [P] [US4] Escrever `apps/api/test/integration/mcp-projects.test.ts` para grupos e isolamento no banco temporário; preservar “Grupos vêm de documentos indexed do usuário com project não nulo; contagem não usa chunks.” Cobrir notas com vários chunks, ambiente negado, mesmo projeto em dois ambientes, ordenação e timestamp ISO, sem contribuição de terceiros/pending/failed/null.
- [X] T046 [P] [US4] Escrever `apps/api/test/unit/mcp-projects-contract.test.ts` para input vazio/opcional, fields extras rejeitados e output validado via factory/SDK; a lista allowedEnvironments conserva o escopo completo mesmo com filtro e projects vazio, e texto/structuredContent são equivalentes.

### Implementation for User Story 4

- [X] T047 [US4] Implementar listProjects em `apps/api/src/mcp/mcp-tools.service.ts` com autorização antes da consulta parametrizada em documents, filtros de usuário/indexed/ANY(ambientes)/ambiente opcional/project não nulo, COUNT de documentos e MAX(updatedAt). Preservar “Ordenação por environment ASC e MAX(updatedAt) DESC; empates não têm ordenação adicional prometida.” Mapear documentCount positivo e lastUpdatedAt ISO e retornar todos os allowedEnvironments do token; não fazer JOIN de chunks ou lower de metadados antigos.
- [X] T048 [US4] Ligar listProjects real ao helper `apps/api/test/support/mcp-app.ts` e conferir com `apps/api/test/support/mcp-fixtures.ts` que diário sem project global não cria grupo só por citar projeto na entrada; as três operações de domínio agora usam serviços reais no módulo de teste.
- [X] T049 [US4] Executar T044–T046 e regressões MCP locais pertinentes por `apps/api/package.json`; registrar grupos/contagens/ordem/datas/escopo e ausência de vazamento em `specs/005-servidor-mcp-tools/validation.md`.

**Checkpoint**: três tools de domínio verificáveis individualmente; auditoria persistida e integração final do AppModule são entregues na história seguinte.

## Phase 7: User Story 5 — Acompanhar o uso sem interromper o trabalho (Priority: P2)

**Goal**: Uma auditoria sanitizada por invocação e falha secundária que preserva a atividade principal; integrar o endpoint real somente com serviços completos.

**Independent Test**: Invocações conhecidas de sucesso, input inválido, permissão/ambiente negados, erro externo e output inválido; conferir linhas e campos, e provocar apenas falha de auditoria no banco temporário.

### Tests for User Story 5

- [X] T050 [P] [US5] Escrever `apps/api/src/mcp/mcp-audit.service.spec.ts` para sanitização sem assumir input válido, lista de campos/tipos, strings2.000, tags20, máscara de segredos em campos conhecidos, descarte de extras/headers/resultados, duração antes do INSERT e preservação de sucesso/erro principal em falha de log.
- [X] T051 [P] [US5] Escrever `apps/api/test/integration/mcp-audit.test.ts` com tabela existente e guard real para um registro por chamada conhecida, inclusive schema/permissão/escopo/executor recusados, sem linhas de initialize/tools/list/unknown/protocolo inválido; conferir IDs do contexto, nullable FKs existentes, concorrência de exclusão/falha de INSERT e auditoria fora da tx de busca revertida.
- [X] T052 [P] [US5] Escrever `apps/api/test/unit/mcp-audit-contract.test.ts` para o dispatcher público: invalid input antes do callback de negócio continua auditado, erro de output não conta resultado e falha do escritor não muda o CallToolResult. Nenhuma chamada conhecida recebe duas auditorias por passar no factory e no serviço.

### Implementation for User Story 5

- [X] T053 [US5] Implementar `apps/api/src/mcp/mcp-audit.service.ts` usando mcp_audit_logs existente e portas de T010; uma tentativa INSERT aguardada/limitada pelo timeout atual, fora de transações da atividade, catch/warn sanitizado e sem retry durável. Preservar “Payload: `{ arguments: sanitizedArgs, isError: boolean, resultCount: integer >= 0 }`” e “latencyMs inteiro não negativo, calculado antes de INSERT e createdAt do banco.” Fornecer userId/tokenId do contexto sem alterar “`mcp_audit_logs.user_id` e `token_id` permanecem nullable com ON DELETE SET NULL”; resultCount é matches/projetos/1 em sucesso de escrita e zero em erro.
- [X] T054 [US5] Completar a sanitização de `apps/api/src/mcp/mcp-audit.service.ts` por campos e tipos conhecidos, strings no máximo2.000 e tags no máximo20, mascarando padrões reconhecíveis de nxs_live/Bearer/JWT/chaves mesmo em query/summary; descartar campos desconhecidos, cabeçalhos, identidade de input, resultados e erros crus, inclusive quando schema falha. Nunca registrar o segredo de uma credencial em fixtures reais ou avisos do logger.
- [X] T055 [US5] Trocar o escritor controlado pelo McpAuditService real no helper `apps/api/test/support/mcp-app.ts`, mantendo overrides de falha só nos cenários respectivos; usar `apps/api/test/integration/mcp-audit.test.ts` para conferir persistência e ausência de duplicação antes da integração principal.
- [X] T056 [US5] Criar `apps/api/src/mcp/mcp.module.ts` com AuthModule/StorageModule/AiModule/IngestionModule, factory/controller/tools/auditoria/lock e bind das portas de `apps/api/src/mcp/mcp-runtime.contracts.ts` aos serviços reais via useExisting; verificar tipos completos das três operações, DI sem ciclos, nenhuma implementação fake/placeholder em produção e shutdown do pool dedicado separado do pool principal.
- [X] T057 [US5] Importar McpModule em `apps/api/src/app.module.ts`, preservar no-store em `apps/api/src/configure-http.ts` e ajustar `apps/api/test/support/auth-app.ts` e `apps/api/test/support/mcp-app.ts` para AppModule real sem controllers/rotas duplicadas, com override do pool de locks no banco temporário e dos serviços externos nas suites. Preservar todos os testes anteriores de auth/storage/ingestão e evitar qualquer conexão implícita ao banco real.
- [X] T058 [US5] Executar T050–T052, testes do dispatcher e regressões afetadas de DI/HTTP pelos scripts de `apps/api/package.json`; registrar em `specs/005-servidor-mcp-tools/validation.md` uma auditoria por invocação, sanitização, falhas secundárias e confirmação de que o AppModule agora fornece as três tools completas, sem tratar pesquisa anterior como implementação atual.
- [X] T059 [US5] Executar aceite real de auditoria após T058: com token MCP dedicado, chamar list_projects e uma tool conhecida com input de negócio inválido por `specs/005-servidor-mcp-tools/quickstart.md`; conferir no PostgreSQL userId/tokenId/toolName/payload/latencyMs e uma linha por chamada, sem registrar token/conteúdo privado em `specs/005-servidor-mcp-tools/validation.md`. Falta de sessão/ambiente/evidência mantém esta tarefa pendente e não impede gates locais independentes.

**Checkpoint**: MVP integrado localmente, incluindo auditoria resiliente; T059 e T065 representam aceites reais distintos, não substituídos por mocks.

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Revisão do conjunto, gates centralizados, guia executável e aceite do MVP conectado ao harness.

- [X] T060 Auditar o código de `apps/api/src/mcp/`, os ajustes de `apps/api/src/storage/` e contratos em `packages/shared/src/` contra `specs/005-servidor-mcp-tools/spec.md`, `plan.md`, `data-model.md` e `contracts/`; revisar isolamento, uso exclusivo do guard MCP, parâmetros SQL, CAS/ambiguidade, pool de locks/lifecycle, estados saved/indexed e ausências de FTS/fila/web/novas tabelas. Registrar correções e riscos concretos em `specs/005-servidor-mcp-tools/validation.md`.
- [X] T061 Executar npm install na raiz, builds de shared/API e suites unit/integration completas com `apps/api/package.json`/`package-lock.json` finais; registrar comandos/códigos/contagens e descoberta de todos os novos testes em `specs/005-servidor-mcp-tools/validation.md`. Manter banco temporário e serviços externos fake na automação, sem inventar benchmarks ou aceite pago; registrar avisos relevantes de dependência sem aplicar audit fix --force incompatível.
- [X] T062 Aplicar `npm run lint:fix` e `npm run format` da raiz ao código do escopo em `apps/api/` e `packages/shared/`, usando `eslint.config.mjs`, `.prettierrc` e `.prettierignore` existentes; revisar alterações para preservar lógica e registrar correções funcionais separadas em `specs/005-servidor-mcp-tools/validation.md`, sem novas exclusões para esconder erros.
- [X] T063 Executar `npm run lint` e `npm run format:check` na raiz, exigindo código0 e zero erros/warnings nos gates aplicáveis; registrar em `specs/005-servidor-mcp-tools/validation.md`. Depois de correção funcional repetir somente testes/builds afetados e gates finais; depois de checks aprovados não repetir suites sem mudança ou preocupação concreta nova.
- [X] T064 Conferir e atualizar `specs/005-servidor-mcp-tools/quickstart.md` e `contracts/` contra a implementação e evidências: SDK/protocolo fixos, cabeçalhos/202/405, texto+structuredContent, erros parciais, cliente Inspector2.18.0/Node compatível e exemplo Claude Code sem segredo; validar JSON, links e sintaxe dos exemplos. Manter guia como roteiro, sem inserir corpos de serviço ou declarar chamadas reais ainda não executadas.
- [X] T065 Executar ciclo real do MVP pelo `specs/005-servidor-mcp-tools/quickstart.md` com MCP Inspector/cliente compatível e token dedicado: initialize/tools/list com três schemas, log_work cria e faz append em diário controlado com tags/frontmatter preservados, search_memory na chamada seguinte recupera o registro com similarity>=0.65 sem baixar corte, list_projects respeita usuário/ambientes e auditoria registra cada chamada. Comprovar cliente independente/segunda máquina sem dependência de sessão e isolamento com duas identidades reais; registrar resultados, origem da evidência e contagens sanitizadas em `specs/005-servidor-mcp-tools/validation.md`, sem duplicar append em retry ambíguo ou tocar dados alheios. Falta de ambiente mantém o cenário pendente, não substituído por fake.
- [X] T066 Consolidar rastreabilidade FR-001–FR-032 e SC-001–SC-010 em `specs/005-servidor-mcp-tools/validation.md`, distinguindo execução local, probes de pesquisa, resultados reais e confirmação manual do operador; concluir `specs/005-servidor-mcp-tools/tasks.md` e status de `spec.md`/`plan.md` somente com gates e aceites T059/T065 satisfeitos. Preservar as limitações das fontes, sem inventar status HTTP, contagens, medições ou execução de testes não realizados.

## Dependencies & Execution Order

### Phase Dependencies

1. **Setup**: T001 primeiro; T002 altera manifests/lockfile de forma serial; T003 e T004 podem preparar arquivos distintos após T001.
2. **Fundação**: T005/T006 após setup; T007 depois de T005, T008 depois de T007, T009 depois de T006; T010 depois de T008; T011 depois dos contratos/contextos, T012 depois de T011; T013 exige T002–T012 concluídos.
3. **US1**: T014–T017 são testes distintos após T013. T018 exige T016; T019 exige T014 e portas/contratos; T020 exige T015/T017/T018/T019; T021 monta o módulo de teste após componentes e T022 fecha o gate. Não expor placeholders no AppModule.
4. **US2**: T023–T025 após T022; T026 depois dos testes; T027 integra o executor de busca no teste; T028 verifica o incremento. A busca é independente do diário e dos projetos.
5. **US3**: T029–T034 após T028 na sequência padrão. Depois desses testes, T035/T036/T037/T038 editam arquivos distintos e podem ocorrer juntos. T039 exige parser/clock/lock; T040 exige storage condicional e T039; T041 exige T040; T042 integra e T043 verifica, usando busca de US2 na recuperação imediata.
6. **US4**: T044–T046 após T043 na sequência padrão; T047 implementa, T048 integra e T049 verifica. Domínio pode ser testado sem log_work, mas as edições de McpToolsService são serializadas entre histórias.
7. **US5**: T050–T052 depois de T049; T053→T054 implementam auditoria; T055 integra em teste; T056 liga serviços completos e T057 importa na aplicação com overrides dos bancos de teste; T058 fecha o gate local. T059 depende de T058 e de contexto real próprio.
8. **Acabamento**: T060–T064 podem avançar após T058 mesmo se T059 ainda aguarda ambiente. T065 exige T058, roteiro T064 e contexto real; T066 exige T059, T060–T065 e todos os gates. Estado externo pendente não impede correções e validações locais independentes.

### Story Completion Graph

```mermaid
flowchart TD
    S[Setup T001-T004] --> F[Fundacao T005-T013]
    F --> U1[US1 Conexao T014-T022]
    U1 --> U2[US2 Busca T023-T028]
    U2 --> U3[US3 Diario T029-T043]
    U3 --> U4[US4 Projetos T044-T049]
    U4 --> U5[US5 Auditoria e integracao T050-T058]
    U5 --> A[Auditoria real T059]
    U5 --> G[Revisao e gates T060-T064]
    G --> R[MVP real T065]
    A --> C[Fechamento T066]
    R --> C
```

A cadeia entre US2/US3/US4 é a ordem padrão de prioridade e de edição dos mesmos arquivos, não uma exigência de que list_projects dependa semanticamente de log_work. O transporte é testado com portas controladas até todos os executores reais existirem; a integração de produção é única em T056/T057.

### Parallel Opportunities and File Ownership

| Janela                   | Tarefas independentes                                                                    | Limite de paralelismo                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Setup depois de T001     | T003 fixtures MCP e T004 perfis auth                                                     | T002/manifests/lockfile sempre serial                                                 |
| Fundação                 | T005 testes de contratos e T006 testes de env                                            | T007→T008 compartilham schema; não concorrentes                                       |
| Fundação após contratos  | T009 env e T010 erros/portas                                                             | T011 testes de autorização usa outro arquivo; aguardar seus pré-requisitos            |
| US1                      | T014 ABI, T015 HTTP, T016 política, T017 lifecycle                                       | Arquivos distintos; helper e componentes precisam existir antes de executar os testes |
| US2                      | T023 unitário, T024 PostgreSQL, T025 contrato SDK                                        | Implementação T026 e integração T027 são seriais                                      |
| US3 testes               | T029 domínio, T030 parser, T031 storage, T032 diário, T033 concorrência, T034 lock/clock | Não editar fixtures/helper compartilhados enquanto esses trabalhos os modificam       |
| US3 produção após testes | T035 parser, T036 storage, T037 lock, T038 clock                                         | T039→T040→T041 compartilham McpToolsService e são seriais                             |
| US4                      | T044 unitário, T045 integração, T046 contrato                                            | T047/T048 dependem dos testes e alteram arquivos compartilhados                       |
| US5                      | T050 unidade audit, T051 integração audit, T052 contrato dispatcher                      | T053→T054 e T055→T057 são seriais                                                     |
| Aceites versus local     | T059 pode aguardar enquanto T060–T064 avançam                                            | T059/T065 não escrevem na mesma nota ou no ledger simultaneamente                     |

### Parallel Examples per Story

**US1**: após T013, preparar simultaneamente o contrato SDK em `apps/api/test/unit/mcp-sdk-compatibility.test.ts` (T014), os HTTP cases em `apps/api/test/integration/mcp-http.test.ts` (T015) e o lifecycle em `apps/api/test/integration/mcp-http-lifecycle.test.ts` (T017). Implementar/conectar componentes antes do gate T022.

**US2**: após T022, preparar a consulta de serviço em `apps/api/src/mcp/mcp-tools.service.spec.ts` (T023) e a coleção PostgreSQL em `apps/api/test/integration/mcp-search.test.ts` (T024), sem alterar o mesmo helper/fixture em paralelo. T026 usa os dois como contrato.

**US3**: após testes T029–T034, implementar o parser em `apps/api/src/storage/note-parser.service.ts` (T035), o CAS em `apps/api/src/storage/r2-storage.service.ts` (T036), o lock em `apps/api/src/mcp/mcp-daily-lock.service.ts` (T037) e o relógio em `apps/api/src/mcp/mcp-clock.ts` (T038). Reunir os contratos antes de T039–T041.

**US4**: preparar unidade em `apps/api/src/mcp/mcp-tools.service.spec.ts` (T044), integração em `apps/api/test/integration/mcp-projects.test.ts` (T045) e contrato em `apps/api/test/unit/mcp-projects-contract.test.ts` (T046). Não implementar listProjects em paralelo com edição da busca/diário no mesmo serviço.

**US5**: após T049, preparar a sanitização unitária em `apps/api/src/mcp/mcp-audit.service.spec.ts` (T050) e persistência/falha em `apps/api/test/integration/mcp-audit.test.ts` (T051). Integrar escritor real apenas depois de T053/T054; a invocação continua com um único wrapper de auditoria.

## Implementation Strategy

### MVP First

1. Setup e fundação → contratos e controles comuns verificáveis.
2. US1 → marco de conexão: autenticação, isolamento, descoberta e transporte demonstráveis independentemente no módulo de teste.
3. US2 → memória consultável; US3 → escrita indexada imediatamente; US4 → descoberta de filtros; US5 → auditoria e ligação dos serviços completos ao AppModule.
4. T059/T065 e gates finais → primeiro MVP utilizável conectado ao harness, conforme a constituição. US1 sozinha não satisfaz o marco das três ferramentas operacionais.

### Incremental Delivery and Validation

- Após cada história, executar seu gate e somente regressões pertinentes, mantendo o ledger com fontes explícitas. Não antecipar rotas reais com handlers fake para aparentar conclusão.
- Primeira validação não exige serviços pagos. Testes automáticos usam banco temporário, vetores/S3 controlados, guard e transporte reais.
- Aceites operacionais usam credenciais dedicadas, dados controlados e o ambiente que o operador já configurou; nenhuma nova implantação está autorizada implicitamente por gerar tarefas.
- Falha parcial do diário exige reindexar a nota salva ou investigar estado desconhecido, sem reapendar por retry automático. Busy/conflito definitivo são distintos de perda de confirmação da escrita.
- Concluir o documento de tarefas apenas depois dos gates e das fontes de aceite correspondentes. Checklist de qualidade aprovada não é prova de execução.

## Requirements Coverage

| Requisito | Tarefas principais                                                   |
| --------- | -------------------------------------------------------------------- |
| FR-001    | T014/T015/T019–T022/T056/T057/T065                                   |
| FR-002    | T003/T004/T015/T020/T057/T065                                        |
| FR-003    | T011/T012/T019/T023/T029/T044/T052                                   |
| FR-004    | T003/T011/T012/T024/T026/T032/T039/T045/T047/T065                    |
| FR-005    | T005/T007/T008/T010/T014/T019/T025/T046                              |
| FR-006    | T005/T007/T023/T025/T026                                             |
| FR-007    | T024/T026/T028                                                       |
| FR-008    | T006/T009/T023–T026                                                  |
| FR-009    | T005–T009/T024/T026                                                  |
| FR-010    | T005/T008/T024–T026                                                  |
| FR-011    | T023/T024/T026/T028                                                  |
| FR-012    | T005/T007/T029/T032/T039                                             |
| FR-013    | T006/T009/T029/T034/T038/T039                                        |
| FR-014    | T030/T035/T039                                                       |
| FR-015    | T029/T032/T039/T040/T065                                             |
| FR-016    | T030/T032/T035/T039/T040/T065                                        |
| FR-017    | T029–T032/T035/T036/T039                                             |
| FR-018    | T029/T032/T039–T043/T065                                             |
| FR-019    | T008/T010/T029/T032/T040/T041                                        |
| FR-020    | T031/T033/T034/T036/T037/T040–T043                                   |
| FR-021    | T044–T049/T065                                                       |
| FR-022    | T008/T045–T049                                                       |
| FR-023    | T019/T050–T055/T059/T065                                             |
| FR-024    | T008/T050/T051/T053/T054/T059                                        |
| FR-025    | T014/T019/T050–T055/T058                                             |
| FR-026    | T008/T010/T014/T019/T025/T046/T052                                   |
| FR-027    | T015–T022/T033/T034/T037/T057                                        |
| FR-028    | T006/T009/T013                                                       |
| FR-029    | T059/T064/T065                                                       |
| FR-030    | Gates T013/T022/T028/T043/T049/T058, suites T061 e aceites T059/T065 |
| FR-031    | T001/T002/T013/T060–T066                                             |
| FR-032    | T001/T060/T064/T066                                                  |

| Critério de sucesso | Evidência prevista                                             |
| ------------------- | -------------------------------------------------------------- |
| SC-001              | T014/T015/T022 e cliente independente real T065                |
| SC-002              | T011/T015/T023/T024/T029/T032/T044/T045 e isolamento real T065 |
| SC-003              | T023–T028 com vetores controlados; consulta real T065          |
| SC-004              | Integração T032/T043 e ciclo R2/Gemini real T065               |
| SC-005              | T029–T043 e criação/append real T065                           |
| SC-006              | T044–T049 e duas identidades reais T065                        |
| SC-007              | T050–T059 e contagens reais T065                               |
| SC-008              | T029/T032/T041/T050–T055/T058                                  |
| SC-009              | Roteiro T064 e cliente/execução real T065                      |
| SC-010              | T061/T062/T063 e consolidação T066                             |

## Task Counts and Format Validation

| Fase                       | Tarefas   | Quantidade |
| -------------------------- | --------- | ---------- |
| Setup                      | T001–T004 | 4          |
| Fundação                   | T005–T013 | 9          |
| US1 — Conexão              | T014–T022 | 9          |
| US2 — Busca                | T023–T028 | 6          |
| US3 — Diário               | T029–T043 | 15         |
| US4 — Projetos             | T044–T049 | 6          |
| US5 — Auditoria/integração | T050–T059 | 10         |
| Acabamento                 | T060–T066 | 7          |
| Total                      | T001–T066 | 66         |

Validação documental: 66 tarefas concluídas, IDs T001–T066 sem lacunas ou duplicatas, 46 tarefas com o rótulo da história correspondente e caminhos concretos em todos os itens. Há 29 tarefas marcadas [P], agrupadas nas janelas de arquivos distintos acima e sujeitas aos pré-requisitos declarados; integração, alterações compartilhadas, gates e aceites são serializados conforme indicado. Esta validação confere a lista de trabalho, sem executar os testes ou aceites de implementação.
