# Data Model: Spec 04 — Pipeline de Ingestão

**Date**: 2026-12-05
**Spec**: [spec.md](spec.md)
**Research**: [research.md](research.md)

## 1. Persistência existente — sem migration

Usar exclusivamente `documents` e `document_chunks` já definidas em `apps/api/src/database/schema.ts`. `users` define o proprietário. As tabelas de tokens, auditoria e links não recebem comportamentos novos.

### Documento

| Campo de domínio / coluna | Regra |
| --- | --- |
| `id` / `id` | UUID gerado pelo banco; permanece igual em reindexação. |
| `userId` / `user_id` | FK obrigatória para usuário existente; verificada em toda operação. |
| `r2Key` / `r2_key` | Chave física única global `{userId}/{relativePath}`. Inclui a pasta organizadora configurada. Não pode mudar proprietário. |
| `title` / `title` | Título efetivo do parser; obrigatório. |
| `contentHash` / `content_hash` | SHA-256 bruto retornado pelo parser na última publicação consistente. |
| `environment` / `environment` | Ambiente efetivo obrigatório. |
| `project` / `project` | Texto ou null, preservando precedência do frontmatter. |
| `docType` / `doc_type` | Tipo existente: daily-log, architecture, meeting, snippet, reference ou note. |
| `mimeType` / `mime_type` | `text/markdown`. |
| `docDate` / `doc_date` | Data PostgreSQL ou null; resumo serializa como YYYY-MM-DD/null. |
| `metadata` / `metadata` | JSONB com tags/extras já normalizados pelo parser; não repetir campos conhecidos nem redefinir a política JSON. |
| `status` / `status` | `pending`, `indexed` ou `failed`. Publicação desta spec grava indexed; erro grava failed. |
| `errorMessage` / `error_message` | Null no sucesso; motivo seguro no erro, sem payload bruto do SDK. |
| `createdAt` / `created_at` | Preservado no conflito. |
| `updatedAt` / `updated_at` | Atualizado em publicação ou registro de falha; skip não altera. |

`r2_key` já é único. Não adicionar outra unicidade `(user_id, r2_key)` nem alterar defaults do schema. O default existente `indexed` não substitui status explícito nas gravações da ingestão.

### Trecho persistido

| Campo de domínio / coluna | Regra |
| --- | --- |
| `id` / `id` | UUID novo a cada substituição; reutilizar embedding não promete reutilizar ID. |
| `documentId` / `document_id` | FK com `ON DELETE CASCADE`, ancorada em documento autorizado. |
| `chunkIndex` / `chunk_index` | Inteiro contíguo 0..N-1; unicidade já existente por documento/índice. |
| `headingPath` / `heading_path` | Texto ou null no contrato; o chunker atual atribui contexto não vazio aos trechos emitidos. |
| `content` / `content` | Conteúdo aparado nas extremidades, sem cabeçalhos estruturais, preservando interior. |
| `chunkHash` / `chunk_hash` | SHA-256 de título, hierarquia e conteúdo. Não inclui posição. |
| `tokenCount` / `token_count` | A coluna permite null, mas novos trechos desta spec sempre gravam estimativa inteira não negativa. |
| `embedding` / `embedding` | `vector(768)`, valores finitos, norma positiva e L2 normalizada; tolerância persistida `1e-5`. |
| `createdAt` / `created_at` | Data da nova inserção. |

Manter índice HNSW/cosseno e índice `(document_id, chunk_hash)` existentes. Hash não é único: duas ocorrências iguais podem ocupar índices diferentes. A consulta de reaproveitamento sempre parte do documento selecionado por usuário e chave, nunca de hash global.

## 2. Entidades transitórias

### ParsedNote

Reutilizar o contrato da Spec 03: `r2Key`, `title`, `environment`, `project`, `docType`, `docDate`, `tags`, `metadata`, `body`, `rawContent`, `contentHash`. Não persistir novamente o arquivo bruto nem `embeddingInput` em `documents`.

### DocumentChunkDraft

| Campo | Validação e origem |
| --- | --- |
| `chunkIndex` | Posição na ordem final, começando em zero. |
| `headingPath` | Pilha de cabeçalhos unida por ` > `; introdução recebe `# ${title}`. |
| `content` | Corpo não vazio da seção ou subdivisão semântica. |
| `embeddingInput` | `Título: {title}\nSeção: {headingPath ?? ''}\n\n{content}`. |
| `chunkHash` | SHA-256 UTF-8 de `${title}\n${headingPath ?? ''}\n${content.trim()}`. |
| `tokenCount` | `Math.ceil(content.length / 4)`. |

O draft pertence à camada API e não exige tabela ou schema de payload HTTP. Um draft resolvido acrescenta `embedding: number[]` e origem lógica `reused`/`embedded`, somente em memória. O mapeamento por hash não remove ocorrências repetidas.

### Tentativa e resumo do lote

Entrada: `userId`, `relativePath`, `force`. Resultado: `IngestionResult`, conforme [contrato do serviço](contracts/ingestion-service.md) e [OpenAPI](contracts/ingestion.openapi.json).

O resumo do lote satisfaz `totalFiles = results.length = indexed + skipped + ignored + failed`. Os contadores descrevem publicações completas, não consumo financeiro parcial. Traces podem registrar geração ocorrida antes de uma falha; nenhuma tabela de histórico é criada.

## 3. Estados e transições

| Estado anterior | Evento | Estado posterior e efeito |
| --- | --- | --- |
| Ausente | Nota válida e publicação completa | indexed; documento e N trechos criados juntos, inclusive N=0. |
| indexed | Mesmo hash sem força | indexed sem mutação; resultado skipped, nenhuma geração. |
| indexed | Mudança válida ou força | indexed; mesmo ID e conjunto completo substituído. |
| indexed | Falha de leitura, parse, geração ou publicação | failed; último hash/metadados/chunks consistentes preservados. |
| Ausente | Falha em caminho válido | failed; registro diagnóstico mínimo, zero trechos, se o banco permitir. |
| failed ou pending | Tentativa válida | indexed após sucesso; hash igual não permite skip. |
| failed ou pending | Nova falha | failed; diagnóstico atualizado, trechos anteriores preservados. |
| Qualquer existente próprio | Exclusão explícita por chave | Ausente; cascade remove trechos, R2 não é alterado. |
| Ausente | Exclusão explícita | Ausente; deleted=false. |
| Qualquer | Arquivo ignorado ou caminho inválido | Sem mutação. Ignorado retorna resultado; inválido é erro de entrada. |

`pending` é aceito na listagem e em dados legados, mas não é necessário gravá-lo antes de gerar embeddings. Não publicar status provisório que substitua a versão anterior.

## 4. Unidade transacional de publicação

1. Validar identidade/chave, interpretar nota, verificar hash, dividir, reaproveitar e gerar todos os vetores fora da transação.
2. Abrir `db.transaction` com o isolamento padrão READ COMMITTED.
3. Como primeira mutação, fazer upsert por `r2Key`, sem modificar proprietário e com `setWhere` pelo usuário. `returning id` vazio significa conflito e rollback.
4. O lock da linha obtido no upsert serializa publicações da mesma chave. Excluir trechos do ID retornado e inserir o conjunto completo em grupos de até 100, sem sair da transação.
5. Validar os invariantes do resultado candidato antes de encerrar o callback transacional; só então commit e retorno indexed. Se N=0, excluir anteriores e omitir INSERT vazio. Depois do commit, apenas finalizar a duração inteira não negativa e devolver o resultado já consistente, evitando classificar uma publicação concluída como falha por validação local tardia.
6. Em erro, aguardar rollback antes de tentar registrar diagnóstico em operação independente.

Isso garante conjunto consistente, inclusive sob primeira criação concorrente. Não oferece ordenação por versão remota nem uma chamada externa única entre tentativas sobrepostas. Nenhum lock distribuído, fila ou chamada externa dentro da transação.

## 5. Falhas e preenchimento mínimo

Em documento existente, o upsert de falha modifica somente `status`, `errorMessage` e `updatedAt`, com guarda de proprietário. A mesma regra vale se outro processo criou o registro depois da consulta inicial. Reconsultar ID/contagem próprios para o resultado, evitando informar zero quando já existe conjunto preservado.

Para documento novo, usar dados interpretados válidos quando disponíveis; sem interpretação completa, preencher título do nome do arquivo, ambiente inferível ou `shared` exclusivamente diagnóstico, tipo note, projeto/data nulos e metadados vazios. Hash é SHA-256 dos bytes lidos ou de texto vazio se não houve leitura. O status failed impede confundir sentinela com conteúdo indexado.

O schema de datas da Spec 03 valida formato textual e pode aceitar data que PostgreSQL recuse. O registro de falha não deve repetir um valor que provocou erro de persistência: usar `docDate=null` no fallback diagnóstico nesses casos, sem mudar o contrato do parser ou apresentar sucesso.

Caminho/usuário inválidos não produzem registro mínimo. Se a própria gravação diagnóstica falhar, a operação reporta indisponibilidade sanitizada; não fabricar ID ou afirmar que o erro foi persistido.

## 6. Diagnóstico e fronteira de autorização

`GET /ingestion/documents` usa left join e `COUNT(document_chunks.id)`, converte contagem para número e ordena por `documents.updatedAt DESC`. Datas de atualização saem em ISO UTC. Empates não exigem ordem adicional; nenhuma paginação pública é introduzida.

Não há acesso por `documentId` arbitrário fornecido pelo cliente. Documentos são selecionados por proprietário e chave; consultas/mutações de chunks reutilizam esse ID autorizado ou reforçam a relação por join/subconsulta. A chave construída permanece sob UUID mesmo quando o usuário informa um texto semelhante a UUID alheio como parte de seu caminho relativo.

A exclusão usa `DELETE documents WHERE user_id = userId AND r2_key = r2Key RETURNING id`. A cascade existente cobre dependentes, sem job de arestas ou mutação de arquivos.
