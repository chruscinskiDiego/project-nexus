# Tasks: Spec 03 — Storage R2 & Contrato de Notas

**Input**: Design documents from `specs/003-storage-r2-notas/`.

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md); constituição 1.2.0, com emenda aprovada para o escopo da Spec 03 e a convenção de paths.

**Tests**: Solicitados expressamente na spec e detalhados no plano. Usar `node:test`, `node:assert/strict` e `@nestjs/testing`, sem Jest. Escrever os testes de cada incremento antes do comportamento correspondente e observar a falha esperada; falha apenas por fixture quebrada não comprova comportamento. Suites existentes permanecem obrigatórias.

**Organization**: Cinco fases de histórias, seguindo P1/P1/P1/P2/P2. Entrega concluída: 56/56 tarefas comprovadas em validation.md, incluindo smoke, HTTP e sync reais. Branch existente `feat/r2`, feature selecionada `003`.

## Format: `[ID] [P?] [Story] Description`

- `[P]` identifica arquivos distintos que podem avançar juntos depois dos pré-requisitos expressos; não autoriza executar antes deles nem pressupõe vários agentes.
- `[US1]`–`[US5]` correspondem às histórias da spec. Setup, fundação e acabamento não recebem label de história.
- IDs crescentes são a ordem sequencial segura. A seção de dependências identifica quais blocos podem ser antecipados.
- Caminhos são relativos à raiz do repositório. Registrar evidências por tarefa em `specs/003-storage-r2-notas/validation.md`; escritas nesse registro devem ser serializadas quando houver trabalho paralelo.

## Path Conventions

- Backend e testes: `apps/api/src/`, `apps/api/test/`.
- Schemas/contratos portáveis: `packages/shared/src/`; sem importar Node pelo barrel.
- Configuração da raiz: `.env.example`, `package-lock.json`, `eslint.config.mjs`, `.prettierrc`, `.prettierignore`.
- Guia operacional: `docs/obsidian-remotely-save.md`. Cofre de teste e binários reais ficam fora do Git.
- Nenhuma migration, ingestão, escrita em documents/chunks, servidor/tools MCP, webhook, debounce ou frontend nesta entrega.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Preparar dependências, compilação e dados sintéticos sem mudar arquitetura ou ferramentas da raiz. Após T001, T002–T004 são independentes.

- [X] T001 Adicionar `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `gray-matter`, `js-yaml@4.3.2` e `@types/js-yaml` ao workspace em `apps/api/package.json`, atualizar `package-lock.json` por npm na raiz e registrar versões resolvidas compatíveis com Node 24, preservando dependências das Specs 01–02.
- [X] T002 [P] Excluir `src/**/*.spec.ts` somente do build de produção em `apps/api/tsconfig.build.json`, conferindo que `apps/api/tsconfig.test.json` continua incluindo fontes e testes e preservando modo estrito, decorators e `reflect-metadata`; não adicionar exclusões de lint/formatação.
- [X] T003 [P] Criar `apps/api/test/support/storage-fixtures.ts` com seis variáveis R2 sintéticas, dois UUIDs válidos distintos, conteúdos UTF-8/binário/zero bytes, respostas paginadas e fakes capturáveis de S3/presigner, sem credenciais reais, rede ou dependência da existência do módulo storage.
- [X] T004 [P] Criar `specs/003-storage-r2-notas/validation.md` com registro de comandos/saídas/versões, seções de evidência por história e estados separados para validação local, smoke real, diagnóstico HTTP e sync manual; iniciar todos os aceites externos como pendentes.

**Checkpoint**: Dependências resolvidas, testes colocalizados compiláveis fora da distribuição de produção e fixtures disponíveis; nenhum acesso R2 executado pelo setup.

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Estabelecer schemas e utilitários comuns, sem implementar as histórias antecipadamente.

**Blocking gate**: Concluir T005–T013 antes de iniciar histórias. T010 e T011 podem avançar juntos após T009.

- [X] T005 Escrever primeiro `apps/api/test/unit/storage-environment.test.ts` para obrigatoriedade/defaults das seis variáveis, limites inclusivos 60/86400/default 900, erros sem segredos, somente R2 sem GOOGLE/JWT/DATABASE e schemas reduzidos de seed/banco intactos; criar também `apps/api/test/unit/note-contract.test.ts` para campos opcionais/nullable, enum, limites e tipos de T007–T008, Date/string, passthrough, PathMetadata e tipos compartilhados. Usar fixtures de T003 e observar falha antes de adicionar os schemas.
- [X] T006 Adicionar campos R2 ao objeto base e derivar `StorageEnvSchema`, `StorageEnvironment` e `parseStorageEnvironment` em `packages/shared/src/env.schema.ts`; reproduzir literalmente `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`: "mínimo 1"; `R2_ENDPOINT`: "obrigatório, explícito" e URL; TTL: "coerção; inteiro inclusivo 60–86400; default 900"; não ampliar picks de banco/seed nem expor valores nos erros.
- [X] T007 Criar `packages/shared/src/schemas/note.schema.ts` com enum exato `daily-log`, `architecture`, `meeting`, `snippet`, `reference`, `note`, schema passthrough e todos os campos conhecidos opcionais; citar/aplicar `title`: "trim, 1–200"; `environment`: "trim, 1–60"; `project`: "string/null/ausente" e "trim, 1–100 quando string"; `type`: "somente valores permitidos"; `date`: "string/Date/null/ausente", "string trim; Date ISO UTC truncada em 10 caracteres; regex YYYY-MM-DD"; `tags`: "trim e mínimo 1 por item; array vazio aceito"; extras: "preservados por passthrough". Exportar `NoteFrontmatter = z.output<typeof noteFrontmatterSchema>` e `NoteFrontmatterInput = z.input<typeof noteFrontmatterSchema>`, sem defaults/calendário/deduplicação novos.
- [X] T008 Completar `packages/shared/src/schemas/note.schema.ts` com `pathMetadataSchema`/tipo inferido, `ParsedNote` e `StorageObjectSummary`: PathMetadata.userId "UUID string", filename "string não vazia", environment/project "string não vazia ou null", docType `DocType`, docDate "string YYYY-MM-DD ou null", isAttachment boolean, r2Key/relativePath strings; ParsedNote.environment "Frontmatter explícito ou path; falta dos dois gera erro", project/docDate "Campo explicitamente presente, inclusive null, ou path.", tags "Frontmatter.tags ou [].", metadata `Record<string, unknown>`, body "Corpo após remoção apenas do frontmatter, sem trim no parse.", rawContent "Entrada integral, inclusive BOM e quebras originais se presentes.", hash "SHA-256 hexadecimal minúsculo, 64 caracteres, dos bytes UTF-8 de rawContent."; resumo: "r2Key: string; relativePath: string; size: number >= 0; etag: string/null; lastModified: string ISO/null." Manter título e demais conteúdos como string, sem Buffer no shared.
- [X] T009 Reexportar novos contratos e schema/parser de ambiente em `packages/shared/src/index.ts` e manter `apps/api/src/config/env.schema.ts` como fachada da validação compartilhada; adicionar os seis exemplos R2 em `.env.example`, preservando contratos de tokens e o carregamento explícito de `.env` por `packages/shared/src/node.ts`.
- [X] T010 [P] Criar política comum de validação/normalização e `shouldIgnoreKey` em `apps/api/src/storage/storage-key.ts`: userId "Validado em cada entrada pública de I/O; na rota vem exclusivamente de CurrentUser.", relativePath "Caminho relativo com separadores `/`; sem segmento `..`; não vazio em operações de objeto.", r2Key "Prefixo exato `${userId}/` seguido do caminho relativo; chave física mantém acentos/espaços/caixa." Normalizar barras invertidas/iniciais, recusar traversal antes dos ocultos, manter segmentos vazios internos e prefixo vazio só na listagem; filtrar qualquer segmento iniciado por `.`, `.tmp`, `.conflict` sem distinção de caixa e marcadores `/`, sem excluir anexos legítimos.
- [X] T011 [P] Criar utilitário único `computeContentHash` em `apps/api/src/storage/content-hash.ts`, com entrada string/Buffer, UTF-8 para texto e bytes originais para Buffer, saída "SHA-256 hexadecimal minúsculo, 64 caracteres"; não aplicar trim, unificar CRLF/LF, usar ETag nem importar esse utilitário no barrel compartilhado.
- [X] T012 Adaptar `apps/api/test/support/auth-fixtures.ts`, `apps/api/test/unit/environment.test.ts`, `apps/api/test/unit/auth-environment.test.ts` e `scripts/validate-foundation.mjs` às variáveis R2 obrigatórias usando dados sintéticos de T003; localizar com rg outras inicializações de EnvSchema/AppModule e corrigir apenas fixtures/configuração necessárias, sem conectar ao R2 ou alterar autenticação.
- [X] T013 Validar a fundação com builds de `packages/shared`/`apps/api`, `npm run build:test -w apps/api` e execução direcionada de `dist-test/test/unit/storage-environment.test.js`, `dist-test/test/unit/note-contract.test.js` e dos testes de ambiente existentes; registrar comandos e resultados em `specs/003-storage-r2-notas/validation.md`, mantendo o runner global de `.spec.js` para T021 quando esses arquivos já existirem.

**Checkpoint**: Schemas e política comum disponíveis; testes de ambiente aprovados sem R2 real; todas as histórias podem iniciar segundo suas dependências.

## Phase 3: User Story 1 - Armazenar e consultar somente meus arquivos (Priority: P1) — MVP

**Goal**: Wrapper R2 com CRUD, metadados, paginação filtrada e assinatura, sempre restrito ao UUID informado.

**Independent Test**: Com fakes de dois proprietários, provar comandos/chaves corretos, zero envios para entrada inválida, bytes preservados, listagem completa, prazos e erros; módulo pode ser instanciado sem fazer rede. Smoke real integrado será US4.

### Tests for User Story 1

- [X] T014 [P] [US1] Escrever suite de contrato/comportamento em `apps/api/src/storage/r2-storage.service.spec.ts`, conforme `contracts/storage-service.md`: dois UUIDs, prefixo semelhante/alheio, traversal e chave vazia sem SDK/presigner; UTF-8/Buffer/zero bytes; metadados null; NoSuchKey/HEAD NotFound versus NoSuchBucket/403/rede/5xx; duas páginas com primeira inteiramente filtrada, token ausente/repetido e resposta fora do prefixo; TTL 60/86400/default e inválidos; put createOnly/412 e teardown. Observar falhas antes das implementações correspondentes.

### Implementation for User Story 1

- [X] T015 [P] [US1] Escrever primeiro os testes de configuração/ciclo de criação sem rede em `apps/api/test/unit/storage-client.test.ts` e então implementar a factory exportada `createR2Client(env: StorageEnvironment): S3Client`, tokens `R2_CLIENT`/`R2_PRESIGNER` e providers em `apps/api/src/storage/storage-client.provider.ts` com configuração validada, endpoint/credenciais explícitos, region `auto`, forcePathStyle true e requestChecksumCalculation/responseChecksumValidation `WHEN_REQUIRED`; permitir uso direto conforme quickstart e substituição por fakes, sem HEAD de bucket ou rede na criação. Esses testes têm escopo distinto da suite do wrapper T014.
- [X] T016 [US1] Criar estrutura tipada de `R2StorageService` com construtor `(client, config, presigner)` na ordem definida em `contracts/storage-service.md` e helper interno `buildUserKey` em `apps/api/src/storage/r2-storage.service.ts`, reutilizando T010 em todas as entradas antes de SDK/assinatura; definir PutObjectInput "userId, relativePath, content: string/Buffer; contentType?: string; createOnly?: boolean (default false)." e PutObjectResult "r2Key: string; etag: string/null; contentHash: string."; mapear invalidez de chave para 400/INVALID_STORAGE_KEY sem dados brutos.
- [X] T017 [US1] Implementar put/getText/getBuffer/head/delete em `apps/api/src/storage/r2-storage.service.ts`: conteúdo padrão `text/markdown; charset=utf-8`, hash dos bytes enviados via T011, IfNoneMatch `*` para createOnly e 412→409/STORAGE_OBJECT_EXISTS; consumir stream uma vez, preservar ETag opaco e datas ISO; Head "size: number >= 0; contentType: string/null; etag: string/null; lastModified: string ISO/null."; texto "r2Key, content: string; contentType, etag, lastModified: string/null."; não tratar tamanho ausente como zero; GET ausente→404, HEAD ausente→null, delete ausente idempotente, falhas operacionais/NoSuchBucket→503 sanitizado.
- [X] T018 [US1] Implementar `listObjects` em `apps/api/src/storage/r2-storage.service.ts` com ListObjectsV2 sem Delimiter, Prefix exato do usuário, todas as páginas, filtro comum de T010 e resumo de T008; continuar após página toda filtrada, recusar resposta fora do prefixo e truncamento sem token novo, preservar ordem do serviço e não expor ContinuationToken na resposta pública.
- [X] T019 [US1] Implementar `getPresignedDownloadUrl` e OnModuleDestroy em `apps/api/src/storage/r2-storage.service.ts`, assinando GetObject com cliente/provider T015; validar prazo number inteiro 60–86400 antes de invocar presigner, usar default R2 quando omitido e responder 400/INVALID_PRESIGNED_TTL nos inválidos; encerrar cliente sem logar credenciais/URL assinada e sem exigir HEAD antes de assinatura.
- [X] T020 [US1] Criar `apps/api/src/storage/storage.module.ts` com providers e exportação de R2StorageService e importá-lo em `apps/api/src/app.module.ts`, preservando Auth/Database/Health existentes e startup sem rede R2; controller, import de AuthModule para sua guarda e exportação do parser serão adicionados em T038.
- [X] T021 [US1] Acrescentar `dist-test/src/storage/*.spec.js` ao script `test:unit` em `apps/api/package.json` depois de T014, preservando `dist-test/test/unit/*.test.js`, prebuild compartilhado e `--require reflect-metadata`; manter as suites compiladas por `apps/api/tsconfig.test.json`, sem Jest nem wrapper que duplique execução.
- [X] T022 [US1] Executar os testes unitários da US1 e confirmar módulo/startup sem conexão externa; registrar em `specs/003-storage-r2-notas/validation.md` evidências de isolamento, paginação, assinatura, bytes/ausência/erros, teardown e execução efetiva dos `.spec.ts`, sem declarar integração real de R2 já validada.

**Checkpoint**: MVP do serviço de objetos utilizável por consumidor interno e demonstrável por testes isolados; API de diagnóstico e CLI ficam na US4.

## Phase 4: User Story 2 - Usar notas com metadados inferidos e editáveis (Priority: P1)

**Goal**: Interpretar notas existentes localmente, com inferência, precedência, título e metadata preservados.

**Independent Test**: Comparar as dez entradas da tabela da spec e notas com/sem frontmatter, sem storage, banco ou rede; rejeitar YAML inseguro/entradas inválidas de forma estruturada.

### Tests for User Story 2

- [X] T023 [P] [US2] Escrever os casos de parsing em `apps/api/src/storage/note-parser.service.spec.ts`: dez paths da spec, aliases/projeto inexistente, acentos/caixa/espaços sem renomear r2Key, três fallbacks de título e H1 em fence, overrides por campo inclusive null, tags/extras, Date/string YAML, raiz com/sem environment, nota vazia, BOM/CRLF/rawContent/hash, ignorados/traversal/anexos; validar exatamente `ParsedNote` conforme `contracts/note-format.md`, sem rede.
- [X] T024 [P] [US2] Criar `apps/api/test/unit/note-yaml.test.ts` para YAML malformado/não fechado, raiz array/escalar, rótulos javascript/json/tags JS sem efeitos colaterais e os casos de leitura/normalização da política JSON da spec: extras Date válida→ISO completo/Date inválida, aliases não cíclicos, ciclos, não finitos, tipos não JSON, undefined aninhado e chaves livres sem mutação de protótipo; manter escopo de engine distinto de T023 e reutilizar contratos já testados em `apps/api/test/unit/note-contract.test.ts` desde T005. Casos exclusivos de dump/serialização pertencem a T030.

### Implementation for User Story 2

- [X] T025 [P] [US2] Criar `NoteValidationError` em `apps/api/src/storage/note-validation.error.ts` com code/issues/path/message sanitizados para INVALID_STORAGE_KEY, IGNORED_NOTE, UNSUPPORTED_NOTE, INVALID_FRONTMATTER, INVALID_NOTE_METADATA e MISSING_NOTE_ENVIRONMENT conforme `contracts/note-format.md`; não registrar rawContent, cabeçalho ou valores secretos automaticamente.
- [X] T026 [US2] Adicionar `inferMetadataFromKey` em `apps/api/src/storage/storage-key.ts`, reutilizando validação/filtro de T010 e PathMetadata: normalizar NFD/acentos/caixa/espaços somente em metadados; projeto após projetos/projects apenas com arquivo abaixo, diário por segmento diario/daily, data por nome exato `YYYY-MM-DD.md`, `_anexos`→shared/isAttachment e environment null na raiz; validar relações com schema sem atribuir autorização ao resultado.
- [X] T027 [US2] Implementar leitura YAML segura e normalização de metadata em `apps/api/src/storage/note-yaml.ts` conforme política JSON explícita da spec: permitir abertura pura/yaml/yml com BOM opcional, exigir fechamento/mapping, ausente/vazio→{}, usar js-yaml 4/DEFAULT_SCHEMA com opções explícitas e bloquear engines javascript/json; copiar JSON/aliases não cíclicos, converter Date extra válida→ISO completo e rejeitar ciclos, Date inválida, undefined aninhado, tipos não JSON e não finitos com caminho, sem descartar campos ou mutar protótipos. Preparar omissão de undefined superior exclusivamente para serialização T031.
- [X] T028 [US2] Implementar `NoteParserService` com construtor sem argumentos e `parseMarkdownNote` em `apps/api/src/storage/note-parser.service.ts` usando T025–T027 e schema compartilhado: prevalência por presença sem `??` para project/date nulos, ambiente efetivo obrigatório, título frontmatter→primeiro H1 ATX fora de fences→filename, tags ausentes→[], metadata só extras/tags presentes, body sem trim e rawContent integral, hash pelo utilitário T011; recusar ignorados/anexos/arquivos fora do contrato sem buscar dados remotamente.
- [X] T029 [US2] Compilar e executar as suites locais de contratos/YAML/parser em `apps/api/test/unit/note-contract.test.ts`, `apps/api/test/unit/note-yaml.test.ts` e `apps/api/src/storage/note-parser.service.spec.ts`; registrar em `specs/003-storage-r2-notas/validation.md` limites/precedência/datas/títulos, ausência de execução de código e parsing sem R2/banco. Se US1/T021 ainda não terminou, executar os arquivos compilados diretamente com node:test e reflect-metadata.

**Checkpoint**: Parser pode interpretar notas locais independentemente do wrapper R2; exportação pelo módulo será integrada em T038.

## Phase 5: User Story 3 - Gerar notas compatíveis e reconhecer mudanças de conteúdo (Priority: P1)

**Goal**: Serializar notas sem perder metadados e gerar caminho de diário/hash determinísticos.

**Independent Test**: Ciclo serialize→parse preserva valores normalizados e corpo aparado com newline final; bytes idênticos produzem mesmo hash, mudanças reais nos exemplos produzem outro hash.

### Tests for User Story 3

- [X] T030 [US3] Acrescentar primeiro os testes de serialização/diário em `apps/api/src/storage/note-parser.service.spec.ts` após US2: campos nulos/ausentes/extras/tags, mesma entrada→mesmos bytes, corpo iniciado por `---`, corpo vazio/fences, Date na entrada, frontmatter inválido, hash texto/Buffer e mudanças em corpo/frontmatter/CRLF; estender `apps/api/test/unit/note-yaml.test.ts` com omissão de undefined superior, rejeição de undefined aninhado e demais exemplos da política JSON na serialização, antes de T031. Validar `Profíssional` + `2026-12-02`→`profissional/diario/2026/2026-12-02.md` e recusa de ambiente vazio/oculto/separadores/traversal e data fora do contrato.

### Implementation for User Story 3

- [X] T031 [US3] Completar serialização segura em `apps/api/src/storage/note-yaml.ts` usando overload de objeto `{content: body.trim() + '\n'}` de matter.stringify, frontmatter/metadata validados pela política JSON da spec, null preservado e propriedades superiores com undefined omitidas; undefined aninhado e demais incompatibilidades geram erro de campo. Usar dump com indentação 2, noRefs true após anticiclo, skipInvalid false e opções explícitas; preservar corpo literal começando em `---`, sem exigir ordenação canônica de propriedades.
- [X] T032 [US3] Adicionar `serializeMarkdownNote(frontmatter: NoteFrontmatterInput, body: string)` e delegação pública `computeContentHash` em `apps/api/src/storage/note-parser.service.ts`, reutilizando T031/T011 e garantindo erro estruturado antes de produzir saída inválida, sem recalcular hash sobre conteúdo normalizado durante leitura.
- [X] T033 [US3] Adicionar `buildDailyLogRelativePath` em `apps/api/src/storage/note-parser.service.ts`, normalizando ambiente e recusando vazio/segmento oculto/separadores/traversal, validando somente contrato textual de data e retornando `{env}/diario/{year}/{date}.md`, sem UUID, relógio atual ou validação extra de calendário.
- [X] T034 [US3] Executar a suite completa de `apps/api/src/storage/note-parser.service.spec.ts` e registrar em `specs/003-storage-r2-notas/validation.md` evidência de round-trip, corpo literal, datas/nullable/extras e hashes determinísticos; documentar que parse→serialize pode mudar apresentação/hash mesmo com metadados preservados.

**Checkpoint**: Ferramentas futuras podem gerar e interpretar notas pelo mesmo contrato; nenhuma tool MCP é criada.

## Phase 6: User Story 4 - Diagnosticar o armazenamento antes da ingestão (Priority: P2)

**Goal**: Integrar listagem administrativa e CLI de smoke sem depender do pipeline ou frontend.

**Independent Test**: HTTP com guard real e storage fake; runner de CLI com fakes prova todas as fases/falhas. Aceite real exige smoke no R2 e diagnóstico autenticado registrados separadamente.

### Tests for User Story 4

- [X] T035 [P] [US4] Criar `apps/api/test/integration/storage-diagnostic.test.ts` e estender `apps/api/test/support/storage-fixtures.ts` para testar o contrato `contracts/storage.openapi.json` com JwtAuthGuard/JwtStrategy reais, dois usuários ativos e storage fake: 200 só objetos próprios/no-store/lista vazia/prefixo; userId do cliente sem efeito; prefixo array/objeto/traversal→400; ausência/MCP/expirado/inativo→401 sem I/O; falha R2→503 sem segredos. Reutilizar infraestrutura de banco de teste existente.
- [X] T036 [P] [US4] Criar `apps/api/test/unit/storage-smoke.test.ts` com runner/dependências controláveis e contrato `contracts/storage-smoke.cli.md`: UUID obrigatório, opções repetidas/desconhecidas/posicionais recusadas, configuração apenas R2 sem auth/banco, import sem executar main, ciclo completo/hash/download, colisão HEAD/412 sem exclusão, falha em cada fase, cleanup próprio, upload ambíguo com runId diferente, falha de confirmação/teardown e códigos 0/1 sanitizados.

### Implementation for User Story 4

- [X] T037 [US4] Implementar `GET /storage/objects` em `apps/api/src/storage/storage.controller.ts` exclusivamente com JwtAuthGuard/CurrentUser.id, prefix opcional string escalar e mesma validação/filtro de storage, resposta array e Cache-Control no-store; respeitar 400/401/503 e schemas de `contracts/storage.openapi.json`, sem aceitar proprietário do cliente nem criar rotas de put/parser/presigner.
- [X] T038 [US4] Integrar controller, AuthModule, providers e exportação de R2StorageService/NoteParserService em `apps/api/src/storage/storage.module.ts` e conferir import em `apps/api/src/app.module.ts`, preservando os guards separados e teardown existentes, sem rede R2 no startup e sem inicialização do módulo inteiro pelo CLI.
- [X] T039 [US4] Criar entrypoint e runner importável em `apps/api/src/scripts/storage-smoke.ts`, carregar reflect-metadata antes das classes, usar loadRootEnv/parseStorageEnvironment e parsing estrito de `--user-id`; instanciar ConfigService/factory/serviços diretamente com apenas R2, sem AppModule/AuthModule/pool/consulta ou criação de usuário e sem executar main quando importado nos testes.
- [X] T040 [US4] Implementar ciclo de sucesso em `apps/api/src/scripts/storage-smoke.ts`: HEAD e put createOnly em `profissional/projetos/nexus/_smoke-test.md`, nota com título/tags/campo livre/smokeRunId omitindo environment/project, confirmação da chave na listagem, leitura/parse e igualdade dos hashes, inferência profissional/nexus/note/null, frontmatter validado separado, assinatura e GET real da URL antes de delete, HEAD final null e saída 0 somente após fechamento bem-sucedido.
- [X] T041 [US4] Implementar recuperação/limpeza de falhas em `apps/api/src/scripts/storage-smoke.ts`: execução exclusiva por UUID, recusar sobrescrita em HEAD/412, remover somente objeto confirmado da execução; após timeout ambíguo ler/comparar conteúdo/hash/runId antes de excluir, nunca excluir runId diferente nem tratar 403 como ausência; finally fecha cliente, falha funcional/cleanup/teardown mantém código 1 e fase/estado sanitizados sem URL completa ou promessa de limpeza não comprovada.
- [X] T042 [US4] Adicionar `storage:smoke` = `tsx src/scripts/storage-smoke.ts` e `prestorage:smoke` para build de shared em `apps/api/package.json`, preservando scripts existentes e runner T021; confirmar execução com `npm run storage:smoke -w apps/api -- --user-id <USER_UUID>` e erros de argumento antes de qualquer operação remota.
- [X] T043 [US4] Executar testes locais de `apps/api/test/integration/storage-diagnostic.test.ts` e `apps/api/test/unit/storage-smoke.test.ts`, registrando em `specs/003-storage-r2-notas/validation.md` isolamento por guard real, ausência de R2 real nos testes, independência de configuração do CLI, cleanup e tratamento de todos os estados de falha.
- [X] T044 [US4] Executar o smoke real conforme `specs/003-storage-r2-notas/quickstart.md` com credenciais/bucket e UUID de teste disponíveis, comprovando upload/list/read/parse/hash/sign/download/delete/HEAD null e código 0; registrar versões/caminho/resultados/limpeza em `specs/003-storage-r2-notas/validation.md` sem credenciais ou URL completa. Se faltar pré-requisito externo ou houver falha, registrar causa e manter esta tarefa pendente.
- [X] T045 [US4] Validar a rota real com sessões administrativas de usuários de teste, prefixo e lista vazia, rejeições de credencial/traversal e ausência de dados alheios conforme `specs/003-storage-r2-notas/contracts/storage.openapi.json`; registrar evidências HTTP sanitizadas em `specs/003-storage-r2-notas/validation.md`, distinguindo-as dos testes fake de T043 e sem anunciar aceite real se sessões/infra estiverem indisponíveis.

**Checkpoint**: Diagnóstico e CLI locais aprovados; smoke/HTTP reais têm evidências próprias ou permanecem explicitamente pendentes. Ausência de infraestrutura externa não impede concluir código/testes/guias independentes.

## Phase 7: User Story 5 - Sincronizar meu cofre sem adicionar o usuário às pastas locais (Priority: P2)

**Goal**: Guia reproduzível e comprovação do sync inicial no prefixo correto, sem UUID na árvore local.

**Independent Test**: Operador segue somente o guia com cofre controlado e encontra notas/diário/anexo no próprio prefixo pelo diagnóstico; arquivos internos não entram na listagem elegível.

### Implementation and Validation for User Story 5

- [X] T046 [P] [US5] Criar `docs/obsidian-remotely-save.md` com instalação do plugin, S3 or S3-compatible, endpoint da conta, região auto, Access Key ID/Secret, bucket igual a R2_BUCKET_NAME, URL Style Path-Style e Remote Base Directory igual ao UUID; manter criptografia do plugin desativada, explicar ocultos opcionais/filtro obrigatório e que diretório base não restringe permissões das credenciais; incluir árvore local/remota, diagnóstico, conectividade conforme R-09 e o comando de comparação real da seção 6.1 de `specs/003-storage-r2-notas/quickstart.md` ou referência direta a ele.
- [X] T047 [US5] Preparar cofre de teste externo ao Git com `profissional/projetos/nexus/arquitetura.md`, `profissional/diario/2026/2026-12-02.md`, `pessoal/estudos/nota.md` e `_anexos/diagrama.png`, usando respectivamente H1, `date: 2026-12-02` YAML sem aspas, tags não vazias/campo extra e bytes binários controlados, sem overrides de environment/project/type; seguir o manifesto da seção 6.1 de `specs/003-storage-r2-notas/quickstart.md`, registrar localização/expectativas em `specs/003-storage-r2-notas/validation.md` e exemplos em `docs/obsidian-remotely-save.md`, sem commitar binários.
- [X] T048 [US5] Executar conectividade e sync inicial pelo guia `docs/obsidian-remotely-save.md`, conferir via diagnóstico as quatro chaves/tamanhos sob um único UUID sem duplicação nem pasta UUID local e executar exatamente o comando da seção 6.1 de `specs/003-storage-r2-notas/quickstart.md` com UUID/cofre/R2 de teste; exigir quatro matched true, igualdade de bytes/tamanho/hash, metadados esperados e saída 0, sem nova rota ou escrita pela comparação. Registrar comando/saída/código/versão do plugin em `specs/003-storage-r2-notas/validation.md`; se faltar pré-requisito ou houver divergência, manter pendente com causa concreta.
- [X] T049 [US5] Conferir que ocultos/temporários/conflitos efetivamente enviados pelo plugin não aparecem na listagem elegível, mantendo anexos legítimos e sem excluir arquivos internos do bucket; registrar a opção de sync usada, os casos observados e a cobertura fake complementar em `specs/003-storage-r2-notas/validation.md`, ajustando apenas o guia `docs/obsidian-remotely-save.md` se necessário, sem atribuir ao teste fake o aceite do sync real.

**Checkpoint**: Guia utilizável isoladamente; sync real somente aprovado com evidências do cofre e do prefixo. Não antecipar automação por eventos.

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Revisar integração final, cumprir gates da raiz e consolidar evidências. Após código integrado, T050–T054 podem avançar mesmo que apenas os aceites externos estejam aguardando ambiente; T055 não declara conclusão com esses aceites pendentes.

- [X] T050 Auditar implementação contra `.specify/memory/constitution.md` 1.2.0, `specs/003-storage-r2-notas/spec.md`, `plan.md`, `data-model.md` e `contracts/`, conferindo exports, nulabilidade/limites, política JSON/Date, prefixo antes de SDK, erro estruturado e ausência de segredos/Node no barrel; revisar `apps/api/src/storage/`, `packages/shared/src/index.ts` e o diff para assegurar que nenhuma migration/ingestão/MCP/webhook/web foi adicionada, registrando correções funcionais e validação necessária em `specs/003-storage-r2-notas/validation.md`.
- [X] T051 Executar `npm install` na raiz, builds de `packages/shared`/`apps/api` e suites unit/integration completas após a integração, incluindo suites anteriores e `.spec.ts` efetivamente executados; conferir `apps/api/package.json`, `apps/api/tsconfig.build.json` e `package-lock.json` e registrar códigos de saída/contagens/versões em `specs/003-storage-r2-notas/validation.md`, sem exigir R2 real nos testes automáticos.
- [X] T052 Aplicar `npm run lint:fix && npm run format` da raiz sobre código do escopo em `apps/api/`, `packages/shared/` e `scripts/`, usando somente `eslint.config.mjs`, `.prettierrc` e `.prettierignore`; revisar o diff para preservar lógica e registrar qualquer correção funcional separadamente em `specs/003-storage-r2-notas/validation.md`.
- [X] T053 Executar `npm run lint && npm run format:check` na raiz e registrar saída 0 de ambos, lint sem erros/warnings e nenhuma exclusão indevida em `specs/003-storage-r2-notas/validation.md`; se T052 ou outra correção mudar comportamento, repetir somente os builds/testes afetados e os checks finais após a alteração.
- [X] T054 Conferir todos os cenários de `specs/003-storage-r2-notas/quickstart.md` contra evidências de T013/T022/T029/T034/T043–T045/T048–T053, executar somente cenários ainda não comprovados e corrigir comandos/documentação divergentes em `specs/003-storage-r2-notas/quickstart.md` ou `docs/obsidian-remotely-save.md`, sem repetir suites aprovadas sem mudança ou pendência que justifique.
- [X] T055 Consolidar rastreabilidade FR-001–FR-027 e SC-001–SC-009 em `specs/003-storage-r2-notas/validation.md`, distinguindo código local aprovado de smoke/HTTP/sync reais; marcar entrega concluída somente com todos os gates e aceites exigidos demonstrados, preservando causas explícitas para pendências externas e sem alterar a semântica dos marcadores de `specs/003-storage-r2-notas/checklists/requirements.md`.

## Dependencies & Execution Order

### Complemento solicitado pelo operador em 2026-12-05

- [X] T056 [US2] Implementar FR-027: schema compartilhado opcional R2_VAULT_ROOT; raiz exata para inferência e caminhos gerados; factory do parser na API e CLI configurados; testes de compatibilidade sem raiz, dois caminhos reais com espaços/maiúsculas, diário/anexo, fronteira exata, traversal e smoke com raiz; documentação alinhada e configuração local preservando credenciais. Verificar leitura/hash/metadados das notas reais após build. Constituição 1.3.0 formaliza a seleção parcial do cofre solicitada pelo responsável.

### Phase Dependencies

1. Setup: T001; depois T002/T003/T004 podem ser paralelos.
2. Fundação: T005 antes de T006; T007 e T008 são sequenciais no mesmo schema; T009 depois de T006–T008; T010/T011 depois de T009; T012 depois de T003/T006/T009; T013 fecha o gate da fase.
3. US1: inicia após T013; T014/T015 independentes, depois T016→T017→T018→T019; T020 após T019; T021 após T014 e T020; T022 fecha o MVP.
4. US2: inicia após T013, sem depender da conclusão de US1; T023/T024/T025 independentes; T026/T027 após T025 e podem ser desenvolvidos em arquivos distintos; T028 após ambos; T029 valida o parser local. Se T021 não terminou, usar runner direcionado.
5. US3: inicia após T029; T030→T031→T032→T033→T034. Escreve nos mesmos arquivos de US2, portanto não executá-la simultaneamente com modificações da US2.
6. US4: testes T035/T036 iniciam após US1/US2/US3; T037→T038 integra HTTP; T039→T040→T041 integra CLI; T042 depende de T041 e não concorre com T021 no package.json; T043 depende de integração HTTP e CLI. T044 e T045 dependem de pré-requisitos reais próprios, não entre si.
7. US5: redação T046 pode começar após T013 com contratos estabilizados, em paralelo ao código; T047 após T046; T048 exige T043, API/CLI disponíveis e ambiente externo; T049 depende do sync real observado em T048. Guia não depende de credenciais para ser escrito.
8. Acabamento: T050 após integração local; T051–T054 seguem sequencialmente e reutilizam evidências; T055 exige todos os aceites, inclusive T044/T045/T048/T049, para declarar conclusão integral.

### User Story Dependency Graph

```mermaid
flowchart TD
    A[Setup T001 a T004] --> B[Fundação T005 a T013]
    B --> U1[US1 Storage R2]
    B --> U2[US2 Parser local]
    U2 --> U3[US3 Serialização e diário]
    U1 --> U4[US4 HTTP e smoke]
    U2 --> U4
    U3 --> U4
    B --> D[US5 Guia T046]
    D --> V[US5 Sync real T047 a T049]
    U4 --> V
    U4 --> L[Revisão e gates locais T050 a T054]
    V --> F[Aceite integral T055]
    L --> F
```

O grafo mostra dependências funcionais. Aceite externo pendente não impede revisão/gates locais; não converter pendência de ambiente em checkbox concluído.

### Shared Files and Integration Boundaries

- `packages/shared/src/schemas/note.schema.ts`: T007→T008; não editar os contratos simultaneamente.
- `apps/api/src/storage/storage-key.ts`: T010 antes das histórias; T026 acrescenta inferência. US1 consome sua API estabilizada e não deve manter outra cópia das regras.
- `apps/api/src/storage/r2-storage.service.ts`: T016–T019 sequenciais, mesmo arquivo.
- `apps/api/src/storage/note-yaml.ts` e `note-parser.service.ts`: US2 antes de US3; T038 só exporta serviços, sem reescrever o parser.
- `apps/api/src/storage/storage.module.ts`/`app.module.ts`: T020 antes de T038.
- `apps/api/package.json`: T001→T021→T042; nenhum desses edits concorre.
- `apps/api/test/support/storage-fixtures.ts`: T003 antes de T035; atualizar fixtures sem mudar contratos já consumidos.
- `specs/003-storage-r2-notas/validation.md`: serializar gravações de evidência ou consolidar por bloco; não marcar tarefas de implementação apenas porque o requisito está revisado na checklist.

### Parallel Opportunities

| Janela | Tarefas/arquivos distintos | Condição |
| --- | --- | --- |
| Setup | T002, T003, T004 | T001 concluída. |
| Fundação | T010 e T011 | T009 concluída; sem editar exports em paralelo. |
| US1 | T014 testes e T015 provider | T013 concluída; contratos já fixados. |
| US2 | T023 parser tests, T024 contratos/YAML tests, T025 erro | T013 concluída; sem editar o mesmo arquivo. |
| US2 implementação | T026 caminhos e T027 YAML | T025 concluída, helpers/contratos comuns estabilizados. |
| Entre histórias | US1 e US2; guia T046 | Gate fundacional fechado; serializar ajustes dos arquivos compartilhados. |
| US4 | T035 HTTP tests e T036 CLI tests; T037/T038 versus T039–T041 | US1–US3 concluídas; ramos usam arquivos distintos. |

### Within Each User Story

Testes antes do comportamento correspondente; modelos compartilhados já disponíveis na fundação; helpers/serviços antes de integração; validar o incremento antes do aceite. Tarefas que alteram o mesmo arquivo permanecem sequenciais. Testes usam fakes para rede e dados controlados para identidade; a comprovação real é feita somente nas tarefas operacionais próprias.

## Parallel Example: User Story 1

Após T013, escrever a suite T014 em `r2-storage.service.spec.ts` e criar o provider T015 em `storage-client.provider.ts` simultaneamente. Depois implementar T016–T019 em sequência; testes de contrato devem falhar antes do comportamento correspondente existir.

## Parallel Example: User Story 2

Após T013, T023 escreve a suite do serviço, T024 escreve os contratos de schema/engine em outros arquivos e T025 define o erro estruturado. Após T025, inferência T026 e engine T027 são independentes; unir ambos em T028. Não editar simultaneamente o parser de US2 e os incrementos de US3.

## Parallel Example: User Story 3

Dentro desta história, T030–T033 compartilham arquivos e são sequenciais. Enquanto ela avança após T029, US1 pode concluir T018–T022 e o guia T046 pode ser escrito. T034 registra sua evidência depois de serializar qualquer outra escrita no ledger.

## Parallel Example: User Story 4

Após US1–US3, escrever T035 e T036 em paralelo. Concluídos os testes, o ramo HTTP T037→T038 e o ramo CLI T039→T040→T041 podem avançar juntos. Integrar scripts por T042 e então executar T043; nenhuma alteração concorrente em package.json.

## Parallel Example: User Story 5

T046 pode avançar em paralelo com implementações de storage/parser/CLI. Após o guia, preparar cofre T047 e executar apenas as etapas externas para as quais ambiente e diagnóstico estiverem disponíveis. T048/T049 são sequenciais; revisão local T050–T054 pode continuar enquanto o sync aguarda ambiente.

## Implementation Strategy

### MVP First (User Story 1)

Completar T001–T022 para entregar serviço R2 isolado, com CRUD, paginação, assinatura e provas locais de segurança/bytes/erros. Demonstrar esse consumidor interno sem antecipar parser, endpoint ou CLI. MVP aqui é um incremento técnico verificável; não representa aceite completo da Spec 03, que exige todas as histórias e verificações reais.

### Incremental Delivery

1. Fechar setup/fundação; conferir que fixtures das Specs 01–02 não exigem R2 real.
2. Entregar US1 e US2 independentemente sobre os contratos comuns.
3. Acrescentar US3 ao parser, preservando suites da US2.
4. Integrar HTTP e CLI da US4, validar localmente e executar smoke/diagnóstico reais quando ambiente disponível.
5. Publicar o guia no repositório e comprovar sync da US5 com cofre controlado, sem antecipar webhooks/debounce.
6. Aplicar gates de acabamento, consolidar evidências e concluir somente quando todo o aceite da spec estiver demonstrado.

### Execution Summary

| Grupo | Tarefas | Quantidade |
| --- | --- | --- |
| Setup | T001–T004 | 4 |
| Fundação | T005–T013 | 9 |
| US1 (P1) | T014–T022 | 9 |
| US2 (P1) | T023–T029 | 7 |
| US3 (P1) | T030–T034 | 5 |
| US4 (P2) | T035–T045 | 11 |
| US5 (P2) | T046–T049 | 4 |
| Acabamento | T050–T055 | 6 |
| Total | T001–T055 | 55 |

### Requirement Coverage

| Requisitos | Tarefas principais |
| --- | --- |
| FR-001–FR-003 | T008, T010, T014–T020, T035–T038, T050 |
| FR-004–FR-005 | T011, T014, T016–T017, T019, T022 |
| FR-006–FR-008 | T008, T010, T014–T015, T018–T019, T022 |
| FR-009–FR-011 | T008, T023–T029 |
| FR-012–FR-015 | T005, T007–T009, T023–T029 |
| FR-016–FR-018 | T011, T017, T023, T028, T030–T034 |
| FR-019–FR-020 | T035, T037–T038, T043, T045 |
| FR-021–FR-022 | T036, T039–T044 |
| FR-023 | T003, T005–T009, T012–T013, T039 |
| FR-024 | T046–T049 |
| FR-025 | T001–T002, T004, T013, T021–T022, T029, T034, T043–T045, T048–T055 |
| FR-026 | T004, T020, T038–T039, T050, T055 |

| Resultado | Evidência necessária |
| --- | --- |
| SC-001 | T014/T022 para wrapper, T035/T043 para guard real e T045 para diagnóstico operacional. |
| SC-002 | T023/T029 para inferência/precedência e T030/T034 para diário. |
| SC-003 | T024/T029 para extras e T030/T034 para ciclo completo. |
| SC-004 | T011/T014/T022/T030/T034 e comparação real em T044. |
| SC-005 | T014/T018/T022 para paginação/filtragem; T049 para itens sincronizados observados. |
| SC-006 | T036/T043 para falhas/colisão/cleanup; T044 para execução real e ausência final. |
| SC-007 | T046–T049 com registro de guia/cofre/plugin/chaves em validation.md. |
| SC-008 | T005/T013, T014/T022, T024/T029 e T035/T036/T043. |
| SC-009 | Checkpoints independentes T022/T029/T034/T043 e revisão de escopo T050. |

## Notes

- Checkboxes [X] representam trabalho executado e documentado em validation.md; checkboxes vazios permanecem pendentes. A qualidade revisada da checklist de requisitos não substitui evidência de execução.
- Não alterar marcadores de `checklists/requirements.md` para confundir revisão de requisitos com entrega implementada.
- Evidências reais nunca são substituídas por mocks. Manter pendentes os checkboxes operacionais que dependam de ambiente indisponível e continuar o trabalho independente.
- Sem mudanças de banco, reindexação, novas ferramentas MCP, eventos ou interface web. A edição humana continua no Obsidian.
- Geração e análise dos artefatos concluídas. Implementação local validada; T044/T045/T048/T049 dependem de ambiente real e T054/T055 aguardam sua conclusão para o aceite integral.
