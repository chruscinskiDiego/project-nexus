# Implementation Plan: Spec 01 — Fundação & Banco de Dados

**Branch**: `main` (preservada) | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-fundacao-banco-dados/spec.md`.

**Feature ID**: `001-fundacao-banco-dados`. O setup resolveu esse identificador como BRANCH;
a branch Git real verificada é main. Nenhuma branch foi criada ou alterada neste comando.

**Status**: implementação e aceite concluídos em 2026-12-01; 41/41 tarefas.
Evidências em [validation.md](validation.md).

## Summary

Entregar a fundação local reproduzível do Nexus: npm Workspaces com backend e pacote
compartilhado, PostgreSQL 17/pgvector 0.8+, seis tabelas e índices via Drizzle, conexão global
NestJS e GET /health com diagnóstico real. O schema inclui estruturas de fases futuras,
mas nenhum comportamento de autenticação, storage, ingestão, MCP, eventos ou frontend.

A abordagem usa Nest 11/TypeScript 5.9 em CommonJS, build explícito do shared em prehooks,
validação Zod centralizada, extensão vector no primeiro SQL versionado e pool único com
encerramento aguardado. Decisões e alternativas estão em [research.md](research.md).

## Technical Context

**Language/Version**: Node 24.22.3 LTS; npm 11.13.0; TypeScript 5.9.3;
CommonJS nos workspaces, module/moduleResolution Node16; modo strict e metadata de decorators.

**Primary Dependencies**: Nest common/core/platform-express11.2.12, config4.0.4, CLI 11.0.24,
Drizzle ORM0.45.4, Kit 0.31.11, pg8.23.1, Zod4.6.7, rxjs7.8.2 e reflect-metadata0.2.2.
`@nestjs/testing` acompanha a versão do core; tipos Node/pg compatíveis. tsx4.23.15 permanece
ferramenta de scripts, sem executar runtime Nest que dependa de metadata. Resoluções exatas
entram no lockfile; o build confirmará a compatibilidade na implementação.

**Storage**: PostgreSQL 17 em `pgvector/pgvector:pg17`, pgvector>=0.8.0, volume nexus_pgdata.
R2 permanece fonte documental futura; não é integrado nesta spec. Schema público com seis
tabelas; journal de migrations em schema interno do Drizzle.

**Testing**: test runner nativo do Node executando TypeScript previamente compilado;
Nest TestingModule; HTTP em memória nas unidades e fetch nativo na integração; integração contra banco PostgreSQL real e descartável,
provisionado pelo harness com o histórico Drizzle. Sem banco em memória ou modelo de IA.

**Target Platform**: desenvolvimento macOS/Linux com Node 24 e Docker Compose v2;
PostgreSQL em container Linux; referência local Docker 28.4.0/Compose 2.39.2. Deploy e imagem da API não integram esta etapa.

**Project Type**: monorepo npm com serviço HTTP NestJS e biblioteca compartilhada;
apps/web é apenas reservado.

**Performance Goals**: nenhuma meta de throughput ou capacidade concorrente foi imposta.
Health deve observar a dependência em cada requisição, sem ficar indefinidamente pendente.
Limites iniciais: conexão 2s, consulta 2s, statement_timeout 2s, pool max 10; não são SLA de 2s
para a soma das operações. Validação manual usa orçamento externo de10s por health em falha.

**Constraints**: nenhuma fonte de verdade documental no banco; sem FTS, Redis, Turborepo,
Prisma, TypeORM, credenciais externas ou endpoints de dados de usuários. Preservar schema,
nomes e comandos fornecidos, especialmente status indexed, dimensão 768 e HNSW m=16/ef_construction=64.

**Scale/Scope**: duas unidades de build, seis tabelas centrais, um endpoint GET /health,
zero fluxos de login/ingestão/MCP e zero telas. Validar em instalação limpa e reconexão/reinício.

## Constitution Check

*GATE: avaliação inicial antes da pesquisa e reavaliação após o design da Fase 1.*

PASS abaixo significa conformidade do desenho, não implementação concluída.

| Gate constitucional | Evidência do desenho | Inicial | Pós-design |
| --- | --- | --- | --- |
| I — storage desacoplado | documents contém r2_key único; não há cliente R2 nem cópia de arquivos no PostgreSQL/Git. | PASS | PASS |
| II — busca vetorial pura | Apenas vector(768), HNSW por cosseno e filtros/indexação relacional. Nenhuma busca é executada; SET LOCAL iterative_scan fica na spec de busca. | PASS | PASS |
| III — isolamento | Proprietário/ambiente e relações do modelo preservados; única rota consulta metadados de saúde, sem leitura/escrita de dados de usuários. Guards e autorização não são antecipados. | PASS | PASS |
| IV — hashes e atomicidade | content_hash/chunk_hash persistidos; não existe ingestão ou geração de embeddings nesta fase. | PASS | PASS |
| V — Zod e tipos | Schemas env/health centralizados em shared; adapter da API não duplica definição; builds strict com fronteiras de pacote. | PASS | PASS |
| VI — entrega incremental | Só fundação, seis tabelas expressamente autorizadas, DatabaseModule e health. Sem seed de negócio, MCP, eventos ou UI. | PASS | PASS |
| Stack obrigatória | npm, Nest Express, PostgreSQL 17/pgvector, Drizzle; extensão na primeira migration; pool encerrado via OnApplicationShutdown. | PASS | PASS |
| Definition of Done | Instalação raiz, Compose, exemplo env, migrations em base vazia, verificação por camada, build e evidências no quickstart. | PASS | PASS |

Os limites das FKs e da unicidade foram registrados em [data-model.md](data-model.md).
Não se afirma que o schema isoladamente implementa autorização ou imutabilidade de identidade.
Revisão posterior deve impedir que esses acessos surjam antes das validações correspondentes.
Nenhuma violação ou emenda constitucional é necessária.

## Project Structure

### Documentation (this feature)

```text
specs/001-fundacao-banco-dados/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/
│   └── requirements.md
└── contracts/
    ├── health.openapi.yaml
    └── local-development.md
```

`tasks.md` será produzido por `$speckit-tasks`; não é criado neste planejamento.

### Source Code (repository root)

Estrutura planejada para implementação; estes arquivos não são criados pelo comando plan.

```text
apps/
├── api/
│   ├── drizzle/
│   │   ├── 0000_<nome-gerado>.sql
│   │   └── meta/
│   ├── src/
│   │   ├── config/env.schema.ts
│   │   ├── database/
│   │   │   ├── database.module.ts
│   │   │   ├── database.provider.ts
│   │   │   └── schema.ts
│   │   ├── health/
│   │   │   ├── health.module.ts
│   │   │   ├── health.controller.ts
│   │   │   └── health.service.ts
│   │   ├── app.module.ts
│   │   └── main.ts
│   ├── test/
│   │   ├── unit/              # ambiente, versões e health controlado
│   │   ├── integration/       # migrations, constraints, health e shutdown reais
│   │   └── support/           # criação/remoção de banco descartável e fixtures
│   ├── drizzle.config.ts
│   ├── nest-cli.json
│   ├── package.json
│   ├── tsconfig.json
│   ├── tsconfig.build.json
│   └── tsconfig.test.json
└── web/
    └── .gitkeep               # reserva; não é um workspace funcional
packages/
└── shared/
    ├── src/
    │   ├── constants.ts
    │   ├── env.schema.ts
    │   ├── health.schema.ts
    │   ├── node.ts            # entrypoint Node separado, caminho/carregamento env
    │   └── index.ts           # exports portáveis
    ├── package.json
    └── tsconfig.json
.env.example
docker-compose.yml
package.json
package-lock.json
tsconfig.base.json
.nvmrc
.gitignore
README.md
```

**Structure Decision**: manter os dois workspaces solicitados. shared distribui dist com
JS/declarations e exports tipados para raiz e subpath Node. API usa CLI 11/tsc e prehooks
para construir shared antes de build, desenvolvimento, ferramentas de banco e testes.
Não se depende da ordenação de apps/* antes de packages/* no npm.

### Fluxo técnico de implementação

1. **Fronteiras e contratos:** criar manifests, lockfile, configurações strict e exports de
   shared. Implementar constantes de domínio e schemas Zod de ambiente e respostas de health.
   `src/node.ts` resolve `.env` raiz por caminho absoluto relativo ao próprio pacote;
   não possui efeitos colaterais ao importar e não entra no index portável.
2. **Configuração e infraestrutura:** API adapta schema via ConfigModule.validate;
   Drizzle carrega o mesmo `.env` por Node e valida projeção de banco. Ambiente do processo
   prevalece, incluindo URL explícita de bancos de teste. Compose mantém defaults, volume
   e healthcheck pedidos; DATABASE_URL obrigatória nunca ganha fallback silencioso.
3. **Schema e migration:** modelar exatamente [data-model.md](data-model.md), gerar com
   Drizzle Kit e acrescentar CREATE EXTENSION no primeiro SQL antes de usar vector.
   SQL/journal/snapshots são entregues juntos. A geração inicial é revisada uma vez;
   o operador só executa migrate. Não automatizar por push ou init script Docker.
4. **DI e ciclo de vida:** criar token PG_POOL e provider singleton configurado com URL,
   application_name nexus-api e limites definidos; factory DRIZZLE_DB deriva desse pool.
   DatabaseModule global exporta o adaptador tipado e aguarda pool.end no shutdown.
   Bootstrap registra hooks SIGINT/SIGTERM; evento ocioso pool.error tem tratamento sanitizado.
5. **Health:** controller GET /health chama serviço sem cache; serviço executa SELECT1 e
   consulta pg_extension a cada chamada pelo adaptador real. Traduz erros para os três
   motivos controlados do contrato; compara versão numericamente e nunca revela erro bruto.
   O bootstrap não exige banco acessível para que indisponibilidade possa retornar 503.
6. **Verificação:** compilar testes com metadata, executar unidades e integração em banco
   efêmero próprio. Rejeições SQL usam SAVEPOINT ou transações independentes. Confirmar
   migrations, exclusões, health e pool fechado; documentar validação manual de volume/reinício.

### Validação por camada e rastreabilidade

| Camada | Requisitos / cenários | Evidência planejada |
| --- | --- | --- |
| Instalação/configuração | FR-001–FR-007, US1, SC-001 | npm install/npm ls; prehooks em instalação limpa; validação Zod e precedência; Compose healthy. |
| Schema/migrations | FR-008–FR-010, US2.1–US2.4, SC-002/SC-003 | Kit generate sem diff extra; migrate duas vezes; catálogo em base vazia com extensão primeiro. |
| Integridade | FR-011–FR-015, US2.5–US2.8, SC-002 | UNIQUE/CHECK/FK reais, dimensão 768, GIN/HNSW, cascatas e auditoria SET NULL. |
| Pool/health | FR-016–FR-019, US3.1–US3.4, SC-004/SC-006 | HTTP real e doubles de versão; indisponibilidade com timeout; app.close e sinais em processo filho. |
| Persistência | US1.3, SC-005 | Reconexão automatizada e comparação de registros após reinício real do container sem remover volume. |
| Build/escopo | FR-020–FR-022, US3.5, SC-007 | Build raiz sem passo manual de shared; nenhum serviço externo exigido ou rota de fases futuras. |

A suíte de integração cria banco `nexus_test_<sufixo>` usando a conexão administrativa local,
passa sua URL explicitamente às migrations e conexões, fecha os pools e só remove o nome que
o próprio harness gerou. Não usa banco de trabalho ou docker compose down -v. O caso de extensão
ausente ocorre antes da migration nessa base; versões incompatíveis/ilegíveis são controladas
em unidade. Processos Nest sob teste recebem encerramento para verificar o ciclo de vida real.

Comandos e resultados esperados estão em [quickstart.md](quickstart.md). A evidência de
persistência por volume exige reinício real; reconectar ao banco não é evidência suficiente.

### Resultado da Fase 0 e da Fase 1

Pesquisa R1–R8 consolidada, modelo completo e contratos HTTP/local definidos. As decisões
não introduzem comportamentos das Specs 02–07. Gates reavaliados como PASS após os artefatos.
Nenhum esclarecimento pendente. A decomposição e execução deste desenho foram concluídas;
o registro final de aceite está em [validation.md](validation.md).

## Complexity Tracking

Nenhuma violação constitucional identificada. Não há exceções a justificar.
