# Restrições de origem — Spec 05

**Origem**: pedido “Spec 05 — Servidor MCP & Tools Core” e constituição 2.0.0.

**Finalidade**: preservar os detalhes técnicos explicitamente solicitados para o planejamento. Este arquivo não é plano de implementação, pesquisa de versões concluída nem evidência de código entregue. O comportamento verificável está em [spec.md](spec.md).

## Base, organização e dependência solicitada

- Reutilizar as Specs 01–04: `DatabaseModule`/Drizzle, `documents`, `document_chunks`, `mcp_audit_logs`, `McpTokenGuard`, `McpAuthContext`, `R2StorageService`, `NoteParserService`, `EmbeddingService` e `IngestionService`.
- Criar `apps/api/src/mcp/` com `mcp.module.ts`, `mcp.controller.ts`, `mcp-server.factory.ts`, `mcp-tools.service.ts`, `mcp-tools.service.spec.ts` e `mcp-audit.service.ts`; conectar o módulo à aplicação existente.
- Criar `packages/shared/src/schemas/mcp-tools.schema.ts` e reexportar em `packages/shared/src/index.ts`, preservando os contratos anteriores.
- Dependência pedida: `npm install @modelcontextprotocol/sdk -w apps/api`, somente na implementação, com versão e compatibilidade justificadas no planejamento.
- Não criar novas tabelas para substituir as seis tabelas existentes, nem introduzir busca textual, RRF, extração multimodal, recursos MCP, prompts, frontend, arestas, webhooks ou fila/debounce.

## Transporte e autenticação

- Endpoint `POST /mcp`, NestJS/Express, protegido exclusivamente por `McpTokenGuard`; `JwtAuthGuard` permanece nas rotas administrativas.
- `McpServerFactory.createServer(ctx)` cria um `McpServer` por requisição, com contexto do token recebido de `@McpContext()`.
- Usar o transporte oficial `StreamableHTTPServerTransport` em modo stateless, com `sessionIdGenerator: undefined`.
- Sequência solicitada: conectar servidor e transporte, depois `transport.handleRequest(req, res, req.body)`; `@Res()` direto, sem serialização adicional do Nest sobre a resposta escrita pelo SDK.
- Encerrar transporte e servidor ao fechar a resposta e em caminhos de erro, com limpeza idempotente. A resposta pode ser JSON ou SSE conforme o contrato suportado pelo SDK.
- Fixar `GET /mcp` e `DELETE /mcp` como métodos não suportados, com 405 e sem comportamento de ferramenta, respeitando o tratamento de autenticação escolhido para esses métodos no contrato HTTP.
- Autenticação inválida, ausência de token, revogação, expiração, usuário inativo e JWT web resultam em 401. Indisponibilidade do serviço de autenticação não deve ser confundida com credencial inválida; reutilizar o comportamento seguro da Spec 02.
- Erros de permissão e ambiente são retornos MCP com `isError: true`, por exemplo `Token does not have 'write' permission` e `Environment '<env>' is not allowed for this token`.
- O planejamento deve verificar requisitos de Origin, Host, tipos de conteúdo, Accept, versão do protocolo e notificações no SDK escolhido, preservando clientes de máquina legítimos sem Origin e recusando origens inválidas quando presentes. Não presumir que o guard de token substitui validações do transporte.

## Configuração central

Atualizar `.env.example` e o schema compartilhado de ambiente; a fachada `apps/api/src/config/env.schema.ts` continua reutilizando a validação central, sem duplicar regras.

| Variável | Validação solicitada | Padrão |
| --- | --- | --- |
| `MCP_DEFAULT_SIMILARITY_THRESHOLD` | Coerção numérica, entre 0 e 1 | `0.65` |
| `MCP_DEFAULT_SEARCH_LIMIT` | Coerção numérica, inteiro de 1 a 20 | `10` |
| `MCP_MAX_SEARCH_LIMIT` | Coerção numérica, inteiro de 1 a 50 | `20` |
| `MCP_DEFAULT_TIMEZONE` | String não vazia; validar também como fuso reconhecido antes de operar | `America/Sao_Paulo` |

Decisão de consistência explicitada na spec: máximo público de vinte conforme o schema de entrada; máximo efetivo `min(20, MCP_MAX_SEARCH_LIMIT)`; rejeitar configuração com limite padrão maior que o máximo efetivo. Não ampliar o contrato público para cinquenta silenciosamente.

## Contratos compartilhados

Os schemas devem validar entradas e saídas. As interfaces de resultado do pedido não substituem schemas de saída executáveis. Verificar compatibilidade entre o Zod compartilhado existente e o SDK MCP; não migrar contratos anteriores nem duplicar validadores por conveniência.

| Contrato | Campos e validação |
| --- | --- |
| `searchMemoryInputSchema` / `SearchMemoryInput` | `query`: string com trim, 2–1.000; `environment`: opcional, trim, 1–60; `project`: opcional, trim, 1–100; `docType`: `docTypeSchema` opcional; `limit`: inteiro opcional de 1 a 20, sujeito ao máximo efetivo; `minSimilarity`: número opcional entre 0 e 1. |
| `SearchMemoryMatch` | `documentId`: UUID; `title`, `r2Key`, `environment`: strings; `project`: string ou null; `docType`: tipo de nota existente; `docDate`: data ou null; `headingPath`: string ou null; `content`: string; `similarity`: número finito, apresentado com quatro casas decimais. |
| Resultado de `search_memory` | Objeto `{ count, matches }`, com `count` inteiro não negativo e igual ao tamanho da lista de correspondências. |
| `logWorkInputSchema` / `LogWorkInput` | `summary`: string com trim, 3–8.000; `environment`: obrigatório, trim, 1–60; `project`: opcional, trim, 1–100; `date`: opcional, `YYYY-MM-DD`, validada também no calendário; `tags`: array opcional com até vinte strings com trim e mínimo 1. |
| `LogWorkResult` | `r2Key`, `relativePath`: strings; `date`: data válida; `environment`: string; `project`: string ou null; `createdNewFile`: boolean; `indexedChunks`: inteiro não negativo. |
| `listProjectsInputSchema` / `ListProjectsInput` | `environment`: string opcional com trim e tamanho 1–60. |
| `ProjectSummary` | `environment`, `project`: strings; `documentCount`: inteiro positivo; `lastUpdatedAt`: timestamp ISO. |
| Resultado de `list_projects` | `projects`: lista de `ProjectSummary`; `allowedEnvironments`: lista de ambientes autorizados no token. |

Retorno solicitado: `content: [{ type: 'text', text: JSON.stringify(resultado, null, 2) }]`. Usar schemas de saída mesmo quando o resultado é entregue como texto serializado. Erros de protocolo e erros de ferramenta têm representações distintas, a serem documentadas nos contratos do plano.

## search_memory

- Descrição para a IA: busca memória semântica de notas, arquitetura, reuniões e registros diários; orienta usar `list_projects` quando precisar descobrir nomes de filtros válidos.
- Validar primeiro `read`, identidade e ambiente. Sem ambiente explícito, filtrar obrigatoriamente todos os resultados por `ctx.allowedEnvironments`.
- Gerar a consulta com `EmbeddingService.embedQuery`, finalidade `RETRIEVAL_QUERY`, dimensão 768 e normalização L2 já entregues na Spec 04.
- Busca vetorial pura em transação, executando `SET LOCAL hnsw.iterative_scan = strict_order;` antes da seleção, sem alterar a configuração global ou deixar o SET ativo fora da transação.
- Preservar a seguinte semântica de consulta, com parâmetros seguros, sem concatenação de entradas em SQL:

```sql
SET LOCAL hnsw.iterative_scan = strict_order;

SELECT
  d.id AS document_id,
  d.title,
  d.r2_key,
  d.environment,
  d.project,
  d.doc_type,
  d.doc_date,
  c.heading_path,
  c.content,
  1 - (c.embedding <=> $1::vector) AS similarity
FROM document_chunks c
JOIN documents d ON d.id = c.document_id
WHERE d.user_id = $2
  AND d.status = 'indexed'
  AND d.environment = ANY($3::text[])
  AND ($4::text IS NULL OR d.environment = $4)
  AND ($5::text IS NULL OR d.project = $5)
  AND ($6::text IS NULL OR d.doc_type = $6)
  AND (1 - (c.embedding <=> $1::vector)) >= $7
ORDER BY c.embedding <=> $1::vector
LIMIT $8;
```

- Parâmetros: vetor de consulta, usuário do contexto, ambientes do token, ambiente opcional normalizado, projeto opcional, tipo opcional, corte efetivo e limite efetivo.
- O corte é aplicado antes do arredondamento da saída. Top 10 e 0,65 são padrões; usar substituições explícitas válidas sem ultrapassar o máximo efetivo.
- Não devolver documentos `failed` ou `pending`, mesmo quando chunks anteriores existirem.

## log_work

- Descrição para a IA: registrar resumo de trabalho, decisão ou anotação em diário no R2, sincronizável com Obsidian, e indexar imediatamente.
- Validar `write` e ambiente antes de qualquer I/O de domínio.
- Gerar data e horário a partir de um mesmo instante, respeitando `MCP_DEFAULT_TIMEZONE`. `date` explícita controla o arquivo; horário usa o instante atual no mesmo fuso.
- Construir caminho com `NoteParserService.buildDailyLogRelativePath(env, date)`: `{environment}/diario/{YYYY}/{YYYY-MM-DD}.md`, incluindo `R2_VAULT_ROOT` quando configurada, antes da composição `{userId}/{relativePath}` feita pelo storage.
- Formato do registro: `## HH:mm — projeto`, ou `## HH:mm` sem projeto; linha em branco e `summary`.
- Buscar com `R2StorageService.getObjectText`; tratar somente `NotFoundException` de objeto como ausência, preservando os erros de acesso, bucket e rede.
- Arquivo existente: interpretar com `parseMarkdownNote`, preservar frontmatter inclusive campos extras e corpo, mesclar tags sem duplicação e serializar com `serializeMarkdownNote`; validar que o ambiente declarado não contradiz o autorizado para a operação.
- Arquivo novo: frontmatter com `title: Diário ${date}`, `environment`, `type: daily-log`, `date` e `tags: input.tags ?? []`; corpo `# Diário ${date}` seguido de linha em branco e registro. O frontmatter inicial solicitado não contém projeto.
- Gravar com `R2StorageService.putObject` e chamar imediatamente `IngestionService.ingestFile(ctx.userId, relativePath)`, sem força.
- `indexedChunks` reflete a quantidade de chunks publicados no documento após a ingestão, não somente quantos embeddings foram gerados nesta chamada. Em `skipped`, usar a contagem atual; `failed` ou `ignored` não são sucesso de indexação.
- Se o arquivo foi salvo mas a ingestão falhou, devolver erro estruturado indicando a etapa e a persistência já concluída, sem repetir automaticamente o append. Não prometer rollback do objeto junto ao índice.
- O mecanismo de proteção a append concorrente deve ser definido no plano usando as capacidades disponíveis, sem introduzir os eventos/debounce da Spec 06. Não aceitar perda silenciosa de uma escrita confirmada.
- Projeto de entrada é contexto do registro e do resultado; preservar projeto global já existente. Filtros de projeto continuam operando no nível de documento, sem indexação por projeto de cada entrada nesta spec.

## list_projects

- Descrição para a IA: listar ambientes e projetos da memória autorizada, com quantidade de documentos indexados e última atualização.
- Exigir `read`; normalizar e validar ambiente opcional antes da leitura.
- Consultar `documents` por `user_id` do contexto, `status = indexed`, ambiente pertencente a `allowedEnvironments`, ambiente explícito opcional e `project IS NOT NULL`.
- Agrupar por ambiente e projeto; contar documentos e obter `MAX(updated_at)`; ordenar ambiente crescente e última atualização decrescente.
- Incluir `allowedEnvironments` completos do token na resposta, mesmo quando há filtro opcional ou nenhum projeto correspondente.

## Auditoria

- `McpAuditService` usa `mcp_audit_logs` existente: `user_id`, `token_id`, `tool_name`, `payload`, `latency_ms`; preservar o timestamp já previsto na fundação.
- O wrapper de invocação mede o início com `performance.now()` e calcula `Math.round(performance.now() - startTime)`; no `finally`, tenta gravar o resultado da tentativa.
- Sanitizar argumentos por lista de campos reconhecidos e truncar strings longas a 2.000 caracteres, inclusive `summary`. Não registrar Bearer, JWT, chave Gemini, cabeçalhos, argumentos desconhecidos ou o corpo dos resultados.
- `payload` inclui os argumentos sanitizados e indicadores `isError` e `resultCount`. Usar contagem de matches em busca, projetos em listagem e uma unidade em `log_work` bem-sucedido; erros usam zero resultados retornados.
- Cobrir também tentativas autenticadas de ferramentas conhecidas rejeitadas por entrada, permissão ou escopo, sem deixar a validação antecipada do SDK pular a auditoria e sem gerar registros duplicados.
- Falha ao registrar emite somente aviso sanitizado e não substitui o resultado da ferramenta. Auditoria é best effort; uma indisponibilidade não gera garantia implícita de entrega posterior.
- Falha de autenticação ocorre antes da invocação; não inventar `token_id` para registrar uma chamada autenticada inexistente. Métodos de inicialização e descoberta não são invocações das três tools.

## Conexão e evidências exigidas na implementação

- Fornecer guia com URL local `http://localhost:3000/mcp` e exemplo remoto HTTPS, Bearer de token MCP emitido na Spec 02 e configuração verificada no cliente escolhido.
- O exemplo original usa `mcpServers.nexus`, `type: http`, `url` e `headers.Authorization`; tratá-lo como formato de cliente específico a verificar, não contrato universal de todos os clientes.
- Smoke com MCP Inspector (`npx @modelcontextprotocol/inspector`) ou cliente compatível: transporte Streamable HTTP, endpoint MCP, autenticação por cabeçalho, inicialização e lista exata das três tools com schemas.
- Fornecer também exemplos curl que incluam os cabeçalhos e mensagens necessários à versão negociada, em vez de tratar `/mcp` como REST comum.
- Testes unitários: permissões independentes, escopo das três ferramentas, busca com SET LOCAL/corte/limite, criação e append de diário preservando metadados, chamada de ingestão e falhas de auditoria.
- Integração: token ausente/revogado/expirado/JWT web/inativo, dois usuários e múltiplos ambientes, contagens, transporte stateless, notificações, cleanup e limites; banco e storage conforme as dependências dos cenários.
- Aceite real: `log_work` salva no R2, publica o índice e `search_memory` recupera o registro de controle imediatamente com corte de pelo menos 0,65; `list_projects` só expõe o escopo correto; auditoria identifica cada chamada. Consultar o diário sem filtro de projeto quando ele não tem projeto global.
- Executar instalação/build dos workspaces afetados, testes pertinentes, `npm run lint:fix`, `npm run format`, `npm run lint` e `npm run format:check` da raiz, registrando zero erros/warnings conforme a constituição. Não anunciar que esses gates foram executados durante esta etapa de especificação.

## Referências de compatibilidade para o planejamento

Consultadas em 06/12/2026; versões e compatibilidade efetivas ainda precisam ser fixadas na próxima fase.

- O [repositório oficial do SDK TypeScript](https://github.com/modelcontextprotocol/typescript-sdk) informa que a linha principal v2 usa pacotes separados e mantém `@modelcontextprotocol/sdk` na linha v1.x. Preservar o pacote e o handshake solicitados requer selecionar a linha compatível explicitamente, sem instalar uma geração diferente por conveniência.
- O [transporte da revisão 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) documenta POST, Accept para JSON/SSE, notificações, 405 para GET sem stream independente e validação de Origin. Serve como referência de revisão, não escolha final antecipada do protocolo.
- A [documentação atual de transportes](https://modelcontextprotocol.io/specification/latest/basic/transports) descreve uma geração mais recente do protocolo e remete à compatibilidade com revisões que utilizam `initialize`; o plano não deve misturar comportamentos de gerações distintas.
- O [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector) oferece clientes para testar servidores e negociação entre gerações; verificar a versão/runtime usada e registrar o teste real.
