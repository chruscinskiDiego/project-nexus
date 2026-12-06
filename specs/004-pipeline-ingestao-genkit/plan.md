# Implementation Plan: Spec 04 — Pipeline de Ingestão (Genkit)

**Branch**: `feat/r2` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: `specs/004-pipeline-ingestao-genkit/spec.md`.

**Status**: Implementação local validada em 2026-12-06; builds, 102 testes unitários, 22 integrações e gates de estilo aprovados. T048/T056/T057/T063 permanecem pendentes de aceite externo com Gemini válido.

Setup executado pela skill: FEATURE_SPEC, IMPL_PLAN e FEATURE_DIR resolvidos para esta pasta. Seu `BRANCH=004-pipeline-ingestao-genkit` é identificador lógico derivado de `.specify/feature.json`; a branch Git real `feat/r2` foi conferida e preservada.

## Summary

Conectar o storage/parser existente ao índice PostgreSQL com divisão semântica, Genkit e embeddings de 768 dimensões normalizados. O serviço verifica hash integral, calcula diff de trechos e gera somente pendentes; depois publica documento e trechos em uma transação. Falhas diagnosticadas preservam a versão anterior. Incluir sincronização individual/lote, listagem autenticada, exclusão interna por chave, CLI e Developer UI local.

A pesquisa resolveu três incompatibilidades concretas: retornos de embedding são objetos, Genkit requer schemas Zod 3 e tsx não emite a metadata Nest necessária. O desenho extrai vetores no serviço, usa alias Zod 3 somente nos novos contratos e carrega módulos Nest compilados nos bootstraps tsx. A inicialização de Genkit coordena seus handlers de sinais com o lifecycle da aplicação. Detalhes e fontes em [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.9.3 estrito; Node.js 24.x e npm 11.x (inspeção local: 24.16.0/11.13.0); CommonJS com module/moduleResolution Node16, target ES2022 e metadata de decorators emitida pelo build Nest/tsc.

**Primary Dependencies**: NestJS 11.2.12, ConfigModule 4.0.4, Drizzle 0.45.4, pg 8.23.1 e Zod 4.6.7 existentes. Adicionar genkit 1.44.0, @genkit-ai/google-genai 1.44.0, genkit-cli 1.46.0 e alias `zod-genkit: npm:zod@3.25.76` em shared; registrar lock durante implementação. Não migrar schemas anteriores nem acrescentar AST/tokenizer/ts-node.

**Storage**: Cloudflare R2 como fonte somente lida nesta spec; PostgreSQL17/pgvector0.8+ como espelho. `documents` e `document_chunks`, constraints/cascade/HNSW existentes; nenhuma migration nova. Arquivos não Markdown e anexos não são indexados.

**Testing**: node:test/node:assert/strict e @nestjs/testing existentes. Novos .spec.ts em ai/ingestion descobertos explicitamente no runner. Testes HTTP/rollback/concorrência/cascade em banco temporário, guard JWT real e S3/embeddings fake. Provas de compatibilidade Genkit/Zod e shutdown em processo filho sem rede; integração externa opt-in pelo guia.

**Target Platform**: Backend e ferramentas Node em macOS/Linux; contratos compartilhados portáveis, sem Node/SDK Genkit exportado ao navegador. CLI/Developer UI para operador local.

**Project Type**: Monorepo npm Workspaces, web service administrativo, pacote de contratos e ferramentas CLI.

**Performance Goals**: Nenhum SLO novo de latência/throughput. Zero geração para documento indexado inalterado; somente chunks alterados em ingestão normal; lote sequencial por arquivo e por grupo de embeddings. Scanner linear no corpo, vetores em ordem; listagem completa além de uma página.

**Constraints**: Usuário explícito em todo acesso; caminho físico preservado e raiz lógica configurada reutilizada; conteúdo/hash originais; vetores 768/L2, tolerância1e-5; alvo512 tokens estimados (128–2048), grupo padrão50 (1–100). Código/parágrafo indivisível pode exceder alvo. Rede fora da transação; pool atual tem consultas de2s, sem ampliação global preventiva. Estilo da raiz obrigatório.

**Scale/Scope**: Cinco histórias, 26 requisitos e nove resultados. Três rotas síncronas e um flow; vetores de consulta preparados para a Spec05, sem implementar busca. Listagem/drafts/resultados materializados em memória conforme contrato; sem paginação pública, fila, processamento multimodal, webhook, grafo ou frontend.

## Constitution Check

O gate inicial foi avaliado sob a constituição 1.3.0. A análise de 2026-12-06 identificou C1: a permissão de force não tinha exceção constitucional formal, tornando incorreto o PASS inicial do princípio IV. Após aprovação da emenda 2.0.0, os gates foram reavaliados conforme a tabela. PASS indica conformidade do desenho, sem declarar implementação concluída.

| Princípio/gate | Antes da pesquisa | Após desenho | Evidência |
| --- | --- | --- | --- |
| I. Storage desacoplado | PASS | PASS | R2 fonte dos arquivos; índice substituível, sem mutações no R2. |
| II. Busca vetorial pura | PASS | PASS | Nenhuma busca implementada; HNSW/cosseno existentes preservados, sem FTS/RRF. |
| III. Isolamento e guards separados | PASS | PASS | JWT administrativo, CurrentUser, consultas/mutações próprias, guarda de conflito, chunks ancorados no documento autorizado; provas com dois usuários. |
| IV. Hash e atomicidade | C1 sob 1.3.0 | PASS sob 2.0.0 | Skip/diff antes de geração e transação única; força somente em manutenção manual explícita, registrada no trace, conforme exceção formal do princípio IV. Sem habilitação implícita ou por eventos automáticos. |
| V. Zod centralizado/strict | PASS | PASS | Todos os schemas novos em shared; alias compatível com Genkit sem duplicar regras, casts ou migrar schemas anteriores. |
| VI. Ordem01–07 | PASS | PASS | Reutiliza Spec03; sem MCP, fila, webhook, arestas ou web. Embedding de consulta é somente serviço reutilizável. |
| VII. Estilo centralizado | PASS | PASS | Novos fontes Node/API/scripts cobertos pelo ESLint da raiz; shared portátil; sem overrides/exclusões. Gates e evidências previstos. |
| Chaves e pasta organizadora | PASS | PASS | Método buildKey delega ao validador existente; raiz é retirada somente da interpretação lógica; arquivos externos à árvore ignorados. |
| Migrations | PASS | PASS | Schema existente suficiente; usar migrações existentes nos bancos de teste. Nenhuma mudança estrutural. |
| Verificabilidade e lifecycle | PASS | PASS | Chunker/serviço isolados, HTTP real, CLI com classes compiladas, Genkit lifecycle e sinais em subprocesso; aceites reais separados. |

A reindexação manual com `force = true` segue a exceção de manutenção formalizada no princípio IV da constituição 2.0.0, com registro no trace. O fluxo normal permanece idempotente; eventos automáticos não podem habilitar força, nem ela pode ser habilitada implicitamente. As adaptações SDK/runner não mudam o contrato de negócio nem antecipam specs futuras.

## Project Structure

### Documentation (this feature)

```text
specs/004-pipeline-ingestao-genkit/
├── spec.md
├── checklists/requirements.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── ingestion.openapi.json
    ├── ingestion-service.md
    └── ingestion.cli.md
```

`tasks.md` pertence à próxima fase `$speckit-tasks` e não é criado neste comando.

### Source Code (repository root)

```text
apps/api/
├── package.json                             # SDKs, scripts e descoberta dos testes
├── src/
│   ├── app.module.ts                        # importa IngestionModule
│   ├── ai/
│   │   ├── ai.module.ts
│   │   ├── genkit.provider.ts                # loader, tokens, singleton e lifecycle
│   │   ├── embedding.service.ts
│   │   └── embedding.service.spec.ts
│   ├── ingestion/
│   │   ├── ingestion.module.ts
│   │   ├── ingestion.controller.ts
│   │   ├── ingestion.service.ts
│   │   ├── ingestion.service.spec.ts
│   │   ├── ingest-document.flow.ts
│   │   ├── markdown-chunker.service.ts
│   │   └── markdown-chunker.service.spec.ts
│   ├── storage/r2-storage.service.ts          # buildKey público, delegação mínima
│   └── scripts/
│       ├── run-ingestion.ts                   # bootstrap tsx -> classes dist
│       └── genkit-dev.ts                      # contexto local, sem listen
└── test/
    ├── unit/
    │   ├── ingestion-contract.test.ts
    │   ├── ingestion-environment.test.ts
    │   ├── genkit-compatibility.test.ts
    │   ├── genkit-lifecycle.test.ts
    │   └── ingestion-cli.test.ts
    ├── integration/
    │   ├── ingestion-persistence.test.ts
    │   └── ingestion-diagnostic.test.ts
    └── support/
        ├── auth-fixtures.ts                  # Gemini sintético antes de AppModule
        ├── auth-app.ts                       # overrides IA para testes sem rede
        └── ingestion-fixtures.ts
packages/shared/
├── package.json                             # alias Zod3 compatível
└── src/
    ├── env.schema.ts                         # cinco variáveis, schemas reduzidos intactos
    ├── schemas/ingestion.schema.ts            # única família de contratos novos
    └── index.ts
.env.example
package-lock.json
```

**Structure Decision**: estender os workspaces existentes. Não criar pacote de IA/repository genérico. Drizzle fica diretamente no serviço tipado; a factory de flow é função sem DI. Testes de integração usam PostgreSQL real para não substituir atomicidade por um mock. `genkit.provider.ts` concentra a compatibilidade de lifecycle, sem alterar handlers dos demais módulos.

## Phase 0 — Pesquisa consolidada

[research.md](research.md) registra decisões, razões, alternativas e fontes para versões/retornos SDK, alias Zod, lote real, scanner, DI, publicação concorrente, falhas, rotas, runner e bootstraps. Não há esclarecimento técnico aberto.

Provas isoladas em diretório temporário confirmaram: schemas do alias compilam sob TS5.9.3/strict/Node16 e executam flow fake; TypeScript preserva metadata Nest que esbuild não emite; SIGINT/SIGTERM com Genkit/Nest executam shutdown assíncrono antes da saída e preservam listeners anteriores. Essas provas orientam o desenho; não substituem testes dos novos fontes ainda não implementados.

## Phase 1 — Design e contratos

### Componentes e fluxo de execução

1. **Contratos/configuração:** schemas novos via alias Zod3 único em shared; variáveis novas no schema Zod4 central existente, fachada API preservada. Fixtures de app recebem Gemini sintético antes dos imports. Migrations/seed/storage smoke continuam com configuração reduzida.
2. **IA:** provider async cria GENKIT_AI e GENKIT_EMBEDDER com imports de valor centralizados. Loader memoizado coordena handlers SDK; lifecycle OnApplicationShutdown chama stopServers. EmbeddingService agrupa, extrai objetos, valida e normaliza retornos; sem SDK em shared.
3. **Chunker:** scanners por offsets para seções/cercas e parágrafos; mesma semântica ATX do parser, conteúdo original interno, hash/contexto exatos. Sem rede ou dependência de banco.
4. **Orquestração:** serviço registra flow uma vez via factory/callback privado. Chave validada, filtro, lookup próprio antes de I/O, parse, skip, diff, geração e publicação. Lote chama entrada comum sequencialmente. Dados transitórios e estados em [data-model.md](data-model.md).
5. **Persistência:** upsert próprio como primeira mutação da transação, retorno ID e lock de linha, DELETE/INSERT em grupos dentro da mesma transação. Rede antes; rollback antes de diagnóstico separado; falha diagnóstica global sanitizada. Exclusão interna só no banco/cascade.
6. **Controle/manual:** controller com guard real, safeParse, POST200 explícito e no-store. CLI/Developer UI carregam AppModule e IngestionService compilados do mesmo grafo; prescripts compilam e finally/hooks fecham recursos.

### Contratos produzidos

- [ingestion.openapi.json](contracts/ingestion.openapi.json): três rotas, Bearer administrativo, schemas, nulabilidade, respostas200/400/401/503 e exemplos por ação.
- [ingestion-service.md](contracts/ingestion-service.md): métodos internos, flow, providers, defaults/refinamentos compartilhados, motivos e invariantes dos resultados.
- [ingestion.cli.md](contracts/ingestion.cli.md): flags, seleção exclusiva, scripts de build, formato de saída, códigos e lifecycle/UI.
- [quickstart.md](quickstart.md): roteiro de validação, pré-requisitos, comandos, resultados esperados e evidências ainda pendentes.

### Estratégia de verificação

| Camada | Prova necessária | Requisitos |
| --- | --- | --- |
| Schemas/env | Defaults/limites, saída por ação, soma por lote, stripping de identidade; env reduzido não exige Gemini; prova real Zod/Genkit sem rede | FR-018/FR-021/FR-023 |
| Embeddings | Batch vazio, fronteiras de grupos, ordem, duas finalidades, extração SDK, L2, dimensão/cardinalidade/norma/NaN inválidos | FR-011/FR-012 |
| Chunker | Hierarquia/saltos, introdução, níveis4+, fences/EOF, parágrafos e unidades gigantes, CRLF, hash/contexto/índices | FR-004–FR-007 |
| Serviço | Skip zero API, diff2/1, metadados sem geração, força, ignorados, vazio, erro/retomada e contadores | FR-001/FR-003/FR-008–FR-010/FR-014/FR-015 |
| PostgreSQL | Rollback depois de DELETE/antes de último INSERT, publicação concorrente em registro novo/existente, guarda de proprietário, diagnóstico e cascade | FR-002/FR-013–FR-016 |
| HTTP | JWT real/two owners, token MCP recusado, POST200, entradas400, falha individual200, global503, left join/ordem/no-store | FR-018–FR-020 |
| Runtime | Mesmo flow, CLI compilado/DI real, usuário válido, flags/exit/finally; sinais e sentinel de listeners em subprocessos | FR-017/FR-022/FR-024 |
| Externo | R2/PostgreSQL/Gemini reais, --all, repetição, edição de um parágrafo, force, HTTP e trace locais | FR-025 e SC-001–SC-009 |
| Qualidade | Instalação/builds, suítes anteriores+novas executadas, lint/format centralizados com código0 | FR-026 |

Manter `test:unit` executando explicitamente os novos .spec.js, não apenas compilando. Integração usa banco temporário/migrações existentes e fakes de rede; fixture fake de IA inclui tokens/lifecycle necessários, preservando o flow real. Nenhum teste automatizado chama Gemini/R2 reais por padrão.

### Reavaliação após desenho

Após a emenda constitucional 2.0.0 e o alinhamento de 2026-12-06, todos os gates estão PASS conforme tabela; o PASS anterior do princípio IV sob 1.3.0 foi corrigido. Na fase original de planejamento não foram criados fontes de aplicação, dependências, migrations ou tasks. Os riscos conhecidos possuem tratamento definido: compatibilidade de tipos por alias, metadata por build, encerramento por loader/lifecycle, concorrência por upsert e falhas por rollback/diagnóstico. Ausência de SLO novo e execução externa pendente permanecem limites explícitos, não aceites concluídos.

Validação dos artefatos: os sete schemas do OpenAPI compilaram em AJV2020 com formatos; os oito exemplos passaram, incluindo invariantes de contadores e chaves distintas no lote. Referências locais, ordem das seções, ausência de placeholders e whitespace foram verificados. `.specify/extensions.yml` ausente nas verificações de pré e pós-execução; nenhum hook registrado para despachar. A feature ativa continua004 e a branch Git permanece `feat/r2`.
