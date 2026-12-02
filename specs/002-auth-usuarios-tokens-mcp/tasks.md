---
description: "Tarefas executáveis da Spec 02 — Auth, Usuários & Tokens MCP"
---

# Tasks: Spec 02 — Auth, Usuários & Tokens MCP

**Input**: Design documents from `specs/002-auth-usuarios-tokens-mcp/`.

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [HTTP](contracts/auth.openapi.json), [CLI](contracts/seed-token.cli.md), [quickstart.md](quickstart.md) e `.specify/memory/constitution.md`.

**Tests**: Incluídos para os cenários de verificação, smoke test e aceites explícitos da spec, detalhados pelo plano. Escrever testes de cada história antes de implementar e observar a falha esperada; falha de configuração de fixture não substitui prova de comportamento. Usar node:test, Nest testing, fetch e bancos isolados existentes.

**Organization**: Quatro histórias P1 na ordem da spec; fases 1–2 comuns, uma fase por história e integração final. Caixas [X] indicam execução com evidências; caixas [ ] indicam trabalho pendente.

## Format: `[ID] [P?] [Story] Description`

- IDs únicos e sequenciais; `[US1]`–`[US4]` somente em fases de história.
- `[P]` indica arquivos diferentes, sem dependência entre tarefas da mesma onda; respeitar predecessores antes de começar.
- Todas as histórias exigem T014. Dependências explícitas nos itens permitem execução pelo DAG, sem exigir histórias alheias.
- Serializar mudanças em arquivos compartilhados, especialmente módulos Nest e `validation.md`.
- As citações dos limites de campos reproduzem o modelo; tabelas e índices físicos já existem.

## Path Conventions

Caminhos relativos à raiz: `apps/api/src/` para aplicação/CLI, `apps/api/test/` para testes, `packages/shared/src/` para contratos portáteis e `scripts/` para validação existente. `specs/002-auth-usuarios-tokens-mcp/validation.md` será criado durante a implementação para evidências sem segredos.

## Phase 1: Setup — dependências e fixtures comuns

**Purpose**: Preparar dependências e exemplos sobre o monorepo existente, preservando Node 24, npm Workspaces e a fundação.

- [X] T001 Instalar no workspace API @nestjs/passport, passport, passport-google-oauth20, @nestjs/jwt, passport-jwt e cookie-parser, com tipos @types/passport-google-oauth20, @types/passport-jwt, @types/cookie-parser e @types/express; escolher versões compatíveis com NestJS 11/Node 24 e registrar `apps/api/package.json` e `package-lock.json`, sem conflitos de peers. Não adicionar express-session, dotenv, Jest ou supertest.
- [X] T002 [P] Atualizar `.env.example` com GOOGLE_CLIENT_ID/SECRET, GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback, ALLOWED_EMAILS, JWT_SECRET mínimo 32 caracteres, JWT_EXPIRES_IN=7d e WEB_APP_URL opcional; documentar HTTPS em produção e configuração mínima do CLI, sem editar `.env` pessoal.
- [X] T003 [P] Criar `apps/api/test/support/auth-fixtures.ts` com ambiente sintético completo, perfis Google verificados/não verificados, dois proprietários e credenciais apenas em memória; reutilizar `apps/api/test/support/test-database.ts` para bancos nexus_test_* e impedir logs/artefatos com segredos.

**Checkpoint**: Dependências resolvidas e fixtures prontas para contratos e configuração.

## Phase 2: Foundational — contratos e emissão compartilhada

**Purpose**: Completar estes pré-requisitos antes das histórias; reutilizar banco/pool/schema existentes, sem DDL novo.

### Testes e implementação da base

- [X] T004 [P] Estender `apps/api/test/unit/environment.test.ts` com allowlist normalizada, vazia ou com item inválido; obrigatoriedade de OAuth/JWT, mínimo 32 do segredo, URLs/HTTPS em produção, WEB_APP_URL ausente, TTL com unidades s/m/h/d/w e overflow; provar erros sem valores, SeedEnvSchema sem OAuth/JWT e DatabaseEnvSchema somente banco. Dep.: T001, T003.
- [X] T005 [P] Criar `apps/api/test/unit/mcp-token-contract.test.ts` para nome trim com limites 2/80 aceitos e 1/81 recusados, arrays vazios, ambiente branco, enum/default read/write, datetime UTC/null/omissão e remoção de userId desconhecido sem influência no dono. Dep.: T001, T003.
- [X] T006 Estender `packages/shared/src/env.schema.ts` e fachada `apps/api/src/config/env.schema.ts`: ALLOWED_EMAILS CSV→string[] trim/minúsculas, todos os itens válidos e mínimo um; validar mínimos/URLs/HTTPS de produção; manter JWT_EXPIRES_IN string default 7d e converter inteiro positivo com unidade s/m/h/d/w em segundos seguros (7d=604800), recusando sem unidade/zero/fração/overflow. Derivar SeedEnvSchema de banco+allowlist e DatabaseEnvSchema só de banco, sem refinamentos exclusivos da API nesses picks. Dep.: T004.
- [X] T007 Criar `packages/shared/src/schemas/mcp-token.schema.ts` e exports em `packages/shared/src/index.ts` com todos os nomes/campos da spec. Preservar nome “Texto, trim, 2–80 caracteres.”; ambientes “Array não vazio; itens trim/minúsculas, sem duplicatas, preservando ordem inicial. Sem catálogo, curingas ou hierarquia implícita.”; permissões “Array não vazio com somente read e/ou write; ausência na criação aplica ambas. Cada capacidade é independente.”; expiração “Instante opcional; entrada UTC datetime ou null. Ausente vira null. Pode ser passado, mas então não autentica.”. Shared não importa Node/crypto. Dep.: T005.
- [X] T008 Adaptar `apps/api/test/unit/environment.test.ts`, `apps/api/test/unit/health-contract.test.ts`, `apps/api/test/integration/health.test.ts`, `apps/api/test/integration/shutdown.test.ts`, `apps/api/test/support/application-process.ts` e `scripts/validate-foundation.mjs` aos novos campos usando fixtures; localizar outros imports de AppModule/parseEnvironment e ajustar seus ambientes sem Google real nem relaxamento de produção. Dep.: T006, T003.
- [X] T009 [P] Criar `apps/api/test/unit/mcp-token-crypto.test.ts` para formato nxs_live_+64 hex minúsculos, comprimento 73, prefixo 15, SHA-256 de 64 caracteres do mesmo segredo e emissões distintas; manter valores em memória e provar que o objeto persistível não contém plainTextToken. Dep.: T001, T003.
- [X] T010 Implementar helper puro `apps/api/src/auth/mcp-token.crypto.ts` com randomBytes(32), SHA-256 e prefixo, reproduzindo “Primeiros 15 caracteres do segredo completo; informação visual, não credencial.” e “SHA-256 hexadecimal, 64 caracteres, único; nunca em resumo ou log.”; validar o formato completo quando aplicável e nunca logar segredos. Dep.: T009.
- [X] T011 [P] Criar `apps/api/test/integration/mcp-token-issuance.test.ts` para persistência sem segredo, hash/prefixo corretos, normalização/defaults, permissões independentes, datas passada/nula e rollback da emissão dentro de transação; usar DB temporário sem iniciar AppModule. Dep.: T001, T003.
- [X] T012 Implementar `apps/api/src/mcp-tokens/mcp-token-issuance.ts` sem decorators, recebendo DB/transação e userId separado; aplicar schema/normalização únicos, helper crypto e projeção explícita ISO. Preservar id “UUID gerado; chave primária.”, vínculo “UUID obrigatório; FK users.id, ON DELETE CASCADE existente. Sempre derivado de identidade autenticada ou seed autorizado.”, atividade “Boolean padrão true; revogação altera para false sem remoção.”, último uso “Instante opcional, inicialmente null; atualização assíncrona somente após autenticação válida.” e criação “Instante gerado no banco; ordenação decrescente da listagem.”. Retornar resumo+segredo sem hash e permitir transação externa do CLI. Dep.: T007, T010, T011.
- [X] T013 Criar requests tipados em `apps/api/src/auth/auth-request.types.ts` para user/mcpAuth/modo OAuth e esqueletos vazios de `apps/api/src/auth/auth.module.ts` e `apps/api/src/mcp-tokens/mcp-tokens.module.ts`; McpTokensModule importa AuthModule, ambos entram em `apps/api/src/app.module.ts`, sem dependência inversa/guard global/provider inexistente. Reutilizar DRIZZLE_DB/DrizzleDb. Dep.: T001, T006, T007.
- [X] T014 Executar builds shared/API, testes de contratos/env/crypto/emissão e regressões iniciais da fundação; criar `specs/002-auth-usuarios-tokens-mcp/validation.md` com resultados sanitizados e confirmar `apps/api/src/database/schema.ts`/migrations intactos e health funcional com fixtures completas. Corrigir falhas antes das histórias. Dep.: T002, T008, T012, T013.

**Checkpoint**: Base comum pronta; US1, US2 e US4 podem avançar independentemente. Projeções/contratos são reutilizados, não recriados nas histórias.

## Phase 3: User Story 1 — Entrar com uma identidade autorizada (Priority: P1)

**Goal**: Login Google com allowlist, vínculo inicial de seed, JWT administrativo e perfil próprio.

**Independent Test**: Perfis controlados+banco isolado provam login/admissão/recusa, UUID e tokens preservados, JWT válido e perfil atual; guard/estado OAuth são verificados separadamente. Sem frontend ou tools. Login Google externo é demonstrado na fase final.

### Testes primeiro

- [X] T015 [P] [US1] Criar `apps/api/test/unit/auth-contract.test.ts` para GET /auth/google 302/400, callback JSON/web 200/302, callback inválido 401, allowlist/inativo 403, conflito 409, indisponibilidade 503 e /auth/me 200/401; conferir corpos/headers de `specs/002-auth-usuarios-tokens-mcp/contracts/auth.openapi.json` em HTTP local com fronteiras controladas, sem endpoint de bypass. Dep.: T014.
- [X] T016 [P] [US1] Criar `apps/api/test/unit/oauth-state.test.ts` para cookie ausente/adulterado/expirado, nonce diferente, query duplicada, callback vazio/cancelado, redirect inválido, modo preservado, fallback JSON, URL base com prefixo e limpeza do cookie em sucesso/erro; query livre do callback não muda destino. Dep.: T014.
- [X] T017 [P] [US1] Criar `apps/api/test/integration/auth.test.ts` com allowlist antes de mutação, criação/retorno/inativo, perfil incompleto/não verificado, vínculo seed preservando UUID/tokens, conflito entre contas reais/subject/e-mail, criação concorrente e ausência de persistência de tokens Google. Dep.: T014.
- [X] T018 [P] [US1] Criar `apps/api/test/unit/jwt-auth.test.ts` para HS256, assinatura/algoritmo inválidos, expiração, sub UUID/e-mail inválidos, usuário removido/inativo, perfil atual e recusa de nxs_live_; conferir payload sub/email e prazo, sem usar e-mail do JWT como autorização. Dep.: T014.

### Implementação

- [X] T019 [US1] Implementar `apps/api/src/auth/oauth-state.ts` com nonce de 32 bytes, cookie assinado {nonce,mode,expiresAt} de 10 minutos, chave HMAC-SHA256 derivada de JWT_SECRET/domínio nexus:oauth-state:v1, nome nexus_oauth, HttpOnly/SameSite=Lax/host-only/Path=/auth/google/callback/Secure em HTTPS; validar assinatura/esquema/prazo e nonce de tamanho fixo em tempo constante. Limpeza no navegador não promete consumo global de nonce. Dep.: T016.
- [X] T020 [US1] Criar `apps/api/src/configure-http.ts` com cookie-parser/chave derivada e chamar antes das rotas em `apps/api/src/main.ts`, `apps/api/test/support/application-process.ts` e bootstraps de teste OAuth; confiar somente em signedCookies, aplicar no-store a respostas sensíveis/no-referrer ao OAuth e não logar Authorization/cookies/code/state/Location/token. Dep.: T019.
- [X] T021 [US1] Implementar `apps/api/src/auth/guards/google-oauth.guard.ts` com session:false/scopes email/profile; início aceita somente redirect=web ou ausente e passa nonce como state string; callback valida/limpa cookie antes de Passport e recusa error/code/state inválidos ou duplicados com 401 sem reiniciar login, expondo modo validado tipado. Não usar state:true com store dependente de sessão ausente. Dep.: T019, T020.
- [X] T022 [US1] Implementar validateGoogleLogin em `apps/api/src/auth/auth.service.ts`: allowlist antes de transação→403 Email not allowed, inativo→403 User is inactive; buscar subject OU e-mail com lock ordenado por id, recusar contas distintas/outra identidade real→409 Identity conflict; vincular somente seed exato. Preservar id “UUID gerado, chave primária estável; proprietário de tokens e documentos.”, googleId “Texto único obrigatório. Antes do login real pode conter exatamente `seed:<email normalizado>`; após vínculo real contém subject Google e não muda.” e email “Texto único obrigatório; trim/minúsculas na entrada de login/seed. Não introduzir alteração de e-mail de conta real nesta etapa.”. Aplicar ON CONFLICT DO NOTHING/releitura e no máximo uma repetição completa conforme R05, sem transferir vínculos. Dep.: T017.
- [X] T023 [US1] Completar perfil/emissão JWT em `apps/api/src/auth/auth.service.ts`: nome “Texto ou null; atualizado pelo perfil Google, não pelo nome do token do seed.”, avatar “Texto ou null; atualizado pelo perfil Google.”, atividade “Boolean padrão true; false impede login e qualquer autenticação ou emissão nova.”, último login “Instante ou null; seed não simula login Google; login real registra instante atual.”, criação “Instante de criação preservado em atualizações.” e atualização “Instante de criação por padrão; login real atualiza explicitamente. Não presumir trigger.”. Após commit assinar sub/email locais/HS256/TTL em segundos e projetar somente AuthenticatedUser, sem tokens Google. Dep.: T022, T018.
- [X] T024 [US1] Implementar `apps/api/src/auth/strategies/google.strategy.ts` extraindo profile.id, primeiro e-mail válido/verified===true, displayName e primeiro avatar ou null; validar perfil antes de AuthService e não persistir access/refresh tokens Google. Dep.: T023.
- [X] T025 [US1] Implementar `apps/api/src/auth/strategies/jwt.strategy.ts`, `apps/api/src/auth/guards/jwt-auth.guard.ts` e `apps/api/src/auth/decorators/current-user.decorator.ts`: Bearer exclusivo do header, HS256, prazo e payload válidos, consulta users.id=sub AND isActive=true em cada autenticação; request.user recebe perfil atual. Recusas 401 e falha de consulta 503 segura, sem fallback. Dep.: T023.
- [X] T026 [US1] Implementar `apps/api/src/auth/auth.controller.ts` com /auth/google e callback sob GoogleOAuthGuard e /auth/me sob JwtAuthGuard; retornar {accessToken,user} ou modo web validado para URL base WEB_APP_URL+/auth/callback, normalizando barra/preservando prefixo/removendo query/hash prévios e escapando token por URLSearchParams. Nunca aceitar destino livre. Dep.: T021, T024, T025.
- [X] T027 [US1] Completar `apps/api/src/auth/auth.module.ts` com PassportModule session:false, JwtModule assíncrono/segredo/TTL validados, strategies/providers/controller e export de JwtAuthGuard; preservar providers MCP que já existam e não introduzir ciclo com McpTokensModule. Dep.: T026.
- [X] T028 [US1] Executar os testes US1 e fluxo HTTP controlado, incluindo no-store/no-referrer e perfil atual; registrar metadados/códigos em `specs/002-auth-usuarios-tokens-mcp/validation.md`, distinguindo simulação do provedor e demonstração externa ainda pendente. Dep.: T015, T027.

**Checkpoint**: Login/perfil administrativos verificáveis sem CLI/gestão/MCP; seed pode ser fixture do banco, sem executar US2.

## Phase 4: User Story 2 — Criar o primeiro acesso pelo terminal (Priority: P1)

**Goal**: Emitir usuário/token autorizado pelo terminal sem iniciar HTTP ou login Google.

**Independent Test**: Subprocesso CLI com somente DATABASE_URL+ALLOWED_EMAILS e banco temporário prova saída/hash/vínculo, repetição/defaults, rollback/códigos e término com conexões fechadas. Whoami usando esse token será cruzamento da fase final.

### Testes primeiro

- [X] T029 [P] [US2] Criar `apps/api/test/integration/seed-token-contract.test.ts` com subprocessos para flags obrigatórias/sem valor/desconhecidas/repetidas, posicionais, e-mail/allowlist inválidos, CSV com item vazio e permissão inválida; esperar código 1/stderr seguro/nenhuma mutação ou segredo segundo `specs/002-auth-usuarios-tokens-mcp/contracts/seed-token.cli.md`, sem AppModule/OAuth. Dep.: T014.
- [X] T030 [P] [US2] Criar `apps/api/test/integration/seed-token.test.ts` para primeira emissão/defaults/read-write independentes, normalização, repetição/reuso preservando perfil, concorrência sem usuário duplicado, inativo, falha de emissão com rollback usuário+token, stdout pós-commit e pool/processo encerrados; segredos só em memória. Dep.: T014.

### Implementação

- [X] T031 [US2] Criar `apps/api/src/scripts/seed-token.ts` com loadRootEnv, SeedEnvSchema e node:util.parseArgs estrito/tokens:true; exigir --email/--name/--envs e default --permissions=read,write, rejeitar flags repetidas/posicionais e validar allowlist/input antes de conexão. Nome identifica token; nenhum secret Google/JWT é exigido. Dep.: T029.
- [X] T032 [US2] Implementar transação em `apps/api/src/scripts/seed-token.ts` usando createDatabasePool/schema Drizzle/núcleo comum: selecionar/bloquear usuário por e-mail, recusar inativo, criar seed:<email> ativo se ausente sem simular login, tratar disputa com releitura e preservar identidade real/perfil/UUID existentes; usuário+token novos são atômicos. Dep.: T030, T031.
- [X] T033 [US2] Completar `apps/api/src/scripts/seed-token.ts` com stdout pós-commit userId/tokenId/tokenPrefix/allowedEnvironments/Bearer Token uma vez e aviso “Guarde este segredo agora. Ele não será exibido novamente.”; erros em stderr seguros/código 1 sem segredo, pool.end em finally e process.exitCode=0 só no sucesso, sem process.exit antecipado. Dep.: T032.
- [X] T034 [US2] Adicionar em `apps/api/package.json` seed:token exatamente “tsx src/scripts/seed-token.ts” e preseed:token construindo @nexus/shared; conferir comando da raiz e independência de Nest/emitDecoratorMetadata do tsx. Dep.: T033.
- [X] T035 [US2] Executar testes CLI/emissão/repetição com variáveis mínimas em DB isolado, verificar persistência sem imprimir hash/segredo, rollback e término sem handles; registrar metadados/códigos em `specs/002-auth-usuarios-tokens-mcp/validation.md`. Dep.: T034.

**Checkpoint**: Bootstrap utilizável e verificável sem US1/US3/US4, Google interativo ou painel.

## Phase 5: User Story 3 — Administrar as credenciais das minhas máquinas (Priority: P1)

**Goal**: Criar/listar/revogar tokens do dono JWT atual, sem exposição posterior de segredos ou acesso cruzado.

**Independent Test**: Dois usuários com JWTs internos de teste e DB isolado provam POST 201, lista ordenada própria sem hash, revogação idempotente, auditoria preservada, 404 alheio/inexistente e 401 com MCP. Não exige login externo nem US2/US4.

### Testes primeiro

- [X] T036 [P] [US3] Criar `apps/api/test/unit/mcp-tokens-contract.test.ts` para POST 201/400, GET 200, DELETE 200/400/404/no-store e 401 em todas as operações sem JWT/com JWT inválido/MCP; conferir nomes/campos exatos em `specs/002-auth-usuarios-tokens-mcp/contracts/auth.openapi.json`. Dep.: T028.
- [X] T037 [P] [US3] Criar `apps/api/test/integration/mcp-tokens.test.ts` com dois proprietários, tokens ativos/inativos/expirados, normalização/defaults, userId extra ignorado, hash correto sem texto puro, lista createdAt DESC sem alheios/segredos, UUID inválido 400, 404 alheio/inexistente igual, revogação repetida 200 e mcp_audit_logs preservados. Dep.: T028.
- [X] T038 [P] [US3] Criar `apps/api/test/unit/mcp-token-projection.test.ts` que inspecione SQL/projeção da listagem e predicado id AND userId da revogação; provar que token_hash não é selecionado e DTO não usa spread do registro, complementando a integração de dados. Dep.: T028.

### Implementação

- [X] T039 [US3] Implementar criação em `apps/api/src/mcp-tokens/mcp-tokens.service.ts` recebendo userId autenticado separado do body e chamando o núcleo de emissão comum; schema/normalização/criptografia iguais aos do seed, DTO explícito e 400 seguro para input inválido, sem erro bruto de persistência. Dep.: T036, T037, T038.
- [X] T040 [US3] Completar `apps/api/src/mcp-tokens/mcp-tokens.service.ts` com lista por userId/createdAt DESC e projeção literal de nove campos sem hash; revogar por UPDATE id AND userId/returning id, sem atividade anterior no predicado ou delete físico; devolver 404 igual para alheio/inexistente, preservar auditoria e mapear banco indisponível para 503 Service unavailable sem SQL/params. Dep.: T039.
- [X] T041 [US3] Implementar `apps/api/src/mcp-tokens/mcp-tokens.controller.ts` com POST/GET /mcp-tokens e DELETE /mcp-tokens/:id, somente JwtAuthGuard/@CurrentUser, body/UUID válidos e proprietário só do guard; respostas 201/resumo+segredo,200/lista ou {id,revoked:true}, sem edição/reativação. Dep.: T040.
- [X] T042 [US3] Registrar service/controller em `apps/api/src/mcp-tokens/mcp-tokens.module.ts`, importar AuthModule para JWT e conferir módulo em `apps/api/src/app.module.ts`; preservar whoami se já integrado e não inverter dependências. Dep.: T041.
- [X] T043 [US3] Executar os testes administrativos com dois proprietários, projeção sem hash e segredo somente na criação; registrar cenários US3 em `specs/002-auth-usuarios-tokens-mcp/validation.md` sem depender de whoami para provar o incremento. Dep.: T042.

**Checkpoint**: Gestão administrativa completa sobre US1; testes não dependem de painel, seed CLI ou transporte MCP.

## Phase 6: User Story 4 — Verificar a identidade e o escopo de uma máquina (Priority: P1)

**Goal**: Autenticar apenas Bearer MCP, retornar contexto validado e registrar uso sem bloquear resposta por falha de telemetria.

**Independent Test**: Tokens de fixtures/núcleo comum e DB isolado provam contexto exato, negativas, escopo inalterado e último uso. Não exige login Google ou gestão administrativa implementados; cruzamento com CLI/revogação HTTP fica na fase final.

### Testes primeiro

- [X] T044 [P] [US4] Criar `apps/api/test/unit/mcp-whoami-contract.test.ts` para /mcp/whoami 200 com somente userId/tokenId/allowedEnvironments/permissions/no-store,401 com as três mensagens MCP e 503 em indisponibilidade; provar JWT recusado e dados extras do cliente incapazes de ampliar contexto. Dep.: T014.
- [X] T045 [P] [US4] Criar `apps/api/test/unit/mcp-auth.test.ts` com Bearer ausente/malformado/duplicado, formato de 73 caracteres/hex inválido, desconhecido/inativo, usuário inativo/removido, expiração exata/passada/null, arrays persistidos não canônicos/inválidos e JWT; falha exclusiva do update mantém sucesso/aviso seguro, sem rejeição não tratada; recusa não preenche contexto/uso. Dep.: T014.
- [X] T046 [P] [US4] Criar `apps/api/test/integration/mcp-auth.test.ts` com join real, dois proprietários, read sem write implícito, body/query sem ampliar escopo, nova tentativa 401 após revogação/inativação por fixture, last_used_at atualizado com polling de 50 ms/deadline de 3 s e inalterado em autenticação recusada. Dep.: T014.

### Implementação

- [X] T047 [US4] Implementar `apps/api/src/auth/guards/mcp-token.guard.ts`: um Bearer com esquema sem distinção de caixa, formato ^nxs_live_[0-9a-f]{64}$ ou 401 Invalid MCP token; SHA-256 e projeção mínima com INNER JOIN users/hash/token ativo/usuário ativo; ausência→401 Invalid or revoked MCP token, depois expiresAt<=agora→401 MCP token expired. Validar escopo real do banco, recusando vazio/não canônico/desconhecido sem cast/permissão implícita, e preencher request.mcpAuth só de dados autenticados; consulta indisponível→503 seguro. Dep.: T044, T045, T046.
- [X] T048 [US4] Completar `apps/api/src/auth/guards/mcp-token.guard.ts` disparando update lastUsedAt por id AND userId somente após validação, via .execute().catch(...) sem await e com erro síncrono de disparo tratado; somente logger.warn constante, sem erro bruto/SQL/hash/token. Construir QueryPromise lazy não equivale a executar e falha de uso não gera 401/500. Dep.: T047.
- [X] T049 [US4] Implementar `apps/api/src/auth/decorators/mcp-context.decorator.ts` com request.mcpAuth tipado e contrato “userId, tokenId, allowedEnvironments, permissions. Construído de token/usuário validados; campos do cliente não participam.”; não derivar de body/query/request.user. Dep.: T048.
- [X] T050 [US4] Implementar `apps/api/src/mcp-tokens/mcp-whoami.controller.ts` com GET /mcp/whoami, somente McpTokenGuard/@McpContext e retorno explícito dos quatro campos/200/no-store; não aguardar update de uso nem introduzir tools/transporte MCP. Dep.: T049.
- [X] T051 [US4] Registrar/exportar McpTokenGuard em `apps/api/src/auth/auth.module.ts` e whoami em `apps/api/src/mcp-tokens/mcp-tokens.module.ts`, preservando providers/controllers de trabalho anterior; permitir integração nos esqueletos comuns mesmo sem US1/US3 implementadas. Dep.: T050.
- [X] T052 [US4] Executar provas US4/relógio controlado/update assíncrono efetivo e registrar HTTP/metadados/avisos seguros em `specs/002-auth-usuarios-tokens-mcp/validation.md`; distinguir bloqueio da próxima autenticação de cancelamento de requisição já em curso. Dep.: T051.

**Checkpoint**: Autenticação MCP verificável sem Google interativo, frontend, ferramentas MCP ou operações administrativas.

## Phase 7: Polish — integração, regressões e evidências finais

**Purpose**: Provar os cruzamentos, executar regressões e concluir DoD sem antecipar specs futuras.

- [X] T053 [P] Criar/executar `apps/api/test/integration/auth-flow.test.ts`: seed subprocesso→whoami 200; vínculo de mesmo usuário a perfil Google controlado→JWT/me 200 preservando UUID/tokens; criação/lista administrativa→whoami; revogação→nova tentativa 401; usuário inativo→ambos os meios 401; trocar JWT/MCP sempre recusa e escopo continua exato. Dep.: T028, T035, T043, T052.
- [X] T054 [P] Criar/executar `apps/api/test/integration/auth-secrets.test.ts` capturando logs/respostas/subprocesso: segredo só em emissão HTTP/CLI, zero texto puro persistido, zero hash na listagem e zero credenciais/hash/token em logs/erros/cookie de estado/URLs registradas; provocar erro de banco e de último uso sem dump SQL/params. Valores sintéticos só em memória. Dep.: T028, T035, T043, T052.
- [X] T055 Validar instalação limpa preservando lockfile, builds shared/API e suítes node:test unitária/integrada; executar npm run build -w packages/shared, npm run build -w apps/api, npm run test:unit -w @nexus/api e npm run test:integration -w @nexus/api; corrigir falhas/warnings e registrar comandos/versões em `specs/002-auth-usuarios-tokens-mcp/validation.md`. Usar cópia temporária para instalação limpa, sem alterar `.env` pessoal. Dep.: T053, T054.
- [X] T056 Aplicar/reaplicar migrations em banco vazio descartável, confirmar que geração sem alteração de `apps/api/src/database/schema.ts` não propõe DDL e rodar regressões health/shutdown/fixtures da fundação; registrar em `specs/002-auth-usuarios-tokens-mcp/validation.md` seis tabelas/índices/histórico preservados sem migrations fabricadas. Dep.: T055.
- [X] T057 Executar cenários Google externos de `specs/002-auth-usuarios-tokens-mcp/quickstart.md` com aplicativo configurado, conta autorizada e conta controlada fora da allowlist: login, 403 sem mutação, vínculo seed, JSON/redirect fixo e perfil; registrar só códigos/metadados em `specs/002-auth-usuarios-tokens-mcp/validation.md`. Se faltarem contas/credenciais, manter tarefa aberta com limitação explícita, sem substituir demonstração por fixture ou criar bypass. Dep.: T056.
- [X] T058 Atualizar `specs/002-auth-usuarios-tokens-mcp/quickstart.md`, `specs/002-auth-usuarios-tokens-mcp/contracts/auth.openapi.json` e `specs/002-auth-usuarios-tokens-mcp/contracts/seed-token.cli.md` com comandos/nomes entregues e estado real dos checks; preservar contrato, distinguir pendências e nunca anexar corpos de emissão/cookies/URLs com token. Pode avançar com T057 pendente desde que isso esteja explícito. Dep.: T056.
- [X] T059 Revisar `specs/002-auth-usuarios-tokens-mcp/validation.md` contra FR-001–FR-023, SC-001–SC-009 e `.specify/memory/constitution.md`: Zod único, identidade Google real imutável/substituição restrita do seed, proprietário em cada operação, guards exclusivos e ausência de storage/ingestão/transport/tools/frontend; documentar conformidade/divergências reais, sem gate aprovado por suposição. Dep.: T058.
- [X] T060 Consolidar em `specs/002-auth-usuarios-tokens-mcp/validation.md` matriz de cenários/evidências e sete itens de DoD originais; conferir encerramento CLI/API e limpeza somente de bases/fixtures temporárias próprias. Confirmar conclusão apenas com aceites observados; pendência de T057 impede encerrar esta tarefa como entrega completa. Não limpar auditoria/banco de trabalho. Dep.: T057, T059.

**Checkpoint**: Entrega completa somente com evidência dos aceites e sem pendências encobertas.

## Dependencies & Execution Order

### Phase Dependencies

1. Setup T001–T003 → Foundational T004–T014; nenhuma história começa antes de T014.
2. Após a base: US1 (T015–T028), US2 (T029–T035) e US4 (T044–T052) são funcionalmente independentes.
3. US3 (T036–T043) depende de US1/JWT; testes usam assinador controlado sem login externo. Não depende de CLI ou whoami.
4. Integração T053–T054 exige quatro checkpoints; regressões T055–T056 vêm depois. Documentação/revisão podem avançar enquanto demonstração Google aguarda, mas conclusão final T060 exige T057.

### User Story Dependencies

```mermaid
flowchart TD
    S[Setup] --> F[Foundational]
    F --> U1[US1 - Google e JWT]
    F --> U2[US2 - Bootstrap CLI]
    F --> U4[US4 - Autenticacao MCP]
    U1 --> U3[US3 - Gestao de tokens]
    U1 --> I[Integracao e evidencias]
    U2 --> I
    U3 --> I
    U4 --> I
```

Esqueletos da base permitem registrar US4 sem implementar GoogleStrategy/JWT. Serializar edições de `auth.module.ts`, `mcp-tokens.module.ts`, `app.module.ts` e `validation.md`; preservar componentes de histórias já integradas.

### Within Each User Story

Testes contratados → políticas/serviços → guards/strategies/decorators → controllers → módulos → verificação isolada. CLI: parser → transação → saída/cleanup → script npm → verificação por subprocesso. Campos/contratos físicos são reutilizados, não migrados.

### Parallel Opportunities

- T002/T003: arquivos distintos no setup.
- T004/T005/T009/T011: testes da base podem ser preparados juntos após setup, antes de implementar seus alvos.
- US1/US2/US4 podem avançar em componentes próprios após a base, serializando módulos/evidências compartilhados.
- T053/T054 podem ser preparados/executados em paralelo com arquivos e bancos descartáveis distintos, depois das quatro histórias.

## Parallel Example: User Story 1

Após T014, preparar testes HTTP T015, estado OAuth T016, serviço/banco T017 e JWT T018 em paralelo. Implementar middleware antes do guard e strategies antes do controller, respeitando os predecessores. T022/T023 alteram o mesmo service e são sequenciais.

## Parallel Example: User Story 2

Após T014, preparar contrato de argumentos T029 e persistência/rollback T030 em paralelo. Alterações T031–T033 no mesmo script são sequenciais; o CLI pode avançar enquanto US1 implementa OAuth.

## Parallel Example: User Story 3

Após US1, preparar contrato HTTP T036, isolamento/auditoria T037 e projeção SQL T038 em paralelo. Criação T039 e lista/revogação T040 compartilham service e permanecem sequenciais.

## Parallel Example: User Story 4

Após T014, preparar contrato whoami T044, guard/relógio/falha de uso T045 e join/DB T046 em paralelo. Guard T047 e update T048 são sequenciais; T051 não pode concorrer com registros de módulos de US1/US3 nos mesmos arquivos.

## Implementation Strategy

### MVP First

O primeiro incremento administrativo é US1. O MVP prioritário para bootstrap sem frontend é **Setup + Foundational + US2 + US4**: uma execução emite token e whoami confirma identidade/escopo, sem Google interativo. Exige configuração válida da API, mas não implementar o login Google ou gestão administrativa para demonstrar esse recorte.

### Incremental Delivery

1. Completar base e validar contratos/emissão comum.
2. Entregar US1 para login/perfil e US2 para bootstrap como incrementos verificáveis; a ordem documental segue a spec, mas o DAG permite inverter execução.
3. Acrescentar US3 sobre JWT e US4 sobre usuário/token válidos, preservando os incrementos anteriores.
4. Executar provas cruzadas, builds/regressões, demonstração externa e consolidação de evidências.

### Parallel Team Strategy

Se houver trabalho paralelo autorizado durante implementação, separar testes/componentes de US1/US2/US4 e reservar registros de módulos/evidências a uma sequência de integração. As marcações [P] descrevem possibilidades; não iniciam agentes nem execução por si sós.

## Traceability

| Requisito/resultado | Tarefas principais |
| --- | --- |
| FR-001–FR-003 | T017, T022–T024 |
| FR-004 | T019–T021, T023, T026 |
| FR-005–FR-006 | T018, T025, T036, T045 |
| FR-007–FR-008 | T005, T007, T012, T039 |
| FR-009 | T010, T012, T033, T054 |
| FR-010–FR-011 | T037–T038, T040 |
| FR-012–FR-015 | T045, T047, T049 |
| FR-016–FR-017 | T046, T048, T050 |
| FR-018–FR-019 | T029–T034 |
| FR-020–FR-021 | T002, T004, T006–T007 |
| FR-022–FR-023 | T055–T056, T059–T060 |
| SC-001–SC-002 | T017, T022, T057 |
| SC-003 | T035, T053 |
| SC-004–SC-005 | T037, T045–T046, T053 |
| SC-006–SC-007 | T037, T053–T054 |
| SC-008–SC-009 | T046, T052, T055, T060 |

## Notes

- Implementação e suítes executadas por speckit-implement; evidências em [validation.md](validation.md).
- Tests usam somente DBs temporários próprios; não remover volume/banco de trabalho. Auditorias de teste são fixtures, não implementação das tools.
- Perfis e assinadores controlados ficam no suporte de teste; não criar JWT sem validação/bypass em produção.
- Faltas de contas/credenciais reais são pendências explícitas. Testes controlados e checklist de requisitos não substituem demonstração externa.
- Se um aceite estiver bloqueado, continuar tarefas independentes pelo DAG e registrar a limitação sem marcar conclusão não observada.

## Generation Summary

- Total: **60 tarefas**; **60 concluídas**, **0 pendentes**. T057/T060 encerradas em 2026-12-02 com confirmação manual do usuário; evidência em [validation.md](validation.md).
- US1: **14**; US2: **7**; US3: **8**; US4: **9**; comuns/setup/finalização: **22**.
- **20 tarefas [P]** em ondas com predecessores explícitos; sete fases e sete operações HTTP cobertas.
- Formato validado: checkbox, IDs únicos/sequenciais, rótulos somente nas histórias, caminhos exatos e dependências anteriores sem ciclos.
