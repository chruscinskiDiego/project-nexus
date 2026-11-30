<!--
Sync Impact Report — material temporário para revisão; remover antes do commit.
Versão: scaffold sem versão → 1.0.0 (ratificação inicial).
Princípios definidos em substituição aos placeholders:
- PRINCIPLE_1_NAME → I. Armazenamento desacoplado da indexação
- PRINCIPLE_2_NAME → II. Busca vetorial pura com pré-filtragem relacional
- PRINCIPLE_3_NAME → III. Isolamento estrito por usuário e escopo
- PRINCIPLE_4_NAME → IV. Idempotência e anti-loop por hash
- PRINCIPLE_5_NAME → V. Tipagem ponta a ponta com Zod
- Novo princípio: VI. Entrega incremental por camadas de dependência
Seções preenchidas/adicionadas:
- Propósito, fronteiras e restrições técnicas
- Fluxo SDD, critérios de qualidade e roadmap
- Governance: emendas, versionamento e revisão de conformidade
Seções removidas: nenhuma seção normativa; apenas exemplos do scaffold.
Templates e comandos dependentes: inalterados; consultam a constituição em runtime.
TODOs ou placeholders adiados: nenhum.
-->

# Nexus Constitution

## Core Principles

### I. Armazenamento desacoplado da indexação

O Cloudflare R2 DEVE ser a fonte única da verdade para arquivos Markdown, PDFs, imagens e
áudios. O PostgreSQL DEVE funcionar como espelho lógico indexado, com `r2_key` como referência
única ao objeto. Git e GitHub NÃO DEVEM ser utilizados como armazenamento de binários ou
arquivos pesados. A separação mantém a persistência dos arquivos independente da indexação.

### II. Busca vetorial pura com pré-filtragem relacional

A recuperação de memória DEVE utilizar exclusivamente similaridade de cosseno com pgvector,
índice HNSW e filtros relacionais de usuário, status e ambiente. Toda consulta vetorial com
esses filtros DEVE usar transação e `SET LOCAL hnsw.iterative_scan = strict_order;`.
`pg_trgm`, `tsvector`, índices de Full-Text Search e fusão por RRF NÃO DEVEM integrar a
arquitetura atual. A busca DEVE cumprir os filtros, o corte de similaridade e o limite
definidos nesta constituição.

### III. Isolamento estrito por usuário e escopo

Nenhum dado de usuário DEVE ser lido ou gravado sem validação explícita de `user_id`.
No acesso MCP, a autorização DEVE validar também os ambientes de `allowed_environments`
e as permissões do token. Esse isolamento DEVE alcançar documentos, chunks, vínculos,
storage e ferramentas MCP. Autenticação do Control Plane e autenticação MCP DEVEM usar
guards separados. O Bearer Token completo DEVE ser exibido somente uma vez, na criação,
e NUNCA persistido em texto puro no banco.

### IV. Idempotência e anti-loop por hash

Toda ingestão DEVE verificar `content_hash`, calculado com SHA-256 do documento, e
`chunk_hash`, calculado com SHA-256 de cada chunk, antes de gerar embeddings. Apenas chunks
novos ou alterados DEVEM ser enviados em lote ao modelo. Conteúdo inalterado NÃO DEVE gerar
embeddings duplicados. A mesma verificação DEVE impedir loops entre escrita via MCP e
eventos do R2. A persistência de documentos e chunks DEVE ser atômica.

### V. Tipagem ponta a ponta com Zod

Variáveis de ambiente, frontmatter YAML, fluxos de IA e contratos entre `apps/api` e
`apps/web` DEVEM utilizar schemas Zod centralizados em `packages/shared`. O código DEVE
utilizar TypeScript em modo estrito. O build dos workspaces afetados DEVE concluir sem
erros ou warnings de tipagem, mantendo contratos verificáveis entre as camadas.

### VI. Entrega incremental por camadas de dependência

As especificações DEVEM seguir a ordem oficial 01–07. Cada spec DEVE limitar código e schema
ao escopo previsto para ela. A criação das seis tabelas centrais e do HNSW na Spec 01 é
expressamente parte da fundação; isso NÃO autoriza antecipar os comportamentos das specs
posteriores. O marco prioritário DEVE ser o servidor MCP funcional conectado ao harness,
concluído na Spec 05, antes da automação por eventos e da interface web.

## Propósito, fronteiras e restrições técnicas

### Propósito e fronteiras do sistema

O Nexus é um servidor MCP (Model Context Protocol) remoto que opera como segundo cérebro
pessoal para múltiplas máquinas de trabalho com IA (harness). O sistema DEVE manter contexto
contínuo sobre projetos, registros diários e arquivos de referência, classificados por
`environment`, `project`, `doc_type` e `doc_date`.

- **Backend — `apps/api`:** servidor MCP remoto via Streamable HTTP, gestão de usuários e
  tokens, integração com Object Storage, pipeline de ingestão e embeddings e API administrativa.
- **Edição humana:** DEVE ocorrer exclusivamente no Obsidian, sincronizado pelo plugin
  Remotely Save. O frontend React NÃO DEVE recriar um editor de notas no MVP.
- **Control Plane — `apps/web`, Fase 2:** painel para gestão de tokens MCP, auditoria de
  chamadas, observabilidade da ingestão e exploração visual do grafo semântico.
- **Fora de escopo:** indexação estrutural por AST de repositórios de código-fonte bruto.
  A base DEVE permanecer focada em contexto episódico, arquitetura, registros diários e
  notas pessoais.

### Stack tecnológica obrigatória

| Camada | Padrão e restrições |
| --- | --- |
| Monorepo | npm Workspaces em `apps/*` e `packages/*`. Turborepo somente na Spec 07, se necessário. |
| Linguagem e runtime | TypeScript estrito e Node.js; compilação sem erros ou warnings de tipagem. |
| API e MCP | NestJS com `@nestjs/platform-express`; transporte MCP Streamable HTTP; `DatabaseModule` global com encerramento limpo via `OnApplicationShutdown`. |
| Banco de dados | PostgreSQL 17 e pgvector 0.8+; imagem local obrigatória `pgvector/pgvector:pg17`, com suporte a `hnsw.iterative_scan`. |
| ORM e migrations | Drizzle ORM com `drizzle-orm`, `drizzle-kit` e `pg`; Prisma e TypeORM proibidos; primeira migration DEVE garantir `CREATE EXTENSION IF NOT EXISTS vector;`. |
| Orquestração de IA | Genkit com fluxos tipados por Zod; embeddings de 768 dimensões; `gemini-embedding-001` como modelo padrão de referência. |
| Object Storage | Cloudflare R2 com `@aws-sdk/client-s3`, adotado pelo egress sem custo; arquivos pesados e binários fora de Git/GitHub. |
| Fila de debounce | pg-boss preferencial sobre o PostgreSQL existente; BullMQ permitido mediante justificativa da necessidade de Redis. |
| Control Plane — Fase 2 | Vite, React, Tailwind, shadcn/ui e TanStack Query. Grafo em Canvas/WebGL com `react-force-graph-2d` ou Sigma.js; SVG puro proibido. |

### Modelo de dados: seis tabelas centrais

As migrations da Spec 01 DEVEM estabelecer as seguintes tabelas e invariantes:

| Tabela | Campos e invariantes obrigatórios |
| --- | --- |
| `users` | Identidade Google OAuth com `google_id` imutável, `email` e `is_active`. |
| `documents` | Espelho do R2 com `user_id`, `r2_key` único, `content_hash`, `environment`, `project`, `doc_type`, `mime_type`, `doc_date`, `metadata` JSONB com índice GIN e `status` restrito a `pending`, `indexed` ou `failed`. |
| `document_chunks` | Blocos semânticos vinculados ao documento, com `heading_path`, `chunk_hash` e `embedding vector(768)`; índice HNSW com `embedding vector_cosine_ops` e `WITH (m = 16, ef_construction = 64)`. |
| `document_links` | Arestas entre documentos, com tipo `explicit`, `semantic` ou `entity`, `weight` e restrição `source_document_id <> target_document_id`. |
| `mcp_tokens` | Chaves por máquina com `token_prefix`, `token_hash` SHA-256 único, `allowed_environments`, `permissions`, `is_active` e `expires_at`. |
| `mcp_audit_logs` | Auditoria de todas as chamadas MCP com `user_id`, `token_id`, `tool_name`, `payload` e `latency_ms`. |

Exclusões de documentos DEVEM propagar aos registros dependentes por `ON DELETE CASCADE`.
Vínculos entre documentos DEVEM respeitar o isolamento de usuário e os ambientes autorizados.

### Regras de busca vetorial — `search_memory`

Toda busca DEVE aplicar simultaneamente:

- `d.user_id = $userId`;
- `d.status = 'indexed'`;
- `d.environment = ANY($allowedEnvironments)`.

A consulta DEVE executar dentro de transação com
`SET LOCAL hnsw.iterative_scan = strict_order;`. O corte mínimo padrão DEVE ser
`(1 - (c.embedding <=> $embedding)) >= 0.65`. Os resultados DEVEM ser ordenados por
similaridade de cosseno e limitados ao Top 10.

### Autenticação e autorização

- **Login web:** Google OAuth/OIDC com verificação obrigatória de `ALLOWED_EMAILS` no callback,
  impedindo cadastros não autorizados.
- **Control Plane:** `JwtAuthGuard` DEVE ser exclusivo das rotas administrativas.
- **Servidor MCP:** `McpTokenGuard` DEVE ser exclusivo do MCP e validar hash SHA-256,
  `is_active`, `expires_at`, usuário, ambientes e permissões.
- **Segredo dos tokens:** o valor completo DEVE ser apresentado uma única vez na criação;
  o banco DEVE persistir somente o hash e os metadados previstos, nunca o token em texto puro.

### Contratos de ingestão, storage e IA

- **Chaves no R2:** DEVEM seguir `{user_id}/{environment}/{project}/...`.
- **Frontmatter YAML:** toda nota Markdown DEVE suportar `environment`, `project`, `type`
  e `date`, validados por schema Zod. Os valores de `type` DEVEM ser `daily-log`,
  `architecture`, `meeting`, `snippet`, `reference` ou `note`. `type` e `date` correspondem
  a `doc_type` e `doc_date` no espelho relacional.
- **Chunking semântico:** documentos Markdown DEVEM ser divididos por cabeçalhos `#`, `##`
  e `###`, preservando `heading_path` em cada chunk. Fatiamento por número fixo de caracteres
  é proibido.
- **Diff incremental:** `content_hash` e `chunk_hash` DEVEM ser verificados antes da geração
  de embeddings; apenas chunks com hash novo ou alterado DEVEM ser enviados em lote ao modelo.
- **Atomicidade:** a atualização de `documents` e `document_chunks` DEVE ocorrer na mesma
  transação, com `BEGIN ... COMMIT`, impedindo persistência parcial.
- **Debounce:** a partir da Spec 06, eventos do R2/Obsidian DEVEM aguardar uma janela de
  30 a 60 segundos antes de disparar o pipeline de embeddings.

## Fluxo SDD, critérios de qualidade e roadmap

### Definition of Done

Uma especificação implementada somente DEVE ser considerada concluída quando atender a
todos os critérios:

1. **Aderência ao escopo:** código e schema DEVEM cumprir a spec atual, sem antecipar
   funcionalidades de specs futuras além do schema explicitamente previsto na fundação.
2. **Ambiente reprodutível:** dependências DEVEM ser resolvidas por `npm install` na raiz;
   infraestrutura local DEVE funcionar com `docker compose up -d`; variáveis DEVEM estar
   documentadas em `.env.example`.
3. **Integridade de migrations:** toda alteração de banco DEVE ser gerada por
   `drizzle-kit generate` e aplicada de forma limpa por `drizzle-kit migrate` em banco zerado.
4. **Verificabilidade isolada:** cada camada DEVE oferecer um meio independente de teste
   antes da integração final, incluindo `GET /health` com validação de pgvector na Spec 01,
   CLI/seed do primeiro usuário e token na Spec 02 e disparo manual de ingestão na Spec 04.
5. **Build limpo:** o build TypeScript dos workspaces afetados DEVE terminar sem erros ou
   warnings de tipagem.

### Ordem oficial das especificações

| Ordem | Spec | Escopo consolidado |
| --- | --- | --- |
| 01 | Fundação & Banco de Dados | Monorepo npm Workspaces, Docker Compose com `pgvector/pgvector:pg17`, Drizzle ORM, migrations das seis tabelas e HNSW, `DatabaseModule` global e `GET /health`. |
| 02 | Auth, Usuários & Tokens MCP | Google OAuth e `ALLOWED_EMAILS`, geração e revogação de `mcp_tokens`, `JwtAuthGuard`, `McpTokenGuard` e script CLI/seed do primeiro usuário e token. |
| 03 | Storage R2 & Contrato de Notas | `StorageModule` com `@aws-sdk/client-s3`, convenção de paths no R2, schema Zod do frontmatter YAML e sync inicial do Obsidian via Remotely Save. |
| 04 | Pipeline de Ingestão — Genkit | Parser Markdown/frontmatter, chunking por cabeçalhos, diff incremental por `content_hash` e `chunk_hash`, embeddings, upsert transacional e gatilho manual de depuração. |
| 05 | Servidor MCP & Tools Core | Transporte Streamable HTTP, auditoria em `mcp_audit_logs` e tools `search_memory`, `log_work` e `list_projects`. Marco do MVP utilizável conectado ao harness. |
| 06 | Sync Event-Driven & Debounce | R2 Event Notification / Worker para `POST /webhooks/ingest`, fila de debounce de 30–60 segundos e trava anti-loop por `content_hash`. |
| 07 | Control Plane React & Grafo | App Vite e React com Tailwind/shadcn/ui e TanStack Query, gestão de tokens e logs, observabilidade da ingestão, job de arestas em `document_links`, endpoint `/graph` e visualização Canvas/WebGL. |

## Governance

Esta constituição DEVE prevalecer sobre specs, planos, tarefas e decisões de implementação
incompatíveis com suas regras. Os termos DEVE, DEVEM, NÃO DEVE, NÃO DEVEM e NUNCA expressam
obrigações verificáveis. Preferências com alternativa permitida DEVEM ter a escolha
documentada no plano da spec correspondente.

Toda emenda DEVE registrar motivação, regras afetadas, impacto nas specs e necessidade de
migração ou adaptação. A proposta DEVE ser revisada e aprovada pelo responsável pelo projeto
antes da adoção. Alterações de escopo, stack ou invariantes DEVEM ser formalizadas na
constituição antes de uma implementação que delas dependa.

O versionamento DEVE seguir SemVer: MAJOR para remoção ou redefinição incompatível de
princípios ou governança; MINOR para novos princípios, seções ou ampliação material de
orientações compatíveis; PATCH para correções editoriais e esclarecimentos sem mudança
semântica. A data de ratificação original DEVE ser preservada; cada emenda DEVE atualizar
a versão e a data de última alteração em formato ISO `YYYY-MM-DD`.

Specs, planos, tarefas e revisões de código DEVEM verificar aderência a esta constituição,
incluindo isolamento, contratos, escopo da etapa e Definition of Done. Divergências DEVEM
ser corrigidas ou tratadas por emenda aprovada antes da conclusão da spec. Templates e
comandos dependentes DEVEM consultar a constituição vigente em runtime.

**Version**: 1.0.0 | **Ratified**: 2026-11-30 | **Last Amended**: 2026-11-30
