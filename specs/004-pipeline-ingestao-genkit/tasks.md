---
description: 'Tarefas executáveis da Spec 04 — Pipeline de Ingestão (Genkit)'
---

# Tasks: Spec 04 — Pipeline de Ingestão (Genkit)

**Input**: Artefatos de `specs/004-pipeline-ingestao-genkit/`; seleção explícita do usuário: `004`.

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contratos](contracts/ingestion-service.md), [quickstart.md](quickstart.md) e constituição 2.0.0.

**Created**: 2026-12-06.

**Status**: Concluída — 63/63 tarefas. T048/T056/T057 encerradas com logs fornecidos e confirmação explícita do operador; T063 consolida as fontes e limitações em [validation.md](validation.md). O agente não reexecutou os aceites externos neste fechamento.

**Tests**: Exigidos expressamente por FR-025/FR-026 e pelo aceite da spec. Escrever os testes antes do comportamento correspondente e demonstrar a falha esperada; comprovar sucesso após implementação. Compilação sem execução não conta como teste aprovado.

**Organization**: Setup, fundação, uma fase por história na prioridade original e acabamento. As histórias compartilham o serviço e por isso têm dependências explícitas; seus critérios de aceite podem ser verificados separadamente. Todas as tarefas começam pendentes.

## Format: `[ID] [P?] [Story] Description`

- Checkbox vazio indica trabalho ainda não executado; `[US1]`–`[US5]` identificam história somente nas fases correspondentes.
- `[P]` significa arquivos distintos e nenhuma dependência entre as tarefas da mesma janela; respeitar os pré-requisitos da janela descritos ao final.
- Caminhos são relativos à raiz. Tarefas de operação registram evidência em `specs/004-pipeline-ingestao-genkit/validation.md`; criar esse registro durante implementação, não como aprovação antecipada.

## Path Conventions

- Backend: `apps/api/src/ai/`, `apps/api/src/ingestion/` e `apps/api/src/scripts/`.
- Contratos/configuração: `packages/shared/src/`, com a fachada de ambiente API preservada.
- Testes: `.spec.ts` colocalizados e `apps/api/test/{unit,integration,support}/`, usando node:test.
- Banco: `apps/api/src/database/schema.ts` existente; nenhuma migration prevista. Não modificar arquivos das Specs 01–03 para reabrir seus aceites.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Preparar dependências e fixtures sem antecipar comportamento das histórias.

- [X] T001 Conferir a base contra `specs/004-pipeline-ingestao-genkit/plan.md` e `.specify/memory/constitution.md`, confirmar feature004/branch real, versões Node24/npm11, schema existente e comandos da raiz; criar `specs/004-pipeline-ingestao-genkit/validation.md` com estado inicial e separação entre evidência local e externa, sem ler/expor credenciais nem marcar aceites como concluídos.
- [X] T002 Instalar e fixar `genkit@1.44.0` e `@genkit-ai/google-genai@1.44.0` em `apps/api/package.json`, `genkit-cli@1.46.0` em devDependencies e alias `zod-genkit@npm:zod@3.25.76` em `packages/shared/package.json`; atualizar `package-lock.json` pelos comandos de `quickstart.md`, preservando Zod4 existente, CommonJS/Node16 e dependências opcionais necessárias, sem adicionar SDK ao shared.
- [X] T003 [P] Criar dados/fakes reutilizáveis em `apps/api/test/support/ingestion-fixtures.ts`: nota curta de três seções com título explícito, introdução/hierarquia/cercas/CRLF, nota vazia, vetores768 finitos normalizados, respostas SDK em objetos e gerador com contagem/ordem/falha controlada; reutilizar fixtures S3/banco existentes e impedir qualquer chamada de rede real por padrão.
- [X] T004 [P] Acrescentar `GEMINI_API_KEY` sintética e defaults necessários em `apps/api/test/support/auth-fixtures.ts` e fixtures de ambiente completo existentes, garantindo instalação antes do import de AppModule; manter storage/seed/banco independentes da configuração Gemini, sem alterar `.env` real.

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Estabilizar contratos, configuração, providers e validação de chave antes das histórias.

**Gate**: Completar T005–T013 antes de implementar as histórias. Testes inicialmente vermelhos podem referenciar os componentes que as tarefas seguintes criarão; isso não autoriza liberar o gate com falhas.

### Tests and Contracts

- [X] T005 [P] Escrever `apps/api/test/unit/ingestion-contract.test.ts` para os schemas de `contracts/ingestion-service.md` e exemplos de `contracts/ingestion.openapi.json`: trim/mínimo1, force boolean/default false, prefix opcional/vazio, UUID, nulabilidade/enums, remoção de identidade extra, inteiros não negativos, invariantes indexed/skipped/ignored/failed e totais do lote; saída resumida nunca inclui conteúdo ou vetores.
- [X] T006 [P] Escrever `apps/api/test/unit/ingestion-environment.test.ts` cobrindo chave/modelo não vazios, dimensão exatamente768 e mensagem fornecida, defaults512/50, limites inteiros128–2048 e1–100, fracionários/limites inválidos e preservação dos parsers reduzidos sem Gemini; verificar fachada API e exemplos sem valores secretos.
- [X] T007 [P] Escrever `apps/api/test/unit/genkit-compatibility.test.ts` e `apps/api/test/unit/genkit-lifecycle.test.ts` com SDK real e handler fake sem rede: tipos/reflection dos schemas compartilhados, rejeição de entrada inválida, loader memoizado, sentinela de listeners preservada, delta inesperado rejeitado e subprocessos SIGINT/SIGTERM aguardando hook assíncrono; não importar Genkit/plugin como valor antes da fronteira do provider.

### Implementation

- [X] T008 Implementar `packages/shared/src/schemas/ingestion.schema.ts` usando apenas `zod-genkit` e reexportar em `packages/shared/src/index.ts`: todos os exports de `contracts/ingestion-service.md`, constantes DOC_TYPES/DOCUMENT_STATUSES sem composição de schemas Zod4, `documentId: UUID|null`, `reason?: string`, contadores/duração inteiros não negativos, resumo UUID/título/ambiente/projeto-null/docType/data-null/status/erro-null/chunkCount/updatedAt ISO; validar invariantes por ação e soma/classificação do lote sem duplicação de schemas no backend.
- [X] T009 Atualizar `packages/shared/src/env.schema.ts` e `.env.example` com GEMINI_API_KEY mínimo1, EMBEDDING_MODEL mínimo1/default gemini-embedding-001, EMBEDDING_DIMENSIONS inteiro/default768/refine exatamente768 com mensagem `EMBEDDING_DIMENSIONS must match pgvector vector(768)`, INGESTION_MAX_CHUNK_TOKENS inteiro128–2048/default512 e INGESTION_EMBEDDING_BATCH_SIZE inteiro1–100/default50; preservar Zod4, schemas reduzidos e reexports de `apps/api/src/config/env.schema.ts`.
- [X] T010 Implementar `apps/api/src/ai/genkit.provider.ts` e `apps/api/src/ai/ai.module.ts`: loader async memoizado com imports de valor Genkit/plugin centralizados, remoção somente da nova referência única comum aos dois sinais após conferir o delta, falha segura no formato inesperado, singleton GENKIT_AI com googleAI/apiKey, token GENKIT_EMBEDDER configurado e lifecycle OnApplicationShutdown chamando ai.stopServers; preservar listeners alheios e usar apenas imports de tipos fora desse loader.
- [X] T011 Expor `buildKey(userId, relativePath)` em `apps/api/src/storage/r2-storage.service.ts` delegando ao construtor privado validado existente e acrescentar cobertura em `apps/api/src/storage/r2-storage.service.spec.ts`; manter UUID/prefixo exato, normalização/traversal/erro400, caminho físico e R2_VAULT_ROOT sem duplicação, sem rede na construção e sem relaxar os métodos anteriores.
- [X] T012 Estender `apps/api/test/support/auth-app.ts` com overrides opcionais dos tokens IA de T010 e reutilizar `apps/api/test/support/ingestion-fixtures.ts` para testes sem rede, mantendo guard JWT e banco reais; garantir fake.stopServers quando necessário e que a prova de compatibilidade T007 continue usando SDK real isoladamente, sem substituir o único teste de ABI por um mock.
- [X] T013 Executar builds de shared/API, compilação de testes e suites fundacionais/anteriores pelo runner vigente em `apps/api/package.json`; registrar em `specs/004-pipeline-ingestao-genkit/validation.md` a execução de T005–T007, compatibilidade strict/Node16, lifecycle e regressões de storage/configuração sem R2/Gemini reais; corrigir o que falhar antes de liberar histórias, sem criar migrations.

**Checkpoint**: Contratos e infraestrutura aprovados; IA ainda não adiciona comportamento de ingestão, busca ou rotas públicas de debug.

## Phase 3: User Story 1 - Indexar uma nota preservando seu contexto (Priority: P1) — MVP técnico

**Goal**: Uma nota própria é interpretada e publicada como documento/trechos semânticos com vetores válidos; corpo vazio e arquivos ignorados têm resultados corretos.

**Independent Test**: Handler/serviço com R2 e geração fake, parser real e banco temporário publica nota hierárquica com código e metadados; conferir conteúdo/contexto/ordem/L2 e zero escrita no R2. CLI e HTTP são incrementos posteriores.

### Tests for User Story 1

- [X] T014 [P] [US1] Escrever `apps/api/src/ingestion/markdown-chunker.service.spec.ts` cobrindo introdução, H1/H2/H3, saltos/retornos, ATX com até3 espaços e fechamento opcional, nível4+/Setext literais, cercas crases/tils com # e linhas em branco, marcador incompatível/curto, cerca aberta atéEOF, vazio, CRLF, limite exato, parágrafo/código gigante e hash/contexto/índices determinísticos.
- [X] T015 [P] [US1] Escrever `apps/api/src/ai/embedding.service.spec.ts` com shapes reais objetos[] de embedMany/embed, entrada vazia, grupos configurados sequenciais e fronteiras, ordem, tarefa RETRIEVAL_DOCUMENT/RETRIEVAL_QUERY e dimensão768; testar cardinalidade errada, NaN/infinito/norma zero/dimensão divergente, normalização e falha no grupo posterior sem retorno parcial.
- [X] T016 [P] [US1] Escrever `apps/api/src/ingestion/ingestion.service.spec.ts` para primeira ingestão, nota vazia e seleção de proprietário antes de leitura/parsing; comprovar que notas elegíveis com extensões `.md` e `.MD` retornam indexed. Em casos separados, comprovar que anexos Markdown, arquivos não Markdown, ocultos/temporários/conflitos e objetos fora da raiz configurada retornam ignored com motivo correto e zero leitura de conteúdo/embedding/mutação; traversal e UUID inválido devem ser rejeitados sem diagnóstico persistido.
- [X] T017 [P] [US1] Criar `apps/api/test/integration/ingestion-persistence.test.ts` com banco temporário e fakes de rede para publicação/atualização vazia: verificar título “Título efetivo do parser; obrigatório.”, ambiente “Ambiente efetivo obrigatório.”, projeto “Texto ou null, preservando precedência do frontmatter.”, docType “Tipo existente: daily-log, architecture, meeting, snippet, reference ou note.”, mimeType “`text/markdown`.”, docDate “Data PostgreSQL ou null; resumo serializa como YYYY-MM-DD/null.” e metadata “JSONB com tags/extras já normalizados pelo parser; não repetir campos conhecidos nem redefinir a política JSON.”; comprovar propriedade e vetores persistidos sem escrever no R2.

### Implementation for User Story 1

- [X] T018 [US1] Criar DocumentChunkDraft e scanner de seções em `apps/api/src/ingestion/markdown-chunker.service.ts`, alinhado ao parser da Spec03: chunkIndex “Posição na ordem final, começando em zero.”, headingPath “Pilha de cabeçalhos unida por ` > `; introdução recebe `# ${title}`.” e content “Corpo não vazio da seção ou subdivisão semântica.”; pilha remove níveis>=N, protege cercas, mantém nível4+ no corpo e não emite seções vazias.
- [X] T019 [US1] Completar `apps/api/src/ingestion/markdown-chunker.service.ts` com scanner de parágrafos fora das cercas, preservação de spans/EOL internos, unidades indivisíveis acima do alvo e extremidades aparadas; tokenCount “`Math.ceil(content.length / 4)`.”, embeddingInput “`Título: {title}\nSeção: {headingPath ?? ''}\n\n{content}`.” e chunkHash “SHA-256 UTF-8 de `${title}\n${headingPath ?? ''}\n${content.trim()}`.”; não incluir índice no hash nem cortar por caracteres ou alterar rawContent.
- [X] T020 [US1] Implementar embedDocuments/embedQuery em `apps/api/src/ai/embedding.service.ts` pelos tokens de T010, com lotes sequenciais até configuração, finalidades distintas, extração `.embedding` e exatamente um resultado de consulta; validar “`vector(768)`, valores finitos, norma positiva e L2 normalizada; tolerância persistida `1e-5`.”, cardinalidade e ordem, retornar[] sem SDK quando vazio e recusar truncamento/complemento local de resposta inválida.
- [X] T021 [US1] Criar factory tipada `createIngestDocumentFlow(ai, handler)` em `apps/api/src/ingestion/ingest-document.flow.ts` e registrar uma única instância no serviço de `apps/api/src/ingestion/ingestion.service.ts`, com nome ingestDocument, entrada/saída shared e callback para método privado; ingestFile público chama o flow, sem recursão ou imports antecipados de valor Genkit.
- [X] T022 [US1] Implementar a entrada/core de `apps/api/src/ingestion/ingestion.service.ts`: buildKey/filtro antes de I/O, lookup por usuário/chave antes de operações falíveis, leitura getObjectText, parseMarkdownNote e reuse integral de ParsedNote, drafts/contexto e geração fora de transação; ignorados usam IDnull/contadores0 e motivos estáveis, inválidos não gravam; aplicar no mínimo catch seguro com failed ou erro de infraestrutura, sem apagar trechos, até os diagnósticos completos da US3.
- [X] T023 [US1] Implementar publicação em `apps/api/src/ingestion/ingestion.service.ts` usando db.transaction READ COMMITTED: primeiro upsert por chave com setWhere=userId e returning ID, abortar retorno vazio, depois DELETE/INSERT em grupos<=100 na mesma transação; documento id “UUID gerado pelo banco; permanece igual em reindexação.”, userId “FK obrigatória para usuário existente; verificada em toda operação.”, r2Key “Chave física única global `{userId}/{relativePath}`. Inclui a pasta organizadora configurada. Não pode mudar proprietário.”, contentHash “SHA-256 bruto retornado pelo parser na última publicação consistente.”, status “`pending`, `indexed` ou `failed`. Publicação desta spec grava indexed; erro grava failed.”, errorMessage “Null no sucesso; motivo seguro no erro, sem payload bruto do SDK.”, createdAt “Preservado no conflito.” e updatedAt “Atualizado em publicação ou registro de falha; skip não altera.”; validar resultado candidato antes do commit e omitir INSERT vazio, sem alterar `apps/api/src/database/schema.ts`.
- [X] T024 [US1] Integrar `apps/api/src/ai/ai.module.ts`, `apps/api/src/ingestion/ingestion.module.ts` e `apps/api/src/app.module.ts`, exportando EmbeddingService/IngestionService com AiModule/StorageModule/AuthModule e banco global, sem duplicar providers; atualizar `apps/api/package.json` para executar explicitamente .spec.js de ai/ingestion junto aos padrões anteriores, mantendo exclusão de specs no build de produção e os overrides sem rede de T012.
- [X] T025 [US1] Executar suites de chunker/embedding/ingestão/publicação e regressões necessárias por `apps/api/package.json`, conferindo novos .spec.ts realmente executados e DI/flow reais sem rede; registrar em `specs/004-pipeline-ingestao-genkit/validation.md` a nota hierárquica, contexto limpo, vetores768/L2, documento vazio, ignorados e integridade da publicação como checkpoint do MVP técnico.

**Checkpoint**: Publicação de uma nota funciona isoladamente. Antes de qualquer disponibilização operacional, completar skip/diff da US2 e diagnóstico da US3, que também são requisitosP1 obrigatórios.

## Phase 4: User Story 2 - Atualizar somente o conhecimento que mudou (Priority: P1)

**Goal**: Repetição inalterada custa zero geração e edição localizada reaproveita vetores; força é explícita.

**Independent Test**: Nota de três seções: primeira publicação3, repetição skipped/zeroSDK, edição de uma seção reused2/embedded1, metadata sem contexto reused3/embedded0 e força embedded3/reused0.

### Tests for User Story 2

- [X] T026 [P] [US2] Ampliar `apps/api/src/ingestion/ingestion.service.spec.ts` com skip imediato e zero chamadas, três seções diff2/1, metadados sem geração, mudança de título/ancestral, reordenação/remoção, ocorrências repetidas sem colapsar posições, manutenção manual com force=true explícito ignorando ambas as otimizações e registrado no trace, ausência de força implícita/default false e failed/pending com hash igual sem skip.
- [X] T027 [P] [US2] Ampliar `apps/api/test/integration/ingestion-persistence.test.ts` para reuso de vetores próprios e substituição integral ordenada: chunk id “UUID novo a cada substituição; reutilizar embedding não promete reutilizar ID.”, documentId “FK com `ON DELETE CASCADE`, ancorada em documento autorizado.”, chunkIndex “Inteiro contíguo 0..N-1; unicidade já existente por documento/índice.”, headingPath “Texto ou null no contrato; o chunker atual atribui contexto não vazio aos trechos emitidos.”, content “Conteúdo aparado nas extremidades, sem cabeçalhos estruturais, preservando interior.”, chunkHash “SHA-256 de título, hierarquia e conteúdo. Não inclui posição.”, tokenCount “A coluna permite null, mas novos trechos desta spec sempre gravam estimativa inteira não negativa.” e createdAt “Data da nova inserção.”; validar que outra nota/usuário nunca fornece o vetor por hash global.

### Implementation for User Story 2

- [X] T028 [US2] Implementar trava normal de idempotência em `apps/api/src/ingestion/ingestion.service.ts`: somente indexed+contentHash idêntico+!force retorna skipped/content_hash_unchanged, ID existente/quantidade atual/reused0/embedded0, sem geração, substituição ou alteração de updatedAt; buscar count próprio sem reconstruir chunks.
- [X] T029 [US2] Implementar diff em `apps/api/src/ingestion/ingestion.service.ts`: selecionar chunks somente do documento autorizado, montar chunkHash->embedding, resolver cada posição sem deduplicar ocorrências e validar vetores reaproveitados; chamar embedDocuments apenas para embeddingInput pendentes, recompor ordem original e publicar inclusive quando só metadata mudou ou todas as seções foram removidas.
- [X] T030 [US2] Completar force/contadores e invalidação por contexto em `apps/api/src/ingestion/ingestion.service.ts`, preservando total=reused+embedded apenas na publicação concluída e regenerando todos os trechos não vazios somente em manutenção manual com force=true explícito; registrar o uso de força no trace do fluxo, não habilitá-la implicitamente nem por eventos automáticos, conforme o princípio IV da constituição 2.0.0; manter ID/documento íntegros, hash ordinal independente e perfil de modelo consistente, sem criar campos de versionamento ou fila.
- [X] T031 [US2] Executar testes incrementais de T026/T027 e regressões de `apps/api/src/ingestion/markdown-chunker.service.spec.ts`, registrando em `specs/004-pipeline-ingestao-genkit/validation.md` chamadas externas fake exatas para skip, diff2/1, metadata, título/hierarquia, reordenação e força; não confundir compilação ou custo zero de mock com aceite real de Gemini.

**Checkpoint**: Atualizações normais idempotentes e incrementais aprovadas localmente, com contexto e posições preservados.

## Phase 5: User Story 3 - Diagnosticar falhas sem perder a versão anterior (Priority: P1)

**Goal**: Falha visível e recuperável sem perda do conjunto anterior; indisponibilidade diagnóstica nunca aparenta sucesso.

**Independent Test**: Simular leitura/parser/geração inválidos e falha dentro da transação; comparar hash/metadados/chunks anteriores, consultar diagnóstico e corrigir a causa para retomar.

### Tests for User Story 3

- [X] T032 [P] [US3] Ampliar `apps/api/src/ingestion/ingestion.service.spec.ts` para falha antes do parse, falha após um grupo de geração, vetor reaproveitado inválido, erro de publicação, diagnóstico novo/existente, indisponibilidade do diagnóstico e retomada de failed/pending; verificar reason/logs sanitizados, contadores de publicação zerados no erro e ID/total do conjunto preservado sem registros para entrada inválida.
- [X] T033 [P] [US3] Ampliar `apps/api/test/integration/ingestion-persistence.test.ts` com falha forçada após DELETE/antes do último INSERT, rollback integral, concorrência de primeira criação e de atualização, diagnóstico concorrente sem sobrescrever conteúdo vencedor e rejeição por propriedade; comprovar data textual aceita pelo parser mas recusada pelo PostgreSQL com diagnóstico docDate=null e integridade após recuperação, usando banco temporário/fakes e sem aumentar timeouts globais.

### Implementation for User Story 3

- [X] T034 [US3] Completar fronteira segura de erros e try/catch em `apps/api/src/ingestion/ingestion.service.ts`, distinguindo entrada inválida, falha individual e infraestrutura, aguardando rollback antes do diagnóstico; preservar causa operacional segura sem copiar payload bruto/.message de SDK, chaves, tokens, URLs assinadas ou headers para resultado/log/trace, e impedir publicação parcial após falha em grupo posterior.
- [X] T035 [US3] Implementar upsert diagnóstico de documento existente em `apps/api/src/ingestion/ingestion.service.ts`, alterando exclusivamente status=failed/errorMessage/updatedAt com guarda de proprietário, também quando concorrente criou o registro após lookup; nunca substituir último hash/título/metadata/chunks e reconsultar ID/count próprios para o resultado failed.
- [X] T036 [US3] Implementar registro mínimo de falha nova em `apps/api/src/ingestion/ingestion.service.ts`: usar dados interpretados seguros ou título do arquivo/ambiente inferível/shared diagnóstico/tipo note/projeto-data null/metadata{}, hash bruto disponível ou SHA256 vazio sem leitura, zero trechos/statusfailed; em erro de data PG usar docDate=null, e em falha do diagnóstico reportar infraestrutura sem inventar ID ou sucesso.
- [X] T037 [US3] Finalizar retomada e limites transacionais em `apps/api/src/ingestion/ingestion.service.ts`, limpando erro no sucesso sem skip indevido, validando invariantes antes do commit e apenas finalizando duração depois; preservar consultas/locks curtos, grupos<=100 e timeout existente com rollback, sem prometer versão remota mais recente ou geração única entre chamadas concorrentes.
- [X] T038 [US3] Executar T032/T033 e suites de embeddings/ingestão afetadas, registrando em `specs/004-pipeline-ingestao-genkit/validation.md` snapshots anteriores/depois, rollback, concorrência, failed/retomada e indisponibilidade sanitizada; comprovar atomicidade com PostgreSQL real de teste, não apenas uma simulação do método transaction.

**Checkpoint**: Os três incrementosP1 estão aprovados localmente. Falhas operacionais preservam conteúdo; ausência de banco é informada sem sucesso fictício.

## Phase 6: User Story 4 - Sincronizar e consultar somente minhas notas (Priority: P2)

**Goal**: Três rotas manuais seguras, lote sequencial contabilizado, diagnóstico completo e exclusão interna por chave.

**Independent Test**: Duas sessões JWT reais, banco temporário, S3/IA fake; verificar200/400/401/503, escopo por sessão, paginação, ignorados, erros individuais, left join/ordem e cascade sem excluir objetoR2.

### Tests for User Story 4

- [X] T039 [P] [US4] Criar `apps/api/test/integration/ingestion-diagnostic.test.ts` pelo OpenAPI: JWT real com dois usuários, body/schema inválido/traversal400, identidade extra sem ampliar escopo, token MCP/expirado/inativo/ausente401, dois POSTs explicitamente200, failed individual200, global503 sanitizado, no-store e lista própria ordenada incluindo pending/failed/zero trechos; verificar que rejeições não fazem I/O externo.
- [X] T040 [P] [US4] Ampliar `apps/api/src/ingestion/ingestion.service.spec.ts` para lote com múltiplas páginas/prefixo físico, nota válida/falha/anexos/fora da raiz, processamento estritamente sequencial e flow comum, []/contadores0 sem objetos, invariantes total/soma e falha global de listagem/diagnóstico com partialResults seguros após progresso, sem excluir documentos ausentes na listagem.
- [X] T041 [P] [US4] Ampliar `apps/api/test/integration/ingestion-persistence.test.ts` com exclusão por usuário/chave, deleted true/false, cascade sem órfãos nem delete R2, isolamento contra outro usuário, lista left join/count numérico/datasISO e statusfailed ainda com chunks antigos, preservando as suites de publicação da US1–US3.

### Implementation for User Story 4

- [X] T042 [US4] Implementar syncAllForUser em `apps/api/src/ingestion/ingestion.service.ts` com validação de identidade/prefixo antes de I/O, listObjects completo do usuário, ingestFile sequencial com force e um resultado por objeto retornado; ignorados não baixam conteúdo, falha individual continua, totalFiles=results.length=indexed+skipped+ignored+failed, e falha global lança erro seguro com partialResults já concluídos para CLI.
- [X] T043 [US4] Implementar listDocumentsForUser em `apps/api/src/ingestion/ingestion.service.ts` com filtro explícito de usuário, left join/COUNT(document_chunks.id), conversão de count para número, updatedAt DESC e serialização ISO/data-null, validando a lista shared inclusive[]/documento sem trechos e sem devolver conteúdo integral ou vetores.
- [X] T044 [US4] Implementar deleteDocumentByKey em `apps/api/src/ingestion/ingestion.service.ts` por buildKey e DELETE documents WHERE user_id+r2_key RETURNING id; retornar deleted conforme existência, usar cascade existente e nunca chamar deleteObject nem criar rota nova de exclusão.
- [X] T045 [US4] Implementar `apps/api/src/ingestion/ingestion.controller.ts` com JwtAuthGuard exclusivo/CurrentUser.id, @Body unknown/safeParse shared, @HttpCode(200) nos dois POSTs e no-store, sync-file/sync-all/documents conforme OpenAPI; converter entrada inválida em400 e infraestrutura em503 seguro, sem usar userId do corpo ou devolver partialResults como lote HTTP concluído.
- [X] T046 [US4] Registrar controller/AuthModule no `apps/api/src/ingestion/ingestion.module.ts`, completar overrides de teste em `apps/api/test/support/auth-app.ts` para IA fake/flow real e verificar integração em `apps/api/src/app.module.ts`, preservando guards separados, metadata e shutdown; não abrir reflection na API nem antecipar MCP/webhooks.
- [X] T047 [US4] Executar T039–T041 e integrações anteriores pelo runner de `apps/api/package.json`, registrando em `specs/004-pipeline-ingestao-genkit/validation.md` códigos HTTP, isolamento, paginação/contadores, lista e cascade; manter rede real desativada e liberar a próxima fase após esse gate local mesmo que T048 aguarde ambiente externo.
- [X] T048 [US4] Executar aceites HTTP reais e exclusão interna de nota controlada pelas seções7–8 de `specs/004-pipeline-ingestao-genkit/quickstart.md`, com sessões administrativas de dois usuários de teste e arquivoR2 preservado; registrar200/rejeições/ausência de dados alheios/deleted true-false/cascade em `specs/004-pipeline-ingestao-genkit/validation.md`; falta de sessão/infra mantém esta tarefa pendente sem impedir trabalho local independente.

**Checkpoint**: Operação HTTP/lote/exclusão validada localmente; aceite real tem evidência separada ou permanece explicitamente pendente.

## Phase 7: User Story 5 - Verificar o pipeline pelo terminal e por traces (Priority: P2)

**Goal**: CLI usa o mesmo flow e mantém DI/lifecycle corretos; UI local permite inspecionar etapas e geração.

**Independent Test**: Processo CLI com --file/--all/--force, argumentos inválidos e erros controlados apresenta JSON/códigos corretos e fecha recursos; UI registra flow/schema e atende somente localmente, com sinais encerrando após limpeza.

### Tests for User Story 5

- [X] T049 [P] [US5] Criar `apps/api/test/unit/ingestion-cli.test.ts` para seleção exclusiva file/all, UUID/usuário existente-ativo, flags desconhecidas/repetidas/posicionais, force, configuração inválida, saída individual/lote/partialResults e códigos0/1, app.close em sucesso/erro/close falho e ausência de efeitos ao importar runner, com dependências injetadas/fake sem exigir PostgreSQL nos unitários; acrescentar `apps/api/test/integration/ingestion-cli.test.ts` para provar em processo real o bootstrap tsx com classes dist e DI metadata, usando rede fake e banco temporário.
- [X] T050 [P] [US5] Ampliar `apps/api/test/unit/genkit-lifecycle.test.ts` e `apps/api/test/unit/genkit-compatibility.test.ts` para runtime de `apps/api/src/scripts/genkit-dev.ts`: contexto sem listen, flow registrado uma vez/schema visível, fronteira compilada, reflection loopback e encerramento SIGINT/SIGTERM após limpeza do pool/stopServers; confirmar representação de consulta RETRIEVAL_QUERY compatível pelas provas de T015, sem implementar search_memory.

### Implementation for User Story 5

- [X] T051 [US5] Criar runner importável/entrypoint em `apps/api/src/scripts/run-ingestion.ts` com reflect-metadata, loadRootEnv e parseArgs estrito antes de recursos, usuário UUID existente/ativo antes de I/O externo e seleção file/all exclusiva; carregar AppModule e token IngestionService do mesmo grafo dist por import dinâmico/pathToFileURL absoluto, com imports do fonte somente de tipos, sem execução automática ao importar teste.
- [X] T052 [US5] Completar `apps/api/src/scripts/run-ingestion.ts` com ingestFile/syncAllForUser e force, JSON final conforme `contracts/ingestion.cli.md`, envelope completed=false/results apenas em erro global parcial, diagnóstico stderr seguro, código0 só sem failed/erro global/fechamento e código1 nos demais; garantir app.close no finally e limpeza de inicialização incompleta, sem process.exit que aborte teardown.
- [X] T053 [US5] Criar `apps/api/src/scripts/genkit-dev.ts` com bootstrap compilado/ambiente iguais ao CLI, contexto AppModule sem listen, resolução do serviço para registrar flow e hooks Nest SIGINT/SIGTERM; manter reflection somente loopback no modo de dev do CLI, lifecycle stopServers coordenado por T010 e procedimento de recompilar/reiniciar após mudanças, sem endpoint de debug público.
- [X] T054 [US5] Adicionar em `apps/api/package.json` preingestion:run e pregenkit:ui=`npm run build`, ingestion:run=`tsx src/scripts/run-ingestion.ts` e genkit:ui=`genkit start -- tsx --watch src/scripts/genkit-dev.ts`, preservando prebuild shared, runner .spec da US1 e scripts anteriores; conferir comando com caminhos que contêm espaços e códigos finais sem depender da transformação de decorators do tsx.
- [X] T055 [US5] Executar T049/T050 e testes de embeddings/flow necessários pelos comandos de `apps/api/package.json`, com unitários sem PostgreSQL e suite de processo/AppModule no runner de integração com banco temporário; registrar em `specs/004-pipeline-ingestao-genkit/validation.md` DI compilada, validação de flags/identidade, códigos, saída parcial e encerramento completo incluindo sinais e sentinela; comprovar registro/reflection com SDK real sem rede externa e não apenas compilação/mock.
- [X] T056 [US5] Executar ingestão real individual/--all e repetição, edição de um parágrafo e --force conforme seções3–6 de `specs/004-pipeline-ingestao-genkit/quickstart.md`, usando usuário/cofre de teste; comprovar contadores total/reused/embedded: primeira publicação3/0/3, skipped com zero geração, diff3/2/1, metadata3/3/0 e força3/0/3, além de vetores768/L2 e totais corretos dos ignorados; registrar resultados/consultas/códigos em `specs/004-pipeline-ingestao-genkit/validation.md`, mantendo pendente se faltar ambiente em vez de substituir pelo fake.
- [X] T057 [US5] Executar a Developer UI real conforme seção9 de `specs/004-pipeline-ingestao-genkit/quickstart.md`, inspecionar ingestDocument e traces de sucesso/skip/falha com entradas/duração/chamadas, confirmar ausência de geração no skip e fechamento ao encerrar; registrar evidência segura em `specs/004-pipeline-ingestao-genkit/validation.md`, sem tokens/conteúdo pessoal nem exposição de reflection em rede; verificar consulta isolada pelo serviço/prova T015 sem antecipar toolMCP.

**Checkpoint**: CLI e UI aprovados localmente; R2/Gemini/HTTP/traces reais só têm aceite com as evidências específicas T048/T056/T057.

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Concluir revisão, gates centralizados e rastreabilidade. T058–T062 podem avançar após integração local mesmo com aceites externos aguardando ambiente; T063 só aprova a entrega integral com esses aceites comprovados.

- [X] T058 Auditar `apps/api/src/ai/`, `apps/api/src/ingestion/`, `apps/api/src/scripts/`, `packages/shared/src/` e diff contra `specs/004-pipeline-ingestao-genkit/spec.md`, `plan.md`, `data-model.md`, `contracts/` e constituição 2.0.0: constraints/nulabilidade/counters, propriedade, sanitização e imports centralizados, alias sem casts, fim de recursos, força manual explícita registrada no trace e fronteiras com Specs05–07; registrar ajustes funcionais e evidências necessárias em `specs/004-pipeline-ingestao-genkit/validation.md`, sem migrations/FTS/MCP/fila/webhook/grafo/web não previstos.
- [X] T059 Executar npm install na raiz, builds de packages/shared/apps/api e suites unit/integration completas com `apps/api/package.json`/`package-lock.json` finais; registrar versões/códigos/contagens e execução explícita dos .spec novos em `specs/004-pipeline-ingestao-genkit/validation.md`, preservando testes anteriores e banco temporário, sem redeR2/Gemini nos testes automáticos.
- [X] T060 Aplicar `npm run lint:fix && npm run format` da raiz ao código do escopo em `apps/api/`, `packages/shared/` e scripts afetados, usando somente `eslint.config.mjs`, `.prettierrc` e `.prettierignore`; revisar diff para preservar lógica e registrar correção funcional separadamente em `specs/004-pipeline-ingestao-genkit/validation.md`, sem novas exclusões para ocultar falhas.
- [X] T061 Executar `npm run lint && npm run format:check` na raiz, exigindo ambos código0 e lint sem erros/warnings, registrando em `specs/004-pipeline-ingestao-genkit/validation.md`; após qualquer correção nova, repetir checks finais e somente os builds/testes afetados quando houver mudança funcional ou preocupação não resolvida.
- [X] T062 Conferir os comandos e cenários de `specs/004-pipeline-ingestao-genkit/quickstart.md` e contratos contra evidências de T013/T025/T031/T038/T047–T048/T055–T057/T059–T061, corrigir apenas documentação/comandos divergentes e executar o que ainda não foi demonstrado; revisar JSON/referências locais e deixar explícitos aceites externos pendentes, sem repetir suites aprovadas sem justificativa.
- [X] T063 Consolidar cobertura FR-001–FR-026 e SC-001–SC-009 em `specs/004-pipeline-ingestao-genkit/validation.md`, separando provas locais de R2/Gemini/HTTP/UI reais; registrar status final somente com todas as tarefas/gates e T048/T056/T057 demonstrados, mantendo causas concretas para pendências e a semântica da checklist de requisitos como revisão documental, não implementação.

## Dependencies & Execution Order

### Phase Dependencies

1. **Setup:** T001→T002; depois T003 e T004 em arquivos distintos. A instalação e o lock não são concorrentes com outras mutações de manifests.
2. **Fundação:** após setup, escrever T005/T006/T007 em paralelo. T008 atendeT005, T009 atendeT006, T010 atendeT007; T011 é independente desses ramos após setup, mas não concorre com sua própria suite de storage. T012 depende de T003/T004/T010. T013 exige T008–T012 e testes fundacionais aprovados.
3. **US1:** apósT013, escrever T014/T015/T016/T017 em paralelo. T018→T019 implementam chunker; T020 implementa embeddings em outro arquivo. T021 registra flow/serviço, T022 integra leitura/filtro e T023 publicação; manter T021→T022→T023 sequenciais no mesmo serviço. T024 integra módulos/runner após componentes. T025 fecha o gate local.
4. **US2:** apósT025, T026/T027 são arquivos distintos; T028→T029→T030 são sequenciais no serviço. T031 exige ambos os grupos de testes e comportamento aprovado.
5. **US3:** apósT031, T032/T033 independentes; T034→T035→T036→T037 sequenciais no serviço. T038 fecha o gate local, incluindo concorrência/rollback reais do banco de teste.
6. **US4:** apósT038, T039/T040/T041 escrevem testes em arquivos distintos; T042→T043→T044 são sequenciais. T045 implementa controller e pode avançar com T042–T044 usando assinaturas estabilizadas; T046 integra. T047 fecha gate local. T048 depende de T047 e ambiente real, mas não bloqueia o trabalho local da US5.
7. **US5:** apósT047, T049/T050 independentes; T051→T052 implementam runner. T053 usa outro arquivo e pode avançar junto a T051/T052 após testes. T054 integra scripts depois dos dois ramos e não concorre com T024/package.json. T055 fecha gate local. T056/T057 exigem seus ambientes próprios e o código aprovado; não são substituíveis por T055.
8. **Acabamento:** após integração localT055, T058→T059→T060→T061→T062 avançam sequencialmente, reutilizando evidências. T063 exige tambémT048/T056/T057 concluídos para aceitar a spec inteira. Pendência externa não impede corrigir código/guias e concluir gates locais.

### User Story Dependency Graph

```mermaid
flowchart TD
    S[Setup T001 a T004] --> F[Fundação T005 a T013]
    F --> U1[US1 Publicação semântica T014 a T025]
    U1 --> U2[US2 Skip e diff T026 a T031]
    U2 --> U3[US3 Falhas e recuperação T032 a T038]
    U3 --> U4[US4 HTTP e lote local T039 a T047]
    U4 --> H[US4 Aceite real T048]
    U4 --> U5[US5 CLI e UI local T049 a T055]
    U5 --> E[US5 Aceites reais T056 e T057]
    U5 --> Q[Revisão e gates locais T058 a T062]
    H --> A[Aceite integral T063]
    E --> A
    Q --> A
```

As dependências refletem o serviço compartilhado desta feature; não se afirma independência de implementação entre todas as histórias. Independência de teste significa conseguir comprovar cada incremento por seu cenário, sem depender de um frontend ou da Spec05.

### Shared Files and Integration Boundaries

- `packages/shared/src/schemas/ingestion.schema.ts` e index: T008, depois somente ajustes justificados por testes/auditoria; não manter cópia local dos contratos.
- `packages/shared/src/env.schema.ts` e `.env.example`: T009 preserva as famílias anteriores e R2_VAULT_ROOT.
- `apps/api/src/ai/genkit.provider.ts`: T010 controla o único loader; T021/T020/T053 usam imports de tipos sem antecipar imports de valor.
- `apps/api/src/ingestion/markdown-chunker.service.ts`: T018→T019; não editar simultaneamente para hierarquia e parágrafos.
- `apps/api/src/ingestion/ingestion.service.ts`: T021→T022→T023→T028→T029→T030→T034→T035→T036→T037→T042→T043→T044; nenhuma dessas mutações é marcada[P].
- `apps/api/src/ingestion/ingestion.service.spec.ts`: T016→T026→T032→T040; testes de histórias diferentes que compartilham o arquivo são sequenciais.
- `apps/api/test/integration/ingestion-persistence.test.ts`: T017→T027→T033→T041; preservar cenários anteriores a cada ampliação.
- `apps/api/package.json`: T002→T024→T054→T059, serializar alterações do lock e runner.
- `apps/api/test/support/auth-app.ts`: T012 antes de T046; preservação de fixtures sem rede e guard real.
- `specs/004-pipeline-ingestao-genkit/validation.md`: serializar atualizações de evidência ou consolidar por bloco; `[P]` nunca autoriza escrita concorrente no mesmo ledger.

### Within Each User Story

Testes requeridos antes do comportamento, modelos/contratos antes de serviços, serviços antes da integração e gate local antes de usar o incremento seguinte. Quando teste exige componente ainda inexistente, registrar falha esperada e continuar sua implementação; não tratar falha de importação como aprovação. Checkpoints técnicos não autorizam ignorar requisitosP1 posteriores nem encerrar a spec antes do aceite integral.

### Parallel Opportunities

| Janela | Tarefas | Condição |
| --- | --- | --- |
| Setup | T003/T004 | T002 concluída; fixtures diferentes. |
| Fundação | T005/T006/T007 | Setup fechado; testes em arquivos distintos. |
| Fundação implementação | T008/T009/T010/T011 | Contratos dos testes definidos; sem editar barrel/manifests em paralelo. T012 esperaT010. |
| US1 testes | T014/T015/T016/T017 | T013 fechado. |
| US1 componentes | T018→T019 e T020 | Arquivos distintos; integrar em T021–T024 depois. |
| US2 testes | T026/T027 | US1 local aprovada. |
| US3 testes | T032/T033 | US2 local aprovada. |
| US4 testes | T039/T040/T041 | US3 local aprovada. |
| US4 implementação | T045 e T042→T043→T044 | Contratos estabilizados; controller e serviço em arquivos diferentes. |
| US5 testes | T049/T050 | T047 aprovado. |
| US5 bootstraps | T051→T052 e T053 | Mesmas assinaturas compiladas, arquivos distintos. |
| Aceites externos e gates | T048/T056/T057 versus T058–T062 | Ambientes próprios; serializar o ledger e não rodar force/edição concorrentes na mesma nota. |

## Parallel Example: User Story 1

ApósT013, escrever T014/T015/T016/T017 em paralelo, sem compartilhar arquivos de testes. Depois, o scanner T018→T019 pode avançar junto ao serviço de embeddings T020. O serviço/persistência T021→T022→T023 e a integraçãoT024 permanecem sequenciais antes deT025.

## Parallel Example: User Story 2

ApósT025, T026 escreve a suite unitária e T027 a suite PostgreSQL. Não há paralelismo entre T028/T029/T030, pois alteram o mesmo serviço. T031 valida o incremento inteiro e preserva suites da US1.

## Parallel Example: User Story 3

ApósT031, T032 e T033 podem ser escritos em paralelo. Diagnóstico existente/novo T035/T036 permanece sequencial no serviço; não criar dois writers concorrentes desse arquivo para acelerar a história. T038 comprova rollback em banco real de teste.

## Parallel Example: User Story 4

ApósT038, escrever T039/T040/T041 em paralelo. Depois, controller T045 pode avançar enquanto lote/lista/delete T042→T043→T044 são implementados sequencialmente. Integrar porT046 antes deT047; a operação realT048 pode aguardar credenciais enquanto a US5 avança localmente.

## Parallel Example: User Story 5

ApósT047, T049 e T050 cobrem interfaces diferentes. O runner T051→T052 e bootstrap UI T053 podem avançar em arquivos separados, reunindo scripts porT054. A nota usada em T056 não deve receber force/edição simultâneos deT057; executar aceites externos em ordem ou com fixtures distintas.

## Implementation Strategy

### MVP First (User Story 1 Only)

Concluir T001–T025 entrega um incremento técnico demonstrável: uma nota própria, semântica e atomicamente indexada, com embedding normalizado e teste isolado. Esse é o MVP sugerido para demonstração interna, sem HTTP/CLI completo. Para operação manual regular, completar também US2/US3 (requisitosP1 de custo/integridade) e US4/US5; não marcar a Spec04 concluída no checkpoint US1.

### Incremental Delivery

1. Fechar setup/fundação, preservando configuração e isolamento das Specs01–03.
2. Demonstrar US1 com fixtures e PostgreSQL de teste.
3. Acrescentar idempotência/diff da US2 e recuperação da US3, verificando cada cenário separadamente.
4. Integrar controle autenticado e lote da US4; testar localmente e executar aceite real quando disponível.
5. Integrar CLI/UI da US5, comprovar metadata/lifecycle e depois executar ingestão/traces externos controlados.
6. Concluir gates da raiz e rastreabilidade somente com evidência de todos os aceites exigidos.

### Execution Summary

| Grupo | Tarefas | Quantidade |
| --- | --- | --- |
| Setup | T001–T004 | 4 |
| Fundação | T005–T013 | 9 |
| US1 (P1) | T014–T025 | 12 |
| US2 (P1) | T026–T031 | 6 |
| US3 (P1) | T032–T038 | 7 |
| US4 (P2) | T039–T048 | 10 |
| US5 (P2) | T049–T057 | 9 |
| Acabamento | T058–T063 | 6 |
| Total | T001–T063 | 63 |

### Requirement Coverage

| Requisitos | Tarefas principais |
| --- | --- |
| FR-001 | T017–T025 |
| FR-002 | T011/T016/T017/T022/T023/T027/T033/T039/T041–T048 |
| FR-003 | T011/T016/T022/T040/T042 |
| FR-004–FR-007 | T014/T018/T019/T025 |
| FR-008–FR-010 | T026–T031 |
| FR-011–FR-012 | T010/T015/T020/T027/T029/T032/T050 |
| FR-013 | T017/T023/T027/T033/T037/T038 |
| FR-014–FR-015 | T016/T022/T032–T038 |
| FR-016 | T041/T044/T048 |
| FR-017 | T007/T021/T024/T040/T042/T049–T055 |
| FR-018 | T005/T008/T039/T045–T048 |
| FR-019 | T040/T042/T047/T056 |
| FR-020 | T005/T008/T039/T041/T043/T047/T048 |
| FR-021 | T005/T008/T007/T021/T039/T049 |
| FR-022 | T049/T051/T052/T054/T055/T056 |
| FR-023 | T004/T006/T009/T013 |
| FR-024 | T007/T010/T050/T053/T055/T057 |
| FR-025 | Gates T025/T031/T038/T047/T055 e aceites reais T048/T056/T057 |
| FR-026 | T001/T002/T013/T024/T058–T063 |

| Resultado | Evidência necessária |
| --- | --- |
| SC-001 | T017/T025; nota real e consulta vetorial emT056. |
| SC-002 | T014/T018/T019/T025. |
| SC-003 | T026/T028/T031 e reexecução realT056. |
| SC-004 | T026/T027/T029/T031 e edição controladaT056. |
| SC-005 | T015/T032–T038; recuperação real pelo roteiroT048/T056. |
| SC-006 | T011/T016/T027/T033/T039/T041/T047/T048. |
| SC-007 | T040/T042/T047/T056. |
| SC-008 | T007/T010/T049–T057. |
| SC-009 | T039/T041/T043/T044/T047/T048. |

## Notes

- Marcadores desta lista representam execução, não qualidade revisada de requisitos. Não alterar `checklists/requirements.md` para simular implementação concluída.
- As tarefas operacionais exigem recursos de teste e evidências reais; se indisponíveis, manter checkbox vazio com causa no ledger e continuar trabalho independente.
- Não criar tabelas/migrations novas, busca/toolsMCP, webhooks, fila/debounce, extração multimodal, arestas ou frontend. Não ampliar o escopo apenas porque o schema das próximas etapas já existe.
- Esta geração não instala dependências, modifica fontes de aplicação nem executa aceites. Pré/pós-hooks seguem `.specify/extensions.yml`; nenhum hook registrado na verificação desta invocação.
