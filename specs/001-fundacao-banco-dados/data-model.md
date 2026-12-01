# Modelo de dados — Spec 01

**Fonte**: [spec.md](spec.md), FR-008–FR-015.
**Persistência**: PostgreSQL 17 + pgvector 0.8+, schema Drizzle declarativo.
**Escopo**: seis tabelas de domínio; o controle interno de migrations do Drizzle não é uma sétima entidade.

## Convenções

- Todas as tabelas têm `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`.
- Campos marcados “sim” na coluna Nulo aceitam NULL. Os demais são NOT NULL.
- Instantes usam `timestamp with time zone`; datas documentais usam `date`.
- `created_at` tem padrão `now()` em todas as tabelas. `updated_at` existe apenas em
  usuários/documentos, com padrão `now()` sem trigger ou atualização automática nesta etapa.
- Nomes TypeScript usam camelCase e nomes SQL usam snake_case, conforme o schema fornecido.
- Vetores e hashes são persistidos; cálculo de embeddings e hashes não é implementado aqui.

## users

Identidade proprietária de documentos e tokens. OAuth será implementado na Spec 02.

| Campo | Tipo | Nulo | Padrão / regra |
| --- | --- | --- | --- |
| id | uuid | não | Chave primária gerada. |
| google_id | text | não | Único; identidade imutável como contrato de negócio. |
| email | text | não | Único. |
| name | text | sim | Sem padrão. |
| avatar_url | text | sim | Sem padrão. |
| is_active | boolean | não | true. |
| last_login_at | timestamptz | sim | Sem padrão. |
| created_at | timestamptz | não | now(). |
| updated_at | timestamptz | não | now(). |

Relações: um usuário possui vários documentos e tokens. Sua exclusão aplica CASCADE nesses
registros e SET NULL em auditorias. A unicidade de email é a comparação normal de `text`,
sem regra adicional de normalização ou extensão case-insensitive nesta spec.

## documents

Espelho lógico futuro do R2; nenhuma operação de storage é implementada nesta fase.

| Campo | Tipo | Nulo | Padrão / regra |
| --- | --- | --- | --- |
| id | uuid | não | Chave primária gerada. |
| user_id | uuid | não | FK users.id, ON DELETE CASCADE. |
| r2_key | text | não | Único globalmente; convenção futura inclui user_id. |
| title | text | não | Sem padrão. |
| content_hash | text | não | SHA-256 por contrato; sem CHECK adicional de formato. |
| environment | text | não | Ambiente do documento. |
| project | text | sim | Sem padrão. |
| doc_type | text | não | note. |
| mime_type | text | não | text/markdown. |
| doc_date | date | sim | Sem padrão. |
| metadata | jsonb | não | Objeto vazio. |
| status | text | não | indexed; CHECK em pending/indexed/failed. |
| error_message | text | sim | Sem padrão. |
| created_at | timestamptz | não | now(). |
| updated_at | timestamptz | não | now(). |

Índices:

- `idx_documents_filters`: B-tree em `(user_id, environment, project, doc_type)`.
- `idx_documents_date`: B-tree em `(user_id, doc_date)`.
- `idx_documents_metadata`: GIN em `metadata`.
- Unicidade de `r2_key`, além da chave primária.

Restrição `chk_documents_status`: somente `pending`, `indexed`, `failed`.
Não há máquina de estados em execução nesta etapa; as transições serão definidas na Spec 04.
O padrão `indexed` é preservado por exigência da spec, não significa que haja ingestão ativa.

## document_chunks

Blocos de documentos; nenhum parser, chunker ou modelo de embeddings é executado aqui.

| Campo | Tipo | Nulo | Padrão / regra |
| --- | --- | --- | --- |
| id | uuid | não | Chave primária gerada. |
| document_id | uuid | não | FK documents.id, ON DELETE CASCADE. |
| chunk_index | integer | não | Posição no documento. |
| heading_path | text | sim | Caminho de cabeçalhos. |
| content | text | não | Conteúdo do bloco. |
| chunk_hash | text | não | SHA-256 por contrato; não é único globalmente. |
| token_count | integer | sim | Sem padrão. |
| embedding | vector(768) | não | Dimensão obrigatória. |
| created_at | timestamptz | não | now(). |

Índices e restrições:

- `uq_chunks_doc_index`: UNIQUE `(document_id, chunk_index)`.
- `idx_chunks_doc_hash`: B-tree `(document_id, chunk_hash)`, sem unicidade.
- `idx_chunks_embedding_hnsw`: HNSW `(embedding vector_cosine_ops)`
  com `m = 16`, `ef_construction = 64`.

Posições iguais em documentos diferentes são permitidas. Chunks diferentes podem ter o mesmo
hash. Não acrescentar CHECK de positividade de contagem ou posição ao schema fornecido.
Nos testes vetoriais, usar vetor sintético não nulo; não executar chamadas a modelo externo.

## document_links

Arestas direcionadas; nenhuma descoberta automática de relações nesta etapa.

| Campo | Tipo | Nulo | Padrão / regra |
| --- | --- | --- | --- |
| id | uuid | não | Chave primária gerada. |
| source_document_id | uuid | não | FK documents.id, ON DELETE CASCADE. |
| target_document_id | uuid | não | FK documents.id, ON DELETE CASCADE. |
| link_type | text | não | CHECK em explicit/semantic/entity. |
| weight | real | não | 1.0. |
| created_at | timestamptz | não | now(). |

Índices e restrições:

- `uq_links_source_target_type`: UNIQUE `(source_document_id, target_document_id, link_type)`.
- `idx_links_source`: B-tree `(source_document_id)`.
- `idx_links_target`: B-tree `(target_document_id)`.
- `chk_links_type`: somente `explicit`, `semantic`, `entity`.
- `chk_links_no_self`: `source_document_id <> target_document_id`.

Excluir um documento elimina arestas de entrada e de saída. A→B não é automaticamente B→A.
A faixa de `weight` não recebe CHECK novo nesta spec.

## mcp_tokens

Estrutura para futura autenticação por máquina; nenhum token real é emitido nesta spec.

| Campo | Tipo | Nulo | Padrão / regra |
| --- | --- | --- | --- |
| id | uuid | não | Chave primária gerada. |
| user_id | uuid | não | FK users.id, ON DELETE CASCADE. |
| name | text | não | Nome da máquina/token. |
| token_prefix | text | não | Prefixo identificável. |
| token_hash | text | não | SHA-256 único; sem token em texto puro. |
| allowed_environments | text[] | não | Sem padrão. |
| permissions | text[] | não | ARRAY['read', 'write']::text[]. |
| is_active | boolean | não | true. |
| expires_at | timestamptz | sim | NULL representa ausência de expiração. |
| last_used_at | timestamptz | sim | Sem padrão. |
| created_at | timestamptz | não | now(). |

`idx_mcp_tokens_user`: B-tree `(user_id)`; unicidade de `token_hash`.
A lista de ambientes pode ser vazia no schema; a autorização futura deve negar qualquer
ambiente não permitido. Não há autenticação, revogação ou transição de estado implementada.

## mcp_audit_logs

Estrutura de registros futuros; nenhuma chamada MCP existe nesta etapa.

| Campo | Tipo | Nulo | Padrão / regra |
| --- | --- | --- | --- |
| id | uuid | não | Chave primária gerada. |
| user_id | uuid | sim | FK users.id, ON DELETE SET NULL. |
| token_id | uuid | sim | FK mcp_tokens.id, ON DELETE SET NULL. |
| tool_name | text | não | Sem padrão. |
| payload | jsonb | sim | Objeto por contrato TypeScript. |
| latency_ms | integer | sim | Sem padrão. |
| created_at | timestamptz | não | now(). |

`idx_audit_user_created`: B-tree `(user_id, created_at)`.
Excluir somente um token preserva o user_id da auditoria e anula token_id. Excluir um usuário
anula user_id e, por cascata dos tokens desse usuário, anula as referências correspondentes.

## Contratos compartilhados e limites de validação

`packages/shared` exporta constantes para doc_type, status, link_type e permissions:

| Constante de domínio | Valores |
| --- | --- |
| DocType | daily-log, architecture, meeting, snippet, reference, note. |
| DocumentStatus | pending, indexed, failed. |
| LinkType | explicit, semantic, entity. |
| McpPermission | read, write. |

Usar essas fontes para inferência TypeScript do schema sem duplicar listas.
A inferência `text({enum: ...})` não valida dados inseridos diretamente no banco;
somente status e link_type possuem os CHECKs explicitamente solicitados.
JSONB tipado como objeto não adiciona validação de formato no PostgreSQL.

`google_id` imutável e proibição de vínculos entre proprietários/escopos não são garantidas
apenas por UNIQUE/FK. Nesta fundação não há operação pública de dados. As camadas futuras
precisam validar esses invariantes antes de criar seus acessos; não se introduz RLS,
triggers ou novas tabelas antecipadamente. Os testes de integridade usam acesso administrativo
local e dados sintéticos em banco descartável, nunca credenciais MCP.

## Estratégia de migrations e validação

1. Declarar o schema completo no Drizzle e gerar o SQL com Kit 0.31.11.
2. Acrescentar a extensão antes do primeiro uso de vector no primeiro SQL gerado,
   preservando os separadores do Kit. Entregar o SQL e os metadados juntos.
3. Aplicar por `drizzle-kit migrate` em banco vazio; reaplicar para provar idempotência
   do histórico, sem reexecutar DDL já registrado.
4. Conferir catálogos de colunas, FKs, CHECKs, UNIQUEs, GIN e HNSW. O schema interno de
   migrations é permitido; as seis entidades acima são as tabelas do domínio público.
5. Testar valores inválidos e exclusões com transações isoladas ou SAVEPOINT e rollback.
   Não exigir que o planner use HNSW em uma tabela pequena.

Sem índices FTS, pg_trgm, tsvector, RRF, tabelas extras de domínio ou jobs de grafo.
