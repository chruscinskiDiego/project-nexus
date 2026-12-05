# Contrato do R2StorageService

Referências: [spec](../spec.md), [modelo](../data-model.md), [pesquisa](../research.md). Métodos são internos ao backend, não rotas HTTP adicionais.

## Construção e ciclo de vida

Um S3Client por instância de aplicação, criado por factory/provider em `storage-client.provider.ts`, com token `R2_CLIENT` exportado para override em testes. Configuração validada por StorageEnvSchema; endpoint explícito, region auto, credentials R2, forcePathStyle true, checksums opcionais em WHEN_REQUIRED. Fixar versões resolvidas no package-lock.

A factory deve exportar `createR2Client(env: StorageEnvironment): S3Client`. O construtor público de R2StorageService recebe `(client: S3Client, config: ConfigService<StorageEnvironment>, presigner: typeof getSignedUrl)`, nessa ordem, com tokens de injeção correspondentes. CLI e validação local podem instanciá-los diretamente com somente StorageEnvironment; NoteParserService deve permitir `new NoteParserService()` sem argumentos. Serviço participa de OnModuleDestroy; chamadores diretos sempre fecham o cliente em finally. Instanciar não faz HEAD de bucket nem outra operação de rede; falhas aparecem na operação efetiva.

## Fronteira de segurança

Todos os métodos recebem userId explícito e caminho relativo. O controller fornece CurrentUser.id; o cliente HTTP nunca define proprietário. Helper interno `buildUserKey` chama política comum: validar UUID, converter `\` para `/`, remover barras iniciais, rejeitar `..` em qualquer segmento e impedir caminho de objeto vazio. Prefixo de listagem pode ser vazio.

A chave sempre é `${userId}/${cleanRelativePath}`. Não aceitar chave completa como substituta desse par; se chamador já possui r2Key, deve conferir prefixo exato e extrair relativePath. Mesmo valor de prefixo parecido com outro UUID continua dentro do usuário atual, sem saltar para a raiz do bucket.

Validação precede S3.send e presigner. `shouldIgnoreKey` não autoriza nem substitui essa validação. Revalidar prefixo das chaves retornadas pelo provedor antes de produzir resumos; resposta fora do escopo é falha do serviço, não dado entregável.

## Métodos e resultados

| Método | Entrada | Resultado |
| --- | --- | --- |
| putObject | `{userId, relativePath, content, contentType?, createOnly?}` | Promise de `{r2Key, etag: string/null, contentHash}`. String convertida a UTF-8; padrão text/markdown; charset=utf-8. createOnly default false; true envia IfNoneMatch `*`. |
| getObjectText | userId, relativePath | Promise de `{r2Key, content, contentType: string/null, etag: string/null, lastModified: string ISO/null}`. Consumir stream uma vez. |
| getObjectBuffer | userId, relativePath | Promise de Buffer com todos os bytes. |
| headObject | userId, relativePath | Promise de `{size, contentType, etag, lastModified}` ou null para ausência. Sem baixar corpo. |
| deleteObject | userId, relativePath | Promise<void>; excluir ausente é sucesso idempotente. |
| listObjects | userId, prefix opcional | Promise de StorageObjectSummary[]; lista vazia válida quando não há elegíveis. |
| getPresignedDownloadUrl | userId, relativePath, expiresInSeconds opcional | Promise<string> com URL do endpoint S3 e GetObject assinado. TTL 60–86400/default configurado. |

SHA-256 é calculado sobre os mesmos bytes enviados no put; hash/ETag não são intercambiáveis. Metadados ausentes usam null; tamanho não disponível em resposta que deveria fornecê-lo é falha de resposta, não arquivo silenciosamente de tamanho zero. Datas existentes usam toISOString.

Geração de URL não prova existência nem conexão. Não criar endpoint público de assinatura. A URL completa não compõe logs de rotina nem resposta da listagem.

## Listagem

Usar ListObjectsV2 com Bucket, Prefix `${userId}/${cleanPrefix}`, sem Delimiter. Começar sem token e continuar enquanto IsTruncated; a cada página usar NextContinuationToken. Resposta truncada sem token novo é erro, evitando laço ou sucesso incompleto.

Filtrar segmentos ocultos, temporários/conflitos e marcadores de pasta depois da validação de chave; continuar mesmo com página inteiramente ignorada. Retornar o conjunto completo, sem expor tokens de paginação na rota desta spec. Ordem do serviço é preservada, sem contrato de ordenação adicional. Teste com pelo menos duas páginas e primeiro resultado totalmente filtrado.

## Erros

| Situação | Resultado |
| --- | --- |
| userId/caminho/TTL inválido | BadRequestException (400), code INVALID_STORAGE_KEY ou INVALID_PRESIGNED_TTL; sem invocar SDK. |
| GetObject ausente | NotFoundException (404), code STORAGE_OBJECT_NOT_FOUND. |
| HeadObject ausente | null; reconhecer NotFound/ausência de objeto e 404 genérico aplicável ao HEAD. |
| NoSuchBucket, mesmo com 404 | ServiceUnavailableException (503), code STORAGE_UNAVAILABLE; nunca null. |
| 403, credencial recusada, rede, 5xx, corpo ausente ou resposta inválida | ServiceUnavailableException (503), code STORAGE_UNAVAILABLE; sem vazar resposta bruta do SDK. |
| createOnly encontra objeto (412) | ConflictException (409), code STORAGE_OBJECT_EXISTS; não excluir nem sobrescrever o objeto. |

HTTP 401 da rota pertence exclusivamente ao guard administrativo. Falha das credenciais do servidor com R2 não deve ser apresentada como sessão do usuário inválida.

## Testabilidade e compatibilidade

- Fake do S3Client/provider captura comandos, Bucket, Prefix, Key e token; testes não fazem rede e verificam que caminhos inválidos resultam em zero envios.
- Presigner pode ser injetado por token `R2_PRESIGNER` para verificar command/TTL sem SDK real. Provider padrão aponta para getSignedUrl.
- Testar texto Unicode, Buffer com bytes não UTF-8, objeto de tamanho zero, metadados ausentes, NoSuchKey, HEAD NotFound, NoSuchBucket, 403 e falha de rede.
- Testes HTTP usam JwtAuthGuard/JwtStrategy reais com dois usuários e armazenamento fake. CLI real usa o mesmo wrapper; não acessar bucket por cliente bruto para burlar prefixo.
