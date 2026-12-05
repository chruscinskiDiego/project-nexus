# Data Model — Storage R2 & Contrato de Notas

Referências: [spec.md](spec.md), [research.md](research.md), [contrato de notas](contracts/note-format.md), [contrato de storage](contracts/storage-service.md).

## Persistência e relações

Não criar tabelas, colunas, índices ou migrations. `users.id` existente identifica o proprietário; R2 guarda o arquivo real. `ParsedNote` e `metadata` são resultados em memória, preparados para a Spec 04. Nenhum resultado é gravado em `documents` ou `document_chunks` nesta entrega.

Relação: um proprietário tem vários objetos; cada objeto tem uma única chave no bucket. Uma nota Markdown elegível gera uma representação interpretada; anexos têm apenas classificação de caminho e bytes. Metadados de frontmatter não alteram propriedade ou chave.

## 1. Identidade e chave

| Campo | Tipo | Invariante |
| --- | --- | --- |
| userId | string UUID | Validado em cada entrada pública de I/O; na rota vem exclusivamente de CurrentUser. |
| relativePath | string | Caminho relativo com separadores `/`; sem segmento `..`; não vazio em operações de objeto. |
| r2Key | string | Prefixo exato `${userId}/` seguido do caminho relativo; chave física mantém acentos/espaços/caixa. |

Normalizar apenas separadores e barras iniciais. Não aplicar URL decode, path.resolve, normalização de acentos nem resolução de `..` sobre uma chave S3. SDK faz escaping/signing. Segmentos vazios internos não são colapsados para outro objeto; não inferir diretório de ambiente vazio. Lista aceita prefixo vazio e não exige extensão Markdown.

## 2. Configuração compartilhada

Adicionar campos R2 ao objeto base do schema de ambiente e derivar `StorageEnvSchema`/`StorageEnvironment`/`parseStorageEnvironment` exclusivamente desses campos. `EnvSchema` completo continua obrigatório no bootstrap da API. `DatabaseEnvSchema` e `SeedEnvSchema` mantêm seus campos atuais.

| Campo | Tipo validado | Regra |
| --- | --- | --- |
| R2_ACCOUNT_ID | string | mínimo 1 |
| R2_ACCESS_KEY_ID | string | mínimo 1 |
| R2_SECRET_ACCESS_KEY | string | mínimo 1 |
| R2_BUCKET_NAME | string | mínimo 1 |
| R2_ENDPOINT | string URL | obrigatório, explícito |
| R2_PRESIGNED_URL_TTL_SECONDS | number | coerção; inteiro inclusivo 60–86400; default 900 |
| R2_VAULT_ROOT | string opcional | vazio/ausente mantém convenção original; raiz relativa exata, sem barras externas, segmentos vazios/ocultos, traversal, barras invertidas ou controles |

Erros informam nomes de campos, sem valores. O prazo por operação já é number e não aceita coerção de valores arbitrários. O barrel compartilhado continua sem imports Node; `.env` é carregado somente via subpath `@nexus/shared/node`.

## 3. Frontmatter

`docTypeSchema` enumera exatamente `daily-log`, `architecture`, `meeting`, `snippet`, `reference`, `note`. `DocType` é inferido.

| Campo conhecido | Entrada | Saída normalizada | Regra |
| --- | --- | --- | --- |
| title | string ou ausente | string ou ausente | trim, 1–200 |
| environment | string ou ausente | string ou ausente | trim, 1–60 |
| project | string/null/ausente | string/null/ausente | trim, 1–100 quando string |
| type | enum ou ausente | DocType ou ausente | somente valores permitidos |
| date | string/Date/null/ausente | string/null/ausente | string trim; Date ISO UTC truncada em 10 caracteres; regex YYYY-MM-DD |
| tags | string[] ou ausente | string[] ou ausente | trim e mínimo 1 por item; array vazio aceito |
| campos extras | desconhecido | preservados por passthrough | validação de representação nas operações de parse/serialize |

`NoteFrontmatter = z.output<typeof noteFrontmatterSchema>`; `NoteFrontmatterInput = z.input<typeof noteFrontmatterSchema>`. Não adicionar validação de calendário, default de campo opcional, normalização adicional de slug ou remoção de duplicatas de tags.

## 4. PathMetadata

Exportar `pathMetadataSchema` e `PathMetadata` inferido em `packages/shared/src/schemas/note.schema.ts`.

| Campo | Tipo | Significado |
| --- | --- | --- |
| userId | UUID string | Primeiro segmento da chave validada. |
| r2Key | string | Chave completa original válida. |
| relativePath | string | Caminho após o prefixo UUID. |
| filename | string não vazia | Último segmento, com extensão. |
| environment | string não vazia ou null | Primeiro diretório normalizado, `shared` para `_anexos`; null se nota na raiz. |
| project | string não vazia ou null | Diretório do projeto após o agrupador na segunda posição, havendo arquivo abaixo. |
| docType | DocType | daily-log por diretório diario/daily, senão note. |
| docDate | string YYYY-MM-DD ou null | Somente nome datado .md. |
| isAttachment | boolean | true sob `_anexos/`; impede parsing Markdown nesse espaço. |

O schema valida a forma. `inferMetadataFromKey` em storage-key.ts garante as relações entre campos e chave. PathMetadata não é contexto de autorização e não permite acesso remoto sem userId explícito.

Com R2_VAULT_ROOT configurada, os diretórios usados na inferência começam depois dessa
raiz. r2Key e relativePath continuam sendo os caminhos físicos, incluindo a pasta
organizadora. Uma chave fora da raiz exata é recusada no parser; o wrapper genérico
continua validando o UUID e pode operar outros caminhos próprios válidos.

## 5. ParsedNote

| Campo | Tipo | Fonte |
| --- | --- | --- |
| r2Key | string | Chave completa validada. |
| title | string | Frontmatter, primeiro H1 válido fora de bloco cercado de código, filename sem .md. |
| environment | string | Frontmatter explícito ou path; falta dos dois gera erro. |
| project | string/null | Campo explicitamente presente, inclusive null, ou path. |
| docType | DocType | Frontmatter.type explicitamente presente ou path.docType. |
| docDate | string/null | Frontmatter.date explicitamente presente, inclusive null, ou path.docDate. |
| tags | string[] | Frontmatter.tags ou []. |
| metadata | Record<string, unknown> | Extras e tags presentes, sem os outros cinco campos conhecidos. |
| body | string | Corpo após remoção apenas do frontmatter, sem trim no parse. |
| rawContent | string | Entrada integral, inclusive BOM e quebras originais se presentes. |
| contentHash | string | SHA-256 hexadecimal minúsculo, 64 caracteres, dos bytes UTF-8 de rawContent. |

O reconhecimento de H1 usa regras ATX `# ` fora de blocos cercados por crases ou tils, sem converter cabeçalho em HTML; remover espaços e fechamento ATX opcional. Não adicionar parser de chunking ou dependência de ingestão.

Metadata segue a política explícita da spec: estruturas JSON, datas extras válidas normalizadas para ISO completo e aliases não cíclicos copiados. Ciclos, Date inválida, tipos não representáveis, números não finitos e undefined aninhado geram erro estruturado com caminho do campo. Na serialização, propriedades de primeiro nível com undefined são ausentes e omitidas. Construir objetos próprios seguros sem mutar protótipos; nunca descartar extras incompatíveis silenciosamente. Essa normalização não altera rawContent ou seu hash.

## 6. Objetos e resultados de operações

| Tipo | Campos |
| --- | --- |
| StorageObjectSummary | r2Key: string; relativePath: string; size: number >= 0; etag: string/null; lastModified: string ISO/null. |
| PutObjectInput | userId, relativePath, content: string/Buffer; contentType?: string; createOnly?: boolean (default false). |
| PutObjectResult | r2Key: string; etag: string/null; contentHash: string. |
| StorageObjectHead | size: number >= 0; contentType: string/null; etag: string/null; lastModified: string ISO/null. |
| StorageTextObject | r2Key, content: string; contentType, etag, lastModified: string/null. |

I/O de Buffer e resultados internos que o usam ficam na API; não exportar Buffer pelo barrel compartilhado. ETag é mantido como recebido, inclusive aspas, e não é prova do hash Nexus.

## 7. Transições observáveis

- **Objeto:** ausente → put confirmado → presente; put normal substitui conteúdo da mesma chave; createOnly recusa objeto presente; delete confirmado → ausente. Exclusão de objeto já ausente é idempotente.
- **Nota:** conteúdo bruto → chave elegível + YAML seguro → frontmatter validado + inferência → precedência + metadata → ParsedNote. Em qualquer erro não emitir resultado parcial como nota válida.
- **Smoke:** argumentos/configuração válidos → caminho ausente → criação condicional → listagem → leitura/parse/hash → assinatura e download → delete → HEAD null → saída 0. Falha em qualquer estágio segue limpeza comprovadamente própria e saída 1; upload ambíguo exige recuperação por smokeRunId/hash e não permite anúncio de limpeza garantida.
- **Persistência relacional:** sem transições de documentos/indexação nesta spec; consultas de usuário ativo pelo guard continuam conforme a Spec 02.
