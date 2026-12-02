# Implementation Plan: Spec 02 — Auth, Usuários & Tokens MCP

**Branch**: `main` (branch Git real; nenhuma branch criada) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Feature**: `002-auth-usuarios-tokens-mcp`. O setup retornou esse identificador em `BRANCH` como fallback do diretório; ele não representa troca de branch Git.

**Input**: Feature specification from `specs/002-auth-usuarios-tokens-mcp/spec.md`.

## Summary

Adicionar login Google restrito por allowlist, JWT administrativo, gestão de credenciais MCP por proprietário, autenticação MCP com contexto de escopo e bootstrap CLI. Reutilizar a fundação sem novas tabelas ou migrations. O login vincula a identidade provisória do seed sem mudar o UUID ou identidades Google reais já vinculadas.

O desenho usa Passport sem sessão persistente, estado OAuth ligado ao navegador por cookie temporário assinado, schemas centralizados, projeções de dados explícitas e um núcleo de emissão comum para service e CLI. Os dois tipos de credencial nunca são intercambiáveis. Decisões e fontes estão em [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.9.3 estrito; Node 24.22.3 conforme `.nvmrc`; npm 11, monorepo npm Workspaces.

**Primary Dependencies**: NestJS 11.2.12/Express, ConfigModule 4.0.4, Zod 4.6.7, Drizzle 0.45.4, pg 8.23.1 existentes. Adicionar @nestjs/passport, passport, passport-google-oauth20, @nestjs/jwt, passport-jwt e cookie-parser; tipos @types/passport-google-oauth20, @types/passport-jwt, @types/cookie-parser e @types/express. Resolver compatibilidade e lockfile na implementação.

**Storage**: PostgreSQL 17/pgvector 0.8+, imagem `pgvector/pgvector:pg17`; usar users/mcp_tokens e preservar referências existentes em mcp_audit_logs. Nenhuma alteração DDL planejada.

**Testing**: node:test, @nestjs/testing, fetch, banco isolado com createTestDatabase, testes de processo filho do CLI e fixtures de perfil Google; login externo real validado manualmente. Não adicionar framework de testes.

**Target Platform**: Backend Node em ambiente servidor Linux; desenvolvimento macOS compatível com a fundação. HTTPS para callbacks em produção; HTTP localhost no desenvolvimento.

**Project Type**: Serviço HTTP administrativo e autenticação MCP com CLI de bootstrap e biblioteca compartilhada de contratos.

**Performance Goals**: Sem meta nova de throughput ou latência na spec. Autorização usa consultas indexadas por id/hash/e-mail; nenhuma chamada ao Google no uso de JWT/MCP. Último uso não bloqueia resposta; pool mantém limites existentes de 2s para conexão/consulta. Deadline de 3s para observar último uso é restrito aos testes.

**Constraints**: Isolamento explícito por userId, permissões e ambientes; segredo completo somente na emissão; nenhum hash em listagem ou logs; guards exclusivos; Google identity real imutável; fonte única de validação compartilhada; sem frontend, R2, ingestão, MCP Streamable HTTP ou ferramentas de memória.

**Scale/Scope**: Uso pessoal com múltiplos usuários autorizados e máquinas; sete rotas HTTP e um comando CLI; quatro jornadas de aceite; reutilização das seis tabelas existentes, sem catálogo de ambientes, fusão de contas, refresh tokens ou administração geral de usuários.

## Constitution Check

**Gate inicial (antes do desenho): PASS.** Base física contém os campos necessários; schema de ambiente já é centralizado. A tensão de identidade indicada pela spec tem interpretação limitada abaixo, baseada no pedido explícito de vincular seed.

| Regra | Decisão e evidência | Gate após Phase 1 |
| --- | --- | --- |
| I — Storage separado | Nenhum storage ou arquivo de memória criado nesta camada. | PASS |
| II — Busca vetorial | Nenhuma consulta vetorial ou busca textual introduzida. | PASS |
| III — Isolamento | JWT consulta usuário ativo; criação/listagem/revogação filtram proprietário; MCP deriva escopo somente do token e usuário ativos. | PASS |
| IV — Idempotência/anti-loop | Ingestão não é alterada; revogação lógica idempotente preserva auditoria. | PASS |
| V — Contratos e tipos | Schemas Zod compartilhados, DTOs explícitos e JWT TTL convertido sem cast inseguro; builds dos dois workspaces previstos. | PASS |
| VI — Entrega incremental | CLI e whoami isolados; transporte, tools e painel continuam posteriores. | PASS |
| Identidade Google imutável | Somente placeholder `seed:<email>` ainda sem identidade Google pode receber o primeiro subject real; identidade real nunca é substituída. Ver R02 e data-model. | PASS por interpretação limitada |
| Seis tabelas/Drizzle | Nenhuma tabela, coluna, trigger ou ORM novo. Migrations da fundação preservadas. | PASS |
| DoD reprodutível | Env de exemplo, comandos de instalação/build, testes isolados e guia manual definidos. | PASS de desenho; execução pendente |

**Conciliação de identidade**: a regra de imutabilidade protege identidade Google real. Um placeholder explícito do bootstrap não é uma identidade emitida pelo Google; seu primeiro vínculo cumpre o pedido sem relaxar essa regra. Não se propõe emenda nem atualização retroativa da Spec 01. Não existe autorização para substituir uma identidade real diferente por igualdade de e-mail.

**Reavaliação final**: os contratos de HTTP/CLI, estados do modelo e verificação de duas identidades preservam essas regras. Não há violação injustificada nem decisão técnica pendente. PASS é avaliação do desenho; não afirma que a funcionalidade ou seus testes já foram executados.

## Project Structure

### Documentation (this feature)

```text
specs/002-auth-usuarios-tokens-mcp/
├── spec.md
├── checklists/requirements.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── auth.openapi.json
    └── seed-token.cli.md
```

`tasks.md` será produzido por `$speckit-tasks`; não é saída deste comando.

### Source Code (repository root)

Estrutura planejada; nomes novos não significam arquivos já implementados.

```text
apps/api/
├── package.json
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── configure-http.ts
│   ├── config/env.schema.ts
│   ├── database/{database.provider.ts,database.module.ts,schema.ts}  # reutilizar
│   ├── auth/
│   │   ├── auth.module.ts
│   │   ├── auth.controller.ts
│   │   ├── auth.service.ts
│   │   ├── auth-request.types.ts
│   │   ├── oauth-state.ts
│   │   ├── mcp-token.crypto.ts
│   │   ├── decorators/{current-user.decorator.ts,mcp-context.decorator.ts}
│   │   ├── guards/{google-oauth.guard.ts,jwt-auth.guard.ts,mcp-token.guard.ts}
│   │   └── strategies/{google.strategy.ts,jwt.strategy.ts}
│   ├── mcp-tokens/
│   │   ├── mcp-tokens.module.ts
│   │   ├── mcp-tokens.controller.ts
│   │   ├── mcp-tokens.service.ts
│   │   ├── mcp-token-issuance.ts
│   │   └── mcp-whoami.controller.ts
│   └── scripts/seed-token.ts
└── test/
    ├── support/{auth-fixtures.ts,test-database.ts,application-process.ts}
    ├── unit/{environment.test.ts,auth.test.ts,oauth-state.test.ts,mcp-auth.test.ts}
    └── integration/{auth.test.ts,mcp-tokens.test.ts,seed-token.test.ts}
packages/shared/src/
├── env.schema.ts
├── index.ts
├── node.ts                                 # loader existente
└── schemas/mcp-token.schema.ts
.env.example
package-lock.json
```

**Structure Decision**: AuthModule contém strategies, guards e decorators; exporta guards para McpTokensModule. O guard MCP injeta banco diretamente e não depende do service administrativo. Helpers de emissão não dependem de DI; CLI chama esses helpers usando pool/transação próprios. Shared fica portátil; crypto e HTTP permanecem na API.

## Complexity Tracking

Nenhuma violação constitucional ou camada extra de infraestrutura. Dois helpers puros evitam duplicação entre CLI e API; cookie temporário resolve estado OAuth sem armazenamento de sessões. Não introduzir repository genérico, fila ou cache de autorização.

## Phase 0 — Resultado da pesquisa

Pesquisa concluída em [research.md](research.md), R01–R13. Resoluções principais: interpretação de seed provisório, cookie OAuth com nonce, verificação do e-mail, duração JWT compacta convertida para segundos, configurações separadas API/CLI/migrations, emissão pura reutilizável e execução explícita de QueryPromise para último uso.

## Phase 1 — Desenho dos componentes

### 1. Contratos e configuração

- Reproduzir os nomes e campos da spec em shared; `CreateMcpTokenInput` é saída inferida do schema, portanto pode conter defaults. CLI e controller validam entrada desconhecida antes de chamar emissão; o helper garante a mesma normalização em ambos.
- `EnvSchema` valida a API completa; `SeedEnvSchema` exige somente banco e allowlist; `DatabaseEnvSchema` continua banco apenas. Parser de TTL valida gramática R06 e entrega segundos ao JwtModule sem mudar o tipo público string da variável.
- Normalizar ambientes por trim/minúsculas e Set, preservando a primeira ordem. Permissões são independentes; não deduzir read de write. Não rejeitar nem confiar em userId extra: o comportamento padrão de z.object remove desconhecidos e o service recebe proprietário separadamente.
- Acrescentar fixtures sintéticas para env obrigatório nos testes existentes de health/shutdown e no script de validação da fundação. Nenhum segredo real em fixture ou documentação.

### 2. Google e sessão administrativa

- `configure-http.ts` instala cookie-parser com chave derivada; `main.ts` e bootstraps de testes aplicam a mesma configuração. GoogleOAuthGuard distingue início/callback, controla cookie/nonce e opções Passport como R04.
- GoogleStrategy valida perfil verificado e chama AuthService. Allowlist precede transação; busca por id Google/e-mail não permite fusão; lock e unicidades protegem concorrência conforme R05.
- Persistir somente identificação/perfil; tokens de acesso/refresh do Google não ficam em DB nem logs. Após commit, emitir JWT com sub/email locais e TTL validado.
- JwtStrategy verifica HS256, expiração, payload e usuário atual; retorna AuthenticatedUser. `@CurrentUser` lê request.user tipado. AuthController retorna JSON ou redirecionamento web selecionado no estado, nunca escolhido no callback por query livre.

### 3. Tokens administrativos

- McpTokensController possui somente JwtAuthGuard. Corpo validado pelo schema compartilhado; UUID de revogação validado antes de acesso ao banco. McpTokensService recebe user.id do guard.
- Núcleo de emissão faz persistência com hash/prefixo e projection/returning do resumo; retorna segredo na resposta inicial. Listagem declara todos os campos, sem selecionar hash. Revogação usa update por id AND userId e returning id, inclusive já revogado.
- Mapear erros de entrada para 400; ausência/alheio para 404; dependência indisponível para 503 com `Service unavailable`. Não logar erro bruto de query, parâmetros ou objetos contendo segredo.

### 4. Autorização MCP

- McpTokenGuard verifica Bearer e formato completo antes de SHA-256. Query mínima com INNER JOIN de users filtra hash e atividades; valida prazo e escopo retornado. Não há fallback a JWT.
- Request recebe contexto apenas dos campos autenticados. `@McpContext` expõe request.mcpAuth. whoami retorna exatamente os quatro campos do contrato.
- Atualizar lastUsedAt somente após validação, com execução explícita e erro tratado sem await. Aviso constante não expõe token, hash, SQL ou erro bruto. Revogação/inativação afeta cada nova autenticação; não se pretende cancelar chamada já autenticada.

### 5. Bootstrap

- `preseed:token` constrói shared; `seed:token` usa tsx com helper sem decorators. `loadRootEnv` e SeedEnvSchema não exigem OAuth/JWT. parseArgs estrito rejeita flag desconhecida/repetida e posicionais.
- Validar allowlist/entrada antes de conexão, abrir pool com helper existente e transação para usuário+token. Reutilizar usuário ativo sem alterar perfil; criar seed se ausente. Tratar disputa por e-mail com releitura e checagem, sem fusão.
- Imprimir cinco metadados/segredo e aviso após commit; fechar pool em finally; process.exitCode controla sucesso/falha. Erros não imprimem credenciais nem URL de banco. Ver contrato CLI.

## Estratégia de validação e aceite

| Camada | Prova significativa | Cobertura |
| --- | --- | --- |
| Contratos/env | Trim e limites, allowlist com item inválido, defaults, TTL seguro, UTC/null, picks de configuração e ausência de valores secretos nos erros. | FR-007–FR-008, FR-020–FR-021 |
| OAuth/service | Estado/cookie ausente ou adulterado, prazo, callback cancelado, modo preservado, allowlist sem mutação, seed com UUID/tokens preservados, perfis não verificados, duas identidades conflitantes e criação concorrente. | FR-001–FR-004, SC-001–SC-002 |
| JWT | Assinatura/algoritmo/expiração/payload e usuário removido/inativo; perfil atual; Bearer MCP recusado em todas as rotas administrativas. | FR-005–FR-006, SC-005 |
| Emissão/lista/revogação | Dois proprietários; segredo73/prefixo15/hash64; projeção sem hash; ordenação; 404 alheio/inexistente; idempotência e auditoria preservada. | FR-009–FR-011, SC-004, SC-006–SC-007 |
| Guard MCP | Tokens ausentes, malformados, desconhecidos, revogados, expirados no instante limite, JWT, usuário inativo e dados de escopo inválidos; contexto não ampliado. | FR-012–FR-015, FR-017, SC-005 |
| Último uso | Polling até 3 s em DB real; relógio controlado para expiração; rejeição injetada só no update mantém 200 e aviso sem rejeição não tratada. | FR-016, SC-008 |
| CLI/processo | Comando exato em banco isolado, defaults, repetição com novo token, entradas inválidas sem mutação, rollback em falha de token, saída após commit e processo termina sem handles do pool. | FR-018–FR-019, SC-003 |
| Regressão | Builds shared/API e suítes unitária/integrada existentes com fixtures atualizadas; health e encerramento continuam válidos, DDL sem alterações. | FR-022–FR-023, SC-009 |

Casos externos do login são manuais com conta autorizada e outra não autorizada; testes automáticos exercitam o perfil controlado e estado sem consultar Google. O plano não cria endpoint de login de teste, JWT sem validação ou bypass por NODE_ENV.

## Sequência para geração de tarefas

1. Estender contratos/configuração e fixtures; dependências e middleware HTTP.
2. Implementar núcleo de emissão e bootstrap com validação independente.
3. Implementar OAuth/JWT e operações administrativas, sem dependência circular.
4. Integrar McpTokenGuard, contexto e whoami; cobrir negativas e último uso.
5. Executar builds, regressões e guia manual; registrar evidências sem segredos.

Detalhes de dependências e tarefas executáveis serão gerados por `$speckit-tasks`. Este comando termina após o desenho e não instala pacotes, altera código ou executa os aceites da funcionalidade.
