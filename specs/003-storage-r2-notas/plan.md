# Implementation Plan: Spec 03 — Storage R2 & Contrato de Notas

**Branch**: `feat/r2` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-storage-r2-notas/spec.md`; seleção solicitada: `003`.

**Complemento de execução, 2026-12-05:** FR-027 e constituição 1.3.0 formalizam a pasta
organizadora definida pelo responsável. `R2_VAULT_ROOT` é opcional e validado no shared;
NoteParserService aceita a raiz como argumento opcional, permanecendo utilizável sem
Nest/config/rede. Um provider factory injeta a configuração na API; CLI e comparação
recebem a mesma raiz. Inferência usa o caminho lógico e conserva chave/caminho físicos;
diário/smoke geram caminhos dentro da raiz. O wrapper R2 conserva seu contrato genérico
por UUID. Não há migração ou movimentação de arquivos. T056 registra testes e integração.

**Status**: Concluída em 2026-12-05 sob constituição 1.3.0: 56/56 tarefas, incluindo FR-027, testes/gates e aceites reais de R2, HTTP e sync.

O setup resolveu FEATURE_SPEC, IMPL_PLAN e FEATURE_DIR para esta feature. Seu campo `BRANCH=003-storage-r2-notas` é o identificador lógico derivado do estado de feature; a branch Git real é `feat/r2`, conferida e preservada.

## Summary

Adicionar StorageModule ao backend existente, com S3Client para Cloudflare R2, prefixo UUID obrigatório em cada acesso, operações de objetos/presigned download e listagem completa filtrada. Compartilhar schemas de frontmatter/PathMetadata e tipos sem dependências Node; implementar parsing/serialização YAML seguro, inferência e SHA-256 no backend.

Disponibilizar diagnóstico `GET /storage/objects` exclusivamente por JwtAuthGuard e um CLI com configuração apenas de R2, sem carregar banco ou autenticação. Concluir com evidências locais, smoke real e sync inicial Obsidian/Remotely Save. Não criar ingestão, migrations, ferramentas MCP, webhooks ou frontend.

## Technical Context

**Language/Version**: TypeScript 5.9.3 estrito, Node.js 24.x (local 24.16.0), npm 11.x (local 11.13.0), CommonJS com module/moduleResolution Node16 e target ES2022.

**Primary Dependencies**: NestJS 11.2.12, ConfigModule 4.0.4, Zod 4.6.7 existentes; adicionar `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `gray-matter`, dependência direta `js-yaml` 4.3.2 e `@types/js-yaml`. Resolver versões SDK/gray-matter compatíveis com Node 24 e registrar no lock durante implementação; não alterar dependências nesta fase.

**Storage**: Cloudflare R2 via API S3, region auto, endpoint explícito, forcePathStyle true. PostgreSQL 17/pgvector existente apenas para identidade na rota autenticada; zero alterações de schema ou gravações de documentos/chunks.

**Testing**: `node:test`, `node:assert/strict`, `@nestjs/testing` e tsconfig.test existentes. Parser `.spec.ts` colocalizado incluído explicitamente no comando test:unit e excluído do build de produção. S3 e presigner substituíveis por providers; integração HTTP usa guard real e storage fake. Smoke real é separado e opt-in por comando explícito.

**Target Platform**: Backend Node.js em macOS/Linux; contratos compartilhados portáveis; cliente externo Obsidian com Remotely Save.

**Project Type**: Monorepo npm Workspaces com web service, biblioteca de contratos e CLI.

**Performance Goals**: Nenhum SLO novo de latência/concorrência foi pedido. Exigir listagem completa além de uma página, hash linear no conteúdo e parser local sem rede. Não apresentar números inventados de throughput como critério de aceite.

**Constraints**: UUID e prefixo exato em todo I/O; traversal rejeitado antes do SDK; YAML sem execução de código; rawContent preservado; TTL inteiro 60–86400/default 900; mesma implementação SHA-256 no parser e put. ESLint e Prettier da raiz cobrem todo novo código; sem configs divergentes.

**Scale/Scope**: Cinco histórias, 27 requisitos e nove resultados mensuráveis; notas UTF-8, anexos por Buffer, listagem de todas as páginas inclusive páginas totalmente filtradas. APIs que retornam arrays/buffers materializam os resultados em memória conforme contrato; paginação pública, streaming público e grandes uploads multipart ficam fora desta entrega.

## Constitution Check

Gate inicial avaliado antes de consolidar a pesquisa e repetido após os contratos da fase 1. PASS significa conformidade do desenho; builds, testes e aceites reais continuam exigidos na implementação.

| Princípio/gate | Antes da pesquisa | Após desenho | Evidência |
| --- | --- | --- | --- |
| I. Arquivos desacoplados da indexação | PASS | PASS | R2 único storage de arquivos; nenhuma mutação em documents/chunks. |
| II. Busca vetorial e pré-filtros | PASS | PASS | Nenhum fluxo de busca, embedding, índice ou configuração vetorial alterado. |
| III. Isolamento e autenticação separada | PASS | PASS | userId explícito, UUID e chave validados; CurrentUser/JwtAuthGuard reais; token MCP recusado; testes com dois proprietários. |
| IV. Hash e idempotência | PASS | PASS | Utilitário único SHA-256 dos bytes brutos; ETag separado; sem antecipar pipeline anti-loop. |
| V. Zod e tipagem ponta a ponta | PASS | PASS | Schemas compartilhados; input/output explícitos para Date; fachada de ambiente preservada; crypto/Buffer restritos à API. |
| VI. Entrega incremental 01–07 | Pendente de conciliação em 1.1.0 | PASS em 1.2.0 | Emenda aprovada formaliza parser/serializer e inferência na 03; reuso na 04; sem chunking, Genkit, ferramentas MCP, eventos ou web. |
| Convenção normativa de chaves | Pendente de conciliação em 1.1.0 | PASS em 1.2.0 | Gramática formal user_id/relativePath com agrupadores, notas sem projeto, anexos e validação de prefixo obrigatória. |
| VII. Estilo centralizado | PASS | PASS | API/testes/scripts cobertos por perfil Node; shared portátil; nenhum override local. lint/format e evidências previstos. |
| Verificação isolada | PASS | PASS | Parser sem rede; CLI só R2; HTTP autenticado; guia de sync; aceites externos separados. |
| Integridade de migrations | PASS | PASS | Nenhuma migration necessária; conexão/fechamento de banco existente preservados. |

**Conciliação formal:** a análise identificou divergências de escopo e caminhos sob a constituição 1.1.0. A emenda 1.2.0, aprovada pelo responsável, move o parser/serializer local para o escopo normativo da Spec 03 e explicita a gramática de chaves e a árvore Obsidian. A Spec 04 reutiliza esses contratos e mantém chunking, IA e persistência indexada. O PASS pós-desenho depende dessa emenda, não de reinterpretar o roadmap anterior; UUID, isolamento e demais princípios permanecem obrigatórios.

## Project Structure

### Documentation (this feature)

```text
specs/003-storage-r2-notas/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/requirements.md
└── contracts/
    ├── storage.openapi.json
    ├── storage-service.md
    ├── note-format.md
    └── storage-smoke.cli.md
```

`tasks.md` pertence ao próximo comando `$speckit-tasks` e não é criado aqui. Evidências de implementação devem ser registradas posteriormente em validation.md, sem marcar aceites externos por antecipação.

### Source Code (repository root)

Árvore planejada, não arquivos implementados nesta fase:

```text
.env.example
apps/api/
├── package.json
├── tsconfig.build.json
├── src/
│   ├── app.module.ts
│   ├── config/env.schema.ts
│   ├── scripts/storage-smoke.ts
│   └── storage/
│       ├── storage.module.ts
│       ├── storage.controller.ts
│       ├── storage-client.provider.ts
│       ├── storage-key.ts
│       ├── content-hash.ts
│       ├── note-yaml.ts
│       ├── note-validation.error.ts
│       ├── r2-storage.service.ts
│       ├── r2-storage.service.spec.ts
│       ├── note-parser.service.ts
│       └── note-parser.service.spec.ts
└── test/
    ├── unit/
    │   ├── storage-environment.test.ts
    │   └── storage-smoke.test.ts
    ├── integration/storage-diagnostic.test.ts
    └── support/
        ├── storage-fixtures.ts
        └── auth-fixtures.ts
packages/shared/src/
├── env.schema.ts
├── index.ts
└── schemas/note.schema.ts
scripts/validate-foundation.mjs
docs/obsidian-remotely-save.md
```

Além dessa árvore, atualizar entradas sintéticas de configuração nos testes existentes que chamem EnvSchema completo, inclusive environment/auth-environment. Não modificar schemas de banco ou reescrever autenticação. `packages/shared/src/node.ts` e helper loadRootEnv são reutilizados.

**Structure Decision**: contratos no shared, comportamento Node no backend; helpers pequenos compartilhados entre parser/storage em vez de regras duplicadas. StorageModule importa AuthModule para o guard, fornece controller e exporta R2StorageService/NoteParserService. O CLI usa factory e serviços diretamente, sem importar StorageModule/AppModule.

## Phase 0 — Research

Concluída em [research.md](research.md). Questões resolvidas: cliente R2/checksums, streams, paginação/erros, limites de assinatura, segurança de engines, Date/JSON, overload do serializer, runner de testes, fixtures da base e configuração do plugin. Não restam decisões bloqueantes ou marcadores de esclarecimento.

## Phase 1 — Design & Contracts

### 1. Schemas compartilhados e configuração

Adicionar `docTypeSchema`, `noteFrontmatterSchema`, `pathMetadataSchema`, tipos inferidos de entrada/saída, ParsedNote e StorageObjectSummary ao shared. Date conhecido mantém a regex solicitada, sem validação extra de calendário. PathMetadata.environment pode ser null como resultado intermediário para nota na raiz; ParsedNote.environment é obrigatório após precedência.

Adicionar campos R2 ao schema base e derivar StorageEnvSchema/parseStorageEnvironment contendo somente R2, sem alterar picks de banco/seed. API valida o conjunto completo pelo reexport existente; CLI valida subconjunto. Atualizar `.env.example`. Adicionar fixtures sintéticas sem rede nos testes que inicializam aplicação ou validam EnvSchema completo e no script validate-foundation.

### 2. Política de chave e hash

`storage-key.ts` centraliza normalização de separadores, UUID, fronteira de prefixo, inferência e filtro. Travessia é erro antes de ocultos; nenhuma normalização de acento/caixa na chave física. Alias de diretórios é normalizado somente para inferência. Preservar distinção entre prefixo textual de listagem e diretório.

`content-hash.ts` recebe string/Buffer e calcula SHA-256 dos bytes sem trim. put e parser chamam esse mesmo utilitário. `NoteParserService.computeContentHash` preserva a superfície pedida delegando a ele; nenhum import Node no barrel shared.

### 3. Parser/serializer seguros

`note-yaml.ts` encapsula opções seguras, checagem do delimitador e engine YAML com js-yaml 4/DEFAULT_SCHEMA. Idiomas não permitidos são recusados antes de matter; não confiar apenas em language yaml, pois engines padrão incluem JavaScript. Não fazer logging de conteúdo bruto.

Validar raiz mapping/frontmatter, aplicar precedência por presença (null não é ausência), escolher título, separar metadata e preservar rawContent. Aplicar a política JSON explícita da spec: Date extra vira ISO completo; aliases não cíclicos são copiados; ciclos, não finitos e tipos incompatíveis são erros de campo. Somente propriedades de primeiro nível com undefined são omitidas na serialização; undefined aninhado é inválido. Serializer usa objeto content para não reinterpretar corpo começando em `---`. Essa adaptação do exemplo preserva o comportamento pretendido; opções fixas mantêm determinismo sem canonização global de propriedades.

### 4. Wrapper R2 e diagnóstico

Factory/provider R2_CLIENT exporta `createR2Client(env: StorageEnvironment): S3Client` com configuração explícita e teardown. R2_PRESIGNER permite fake do presigner sem rede. O construtor do wrapper recebe `(client, config, presigner)`, nessa ordem, para uso direto pelo CLI e pela validação local documentada. O wrapper monta todas as chaves e retorna resultados normalizados, consome streams, distingue ausência de falha e pagina sem limite artificial. `createOnly` opcional mantém put normal substituível e permite criação condicional para smoke seguro.

StorageController usa JwtAuthGuard e CurrentUser.id. Query prefix só aceita string escalar; UUID recebido do cliente não influencia identidade. Resposta é array de StorageObjectSummary com Cache-Control no-store; 400 para prefixo inválido, 401 para sessão recusada e 503 para falha operacional R2. Sem endpoints adicionais de escrita, parser ou assinatura.

### 5. CLI e sync

`storage-smoke.ts` carrega configuração R2 e valida --user-id sem criar usuário/banco. Exportar runner testável sem executar main ao importar; script efetivo inicializa reflect-metadata antes de classes decoradas. Gerar nota com runId, criar condicionalmente no caminho reservado, comparar listagem/leitura/parser/hash, assinar e baixar, excluir e confirmar HEAD null. Finally limpa somente conteúdo comprovadamente próprio, fecha cliente e conserva código 1 em falha/ambiguidade.

Guia definitivo em docs/obsidian-remotely-save.md com base UUID, região auto, path style, parâmetros do bucket e criptografia do plugin desativada para manter contrato de nomes/corpos legíveis. Incluir ou referenciar o comando do quickstart que compara arquivos do cofre com listagem/leitura/parser/hash e bytes do anexo pelos serviços compilados, sem AppModule, escrita ou nova rota. Registrar versão do plugin e evidência do sync; não atribuir permissões de bucket ao mero diretório base.

### 6. Verificação e sequência de integração

Ordem de dependência para futura geração de tarefas: schemas/configuração → política de caminhos/hash → parser e wrapper (podem evoluir independentemente após contratos) → integração de módulo/controller/CLI → guia e validação. Este comando termina na entrega dos artefatos de desenho; tarefas e implementação pertencem às próximas fases.

| Grupo de verificação | Cobertura mínima |
| --- | --- |
| Contratos/configuração | Seis variáveis R2, defaults/limites TTL, Date/string, tipos inválidos, passthrough e erros sem segredos; schemas reduzidos seed/banco intactos. |
| Parser/paths | Dez exemplos da spec, aliases, projeto inexistente, precedência inclusive null, três títulos, raiz com/sem override, ocultos/conflitos/traversal, YAML malformado/linguagem proibida sem execução, extras/ciclos e corpo com `---`. |
| Hash/serialização | Texto/Buffer equivalentes, corpo e frontmatter alterados, CRLF/LF distintos, rawContent integral, determinismo e round-trip de metadados. |
| Wrapper | Comandos/chaves/prefixos de dois UUIDs, entrada recusada sem SDK/presigner, binário e zero bytes, mais de uma página com página filtrada, tokens inválidos, ausência versus 403/NoSuchBucket/rede, createOnly e TTL. |
| HTTP | Guard real; dois usuários ativos; proprietário por sessão; prefix escalar/traversal; ausência/token MCP/inativo/expirado; lista vazia; storage 503 e no-store. |
| CLI | Runner fake para sucessos, colisão, falha em cada fase, limpeza própria, upload ambíguo, falha de teardown e código final. Um smoke real comprova credenciais/R2/download. |
| Compatibilidade | Suites unit/integration existentes continuam executáveis sem R2 real; AppModule apenas constrói o cliente até existir chamada explícita. |
| Qualidade | Builds shared/API sem erros; lint:fix/format aplicados; lint e format:check na raiz com zero erros/warnings; resultados registrados. |
| Sync manual | Arquivos de nota, diário e anexo sob um único UUID; sem pasta UUID local, sem duplicação remota, sem ocultos na listagem elegível. |

Atualizar `test:unit` para incluir `dist-test/src/storage/*.spec.js`, mantendo os testes atuais e reflect-metadata. Excluir `src/**/*.spec.ts` apenas do tsconfig.build; tsconfig.test continua incluindo fontes e testes. Não introduzir Jest, suítes espelho ou novas exclusões de lint. Build por si só não comprova que os `.spec.ts` foram executados.

### Saídas e rastreabilidade

- [data-model.md](data-model.md): entidades, campos, validação e transições sem novas tabelas.
- [contracts/note-format.md](contracts/note-format.md): FR-007, FR-009–FR-018.
- [contracts/storage-service.md](contracts/storage-service.md): FR-001–FR-008, FR-023.
- [contracts/storage.openapi.json](contracts/storage.openapi.json): FR-019–FR-020.
- [contracts/storage-smoke.cli.md](contracts/storage-smoke.cli.md): FR-021–FR-022.
- [quickstart.md](quickstart.md): FR-024–FR-026 e validação integrada dos demais requisitos.

Constitution Check pós-remediação: todos os gates PASS sob a constituição 1.2.0, com conciliação formal de C1/C2 e política/validação alinhadas para I1/U1. Credenciais reais, acesso ao cofre e execução manual são dependências operacionais para o aceite, não fatos já validados nesta fase.

## Complexity Tracking

Nenhuma violação constitucional, exceção local de lint, nova tabela, novo workspace ou tecnologia de teste adicional. js-yaml direto é necessário para selecionar engine segura sem depender da versão transitiva do gray-matter; helpers e providers existem para uma única política de caminhos/hash e testes sem rede, sem introduzir outra camada de persistência.
