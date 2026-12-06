# Contract: Serviço de ingestão, flow e embeddings

**Scope**: Spec 04. API interna reutilizada pelas três entradas manuais; HTTP em [ingestion.openapi.json](ingestion.openapi.json), CLI em [ingestion.cli.md](ingestion.cli.md).

## Schemas e tipos compartilhados

`packages/shared/src/schemas/ingestion.schema.ts` usa somente `z` de `zod-genkit`, alias `npm:zod@3.25.76`. Reexportar pelo index portátil. Schemas de ambiente/notas/tokens existentes continuam Zod 4. Reutilizar constantes de tipos/status, sem compor instâncias Zod 4 nesta família.

| Export | Contrato |
| --- | --- |
| `syncFileRequestSchema`, `SyncFileRequest` | relativePath string trim mínimo1; force boolean opcional com default false. |
| `syncAllRequestSchema`, `SyncAllRequest` | prefix string trim opcional; force boolean opcional com default false. |
| `ingestionActionSchema`, `IngestionAction` | indexed, skipped, ignored, failed. |
| `ingestionResultSchema`, `IngestionResult` | Campos e invariantes abaixo. |
| `syncAllResultSchema`, `SyncAllResult` | Cinco contadores inteiros não negativos e results; total igual ao comprimento e soma por ação. |
| `indexedDocumentSummarySchema`, `IndexedDocumentSummary` | UUID, chave, título, ambiente, projeto/null, docType, docDate/null, status, errorMessage/null, chunkCount e updatedAt ISO. |
| `indexedDocumentListSchema` | Array do resumo; [] é válido. |
| `ingestDocumentInputSchema`, `IngestDocumentInput` | userId UUID, relativePath string trim mínimo1, force boolean opcional/default false. |

Os request schemas seguem comportamento padrão de objeto Zod: chaves desconhecidas são removidas, incluindo `userId` recebido via HTTP. Toda leitura de identidade autorizada vem de CurrentUser. O flow valida o usuário explícito passado pelo serviço/operador local. Validação de caminho usa a implementação existente de storage depois do schema.

`ingestionResultSchema` possui `r2Key: string`, `documentId: UUID|null`, `action`, `reason?: string`, `totalChunks`, `reusedChunks`, `embeddedChunks`, `durationMs` inteiros não negativos. Refinamentos validam as regras por ação; resumo do lote também verifica classificação dos resultados e a soma. Nenhuma nova propriedade obrigatória é adicionada ao resultado fornecido pelo usuário.

| Ação | documentId | Contadores e reason |
| --- | --- | --- |
| indexed | UUID persistido | total = reused + embedded; todos zero em nota vazia; reason pode estar ausente. |
| skipped | UUID existente | reason=content_hash_unchanged; total é quantidade atual, reused=embedded=0. |
| ignored | null | total=reused=embedded=0; motivo estável obrigatório no resultado produzido. |
| failed | UUID diagnóstico ou null | total é conjunto anterior preservado, reused=embedded=0; motivo seguro obrigatório. Erro ao persistir diagnóstico gera falha de infraestrutura, não ID fictício. |

Motivos de ignorado: `non-markdown-file` para extensão não Markdown ou anexo; `ignored-storage-key` para ocultos/temporários/conflitos; `outside-vault-root` para objeto válido fora da árvore lógica configurada. O storage já omite os primeiros em suas listagens, mas disparo individual ainda deve tratá-los.

Erros operacionais são sanitizados na fronteira: categorias de leitura, frontmatter, geração, resposta vetorial e persistência, sem copiar indiscriminadamente `.message`, URLs assinadas, headers, chave API ou payload bruto de SDK para resultado/log/trace. Erros já seguros do parser podem manter código e caminhos de campo.

## IngestionService

| Método | Comportamento |
| --- | --- |
| `ingestFile(userId, relativePath, force=false): Promise<IngestionResult>` | Valida entrada e aciona o flow registrado; fluxo executa pipeline privado uma vez. |
| `syncAllForUser(userId, prefix?, force=false): Promise<SyncAllResult>` | Valida identidade/prefixo; lista todas as páginas do usuário; processa objetos sequencialmente e contabiliza cada ação. |
| `listDocumentsForUser(userId): Promise<IndexedDocumentSummary[]>` | Consulta somente documentos próprios, com zero chunks incluído e ordem por atualização decrescente. |
| `deleteDocumentByKey(userId, relativePath): Promise<{deleted:boolean}>` | Constrói chave validada, exclui por usuário/chave e retorna existência; cascade sem exclusão R2. |

Pipeline privado: validar caminho/elegibilidade; localizar documento próprio; baixar texto; interpretar; skip; chunker; carregar chunks do documento autorizado; diff; gerar pendentes; publicar atomicamente. `force = true` evita tanto skip quanto reaproveitamento somente em manutenção manual explícita, com registro no trace, conforme o princípio IV da constituição 2.0.0. A opção permanece false por padrão e não pode ser habilitada implicitamente nem por eventos automáticos. Documento failed/pending nunca é skipped só por hash.

`syncAllForUser` chama a mesma entrada individual para resultados uniformes; ignorados param no filtro antes de leitura/parsing. Uma falha individual com diagnóstico válido não interrompe o lote. Falha global de listagem ou indisponibilidade que impeça diagnóstico encerra a operação com erro, sem lote vazio de sucesso. Se resultados já foram concluídos, o erro interno carrega essa lista como `partialResults` segura para o CLI; o controller devolve somente o erro sanitizado503, sem apresentar lote parcial como concluído.

## Flow e providers Nest

`createIngestDocumentFlow(ai, handler)` define `ingestDocument`, com `ingestDocumentInputSchema` e `ingestionResultSchema`. IngestionService cria uma única instância, usando handler para método privado. O método público chama a função retornada. Não registrar o flow a cada requisição nem fazer handler voltar a chamar ingestFile.

`GENKIT_AI` é singleton por contexto Nest, criado por factory assíncrona. `GENKIT_EMBEDDER` é a referência `googleAI.embedder(model)` construída no mesmo arquivo de provider após a inicialização; `EmbeddingService` injeta os dois tokens e configuração.

Imports de valor de Genkit/plugin ficam somente no loader do provider. O loader mantém promise memoizada por módulo: inspeciona listeners antes do primeiro import, remove apenas o handler SDK identificado conforme R11 e preserva todos os anteriores. Lifecycle separado `OnApplicationShutdown` chama `ai.stopServers()`. Recriar contextos em testes não repete a remoção de listeners. Formato inesperado de handlers faz bootstrap falhar sem apagar callbacks desconhecidos.

## EmbeddingService

| Método | Contrato |
| --- | --- |
| `embedDocuments(texts: string[]): Promise<number[][]>` | [] sem SDK se vazio; grupos até batchSize, sequenciais; tarefa RETRIEVAL_DOCUMENT e dimensão768; retorna um vetor por texto na mesma ordem. |
| `embedQuery(query: string): Promise<number[]>` | Uma entrada; tarefa RETRIEVAL_QUERY e dimensão768; exige exatamente um embedding. |

Na versão selecionada, `embedMany` retorna objetos[]; usar `.embedding` de cada item. `embed` também retorna objetos[], com exatamente um item para consulta. Validar cardinalidade antes de associar drafts/vetores. Não retornar objetos do SDK ao chamador.

Cada vetor precisa de 768 valores finitos, norma finita positiva e normalização L2. Rejeitar respostas vazias/divergentes; não completar com zeros nem cortar localmente. Validar vetores reaproveitados antes da publicação, sem nova chamada externa quando forem válidos. A normalização não cria um modelo ou finalidade nova.

Um grupo lógico de `embedMany` pode disparar múltiplos HTTPs concorrentes no plugin. O tamanho configurado limita fan-out, sem substituir quota/rate limit do fornecedor. Falha externa aborta a publicação inteira; retry/fila não faz parte deste contrato.

## MarkdownChunkerService

`chunkMarkdown(title, body): DocumentChunkDraft[]` é síncrono, determinístico e sem rede/banco. Regras completas em [data-model.md](../data-model.md) e spec. Scanner por offsets preserva interior/EOL; cabeçalhos canônicos de níveis1–3 formam headingPath. Parágrafos e cercas são unidades indivisíveis, com excesso de alvo permitido para unidade gigante. Índices começam em zero e não integram o hash.

## Prova de compatibilidade e fronteiras

Antes da integração externa: compilar os schemas finais com Genkit real, validar rejeição de entrada inválida e inspecionar reflection usando handler fake; testar extração dos retornos e lifecycle em processo filho. Não usar casts para esconder incompatibilidade Zod nem mockar toda a interface Genkit no único teste que deveria verificá-la.

Não criar tool de busca, endpoint de exclusão, webhook, fila, tabela de histórico ou geração de links. O R2 continua fonte dos arquivos; o índice é um espelho substituível.
