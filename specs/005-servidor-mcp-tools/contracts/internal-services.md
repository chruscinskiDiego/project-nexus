# Contratos internos e integração

Este documento define responsabilidades e fronteiras, não corpos de implementação. Os tipos de domínio são inferidos dos schemas compartilhados; SDK/Nest são adaptadores.

## McpModule

Importa AuthModule, AiModule, StorageModule e IngestionModule; DatabaseModule permanece global. Registra controller, factory, tools, auditoria e lock diário. Importado por AppModule. Não expor tokens MCP a JwtAuthGuard nem usar JWT web como fallback.

## McpServerFactory

`createServer(ctx: McpAuthContext): McpServer` cria instância nova para cada request. Capturar contexto imutável validado, sem campo singleton mutável. Um registro tipado único define os três nomes, descrições, input/output schemas e executores.

Registrar ferramentas com APIs públicas e depois instalar dispatcher próprio com `server.server.setRequestHandler(CallToolRequestSchema, handler)`. Não acessar mapas privados nem depender de import interno não exportado. Callbacks registrados e dispatcher delegam à mesma rotina, sem duas auditorias na mesma chamada.

Fluxo de invocação conhecida: iniciar relógio → safeParse estrito → permissão/ambiente → ferramenta → validação de saída → resultado textual+estruturado → finally de auditoria uma vez. Se input inválido, não chamar tools; sanitização recebe input desconhecido sem pressupor sucesso do parse.

Envelope inválido/nome desconhecido/método não suportado ficam na camada de protocolo. Rejeitar params.task/task augmentation e não anunciar capacidades experimentais. Metadados normais de protocolo suportados pelo SDK não devem ser confundidos com argumentos de negócio extras.

## McpController e política HTTP

POST com McpTokenGuard e McpContext; validar Host/Origin usando URLs confiáveis antes de criar servidor/transporte. Recusar arrays/batches com400: o contrato desta revisão recebe uma mensagem por POST. Instanciar transporte stateless com resposta JSON, conectar e chamar handleRequest(req,res,req.body). Nenhum retorno Nest adicional.

Cleanup instalado antes de connect, acionado por finish/close/erro, idempotente. server.close/transport.close da versão fixa fecham recursos; não fechar AppModule/pools por request. No catch, só escrever erro de transporte se ainda possível e sem revelar causa crua. Um handler que iniciou I/O não pode liberar o lock diário e destacar uma gravação em background: a unidade de domínio deve atingir seu finally com resultado confirmado/parcial/desconhecido.

GET/DELETE com McpTokenGuard:405 e Allow:POST para credencial válida. Proteção de transporte não depende de confiar em forwarded headers. Sem sessão, sem endpoint SSE legado e sem CORS aberto.

## McpToolsService

| Método                   | Resultado de domínio | Dependências                                            |
| ------------------------ | -------------------- | ------------------------------------------------------- |
| searchMemory(ctx, input) | SearchMemoryResult   | EmbeddingService, Drizzle                               |
| logWork(ctx, input)      | LogWorkResult        | Lock diário, parser, R2StorageService, IngestionService |
| listProjects(ctx, input) | ListProjectsResult   | Drizzle                                                 |

Cada método mantém checagem de permissão/ambiente antes de I/O de domínio mesmo quando chamado fora do adaptador MCP. Erros tipados McpToolError preservam código/estágio e somente detalhes seguros. Nenhum método grava auditoria diretamente; isso pertence à unidade de invocação do factory.

Busca: embedQuery antes da transação; SET LOCAL/SELECT no mesmo tx. Bind de ambientes via sql.param(array); bind de vetor por JSON.stringify(vector)::vector. Nunca usar sql.raw para payload. Similares só são arredondados depois do filtro. Listagem consulta documents diretamente, com mapeamento runtime de count/data.

## Extensão do parser

`parseMarkdownNoteForUpdate(r2Key, raw): { parsed: ParsedNote; frontmatter: NoteFrontmatterInput }` valida com parser existente e recupera os campos explícitos pelo helper YAML seguro. Não muda os campos obrigatórios de ParsedNote nem transforma metadados inferidos em campos explícitos na escrita.

MCP usa esse contrato e serializeMarkdownNote, sem parsing YAML duplicado em mcp-tools.service. Os valores de tags/campos extras são preservados; comentários e estilo YAML não são bytes invariantes. Validar igualdade exata do ambiente declarado com o canônico solicitado antes de append.

## Extensão do storage

`PutObjectInput` ganha `ifMatch?: string`, mutuamente exclusivo com createOnly. putObject continua retornando r2Key, etag e contentHash. GET já retorna conteúdo e ETag do mesmo snapshot; nenhuma nova leitura HEAD separada é necessária para CAS.

- createOnly:true → IfNoneMatch:*;
- ifMatch:ETag forte → IfMatch:ETag exato, incluindo aspas;
- recusar ETag ausente/fraco/inválido em caminho de atualização protegida;
- nenhuma condição → comportamento anterior, preservado para consumidores existentes, mas não utilizado por log_work;
- erro412 de createOnly mantém resposta legada STORAGE_OBJECT_EXISTS;
- erro condicional inclui metadado interno seguro que informa se conflito é definitivo e teve uma tentativa SDK; novo ifMatch usa conflito próprio;
- timeout/erro de escrita ambíguo e412 após retry não são retry-safe; classificar antes de descartar detalhes SDK no tradutor genérico.

A tool não recebe ou expõe o erro cru do SDK. Não alterar a política de retries de todas as operações de R2 nem deduzir sucesso/fracasso de escrita ambígua com HEAD negativo.

## McpDailyLockService

`withDailyLock(userId, r2Key, operation)` fornece exclusão por chave validada enquanto operation realiza leitura/CAS/ingestão. A chave é derivada do namespace de domínio e da r2Key criada pelo storage, com hashtextextended e bind SQL. Não aceitar uma chave arbitrária do input MCP.

Pool dedicado criado uma vez por contexto da aplicação, max2, application_name próprio, connectionTimeoutMillis/query_timeout/statement_timeout de2s. Sem PG transaction aberta durante a operação externa. Usar conexão obtida para pg_try_advisory_lock e o mesmo cliente para unlock. Se ocupado, liberar cliente e erro DAILY_LOG_BUSY antes de I/O de objeto.

Liberar em finally; falha de unlock destrói cliente, não devolve sessão com lock ao pool. Escutar eventos de erro/conexão perdida; impedir início das próximas etapas quando não houver garantia de trava. Pool é encerrado em OnApplicationShutdown. Não usar PG_POOL principal para manter locks até Gemini, não criar fila persistida ou tabela de lock.

Em testes, substituir o provider do pool dedicado para apontar ao mesmo banco temporário da aplicação de teste. Nenhuma integração pode abrir silenciosamente o DATABASE_URL de produção/local real para locks.

## McpAuditService

`recordInvocation(ctx, toolName, rawArgs, outcome, latencyMs): Promise<void>` tenta uma única inserção independente em mcp_audit_logs, aguarda com limite de timeout já configurado e captura sua própria falha. Não lançar erro secundário ao invocador e não depender de tx que pode ter sido revertida.

Sanitizar com nomes e tipos conhecidos, sem spreads de req/body/error. Aplicar truncamento, limites de array e máscaras de padrões reconhecíveis de segredo. outcome tem isError/resultCount; não inclui o texto dos matches. Duração medida com performance.now e arredondada, antes do INSERT.

## Configuração e lifecycle

Quatro variáveis MCP entram em packages/shared/src/env.schema.ts e .env.example; apps/api/src/config/env.schema.ts continua fachada. A validação cruzada não é adicionada aos schemas reduzidos de seed/storage que não precisam dessas variáveis. Validade do fuso e coerência dos limites são verificadas antes de servir requests.

Preservar o encerramento de DatabaseModule, Genkit e R2 existentes; McpDailyLockService adiciona somente o encerramento do seu pool. Fixtures atuais que importam AppModule devem receber valores MCP padrão válidos e override de pool de locks ao usarem banco temporário. Runner unitário passa a incluir dist-test/src/mcp/*.spec.js.
