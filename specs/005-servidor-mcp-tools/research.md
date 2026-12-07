# Phase 0 — Pesquisa e decisões da Spec 005

**Data**: 2026-12-06. **Estado**: concluída para planejamento; nenhuma implementação da feature iniciada.

## Método e questões resolvidas

Foram delegadas três pesquisas, conforme a skill: transporte/SDK, diário/storage e busca/auditoria. A inspeção usou código e dependências instaladas, documentação oficial e probes isolados em diretórios temporários. Nenhum segredo foi lido ou incluído nos artefatos; não houve acesso a R2/Gemini reais, instalação de dependência no projeto ou execução dos aceites operacionais da Spec 005.

| Questão inicial                                             | Resolução                                                                                    |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| R1 — Geração do SDK, revisão MCP e Zod                      | SDK v1.32.2; protocolo 2025-11-25; schemas MCP em Zod4 existente                             |
| R2 — Auditoria de argumentos recusados antes do callback    | Handler público de `tools/call` com validação e auditoria centralizadas                      |
| R3 — Transporte stateless em Nest/Express e segurança       | Resposta JSON do transporte oficial, cleanup idempotente, Host/Origin canônicos              |
| R4 — Append sem perda entre máquinas e índice sem regressão | Advisory lock por diário em pool dedicado, mais ETag CAS no R2                               |
| R5 — Retry de escrita com resultado desconhecido            | Três tentativas totais somente para conflito definitivo; nunca repetir append ambíguo        |
| R6 — Preservação de frontmatter e data/fuso                 | API adicional de edição no parser, metadados originais e instante único                      |
| R7 — SQL vetorial/filtros/limites e pool atual              | Consulta parametrizada e transação curta; array ligado por `sql.param`                       |
| R8 — Auditoria, erros parciais e testes                     | INSERT isolado com falha protegida; contratos de erro por estágio e matriz de testes         |
| R9 — Smoke reproduzível e cliente                           | SDK Client v1 em teste automático; Inspector2.18.0 em modo compatível/proxy e curl2025-11-25 |

Nenhuma questão de projeto permanece sem decisão. As provas de comportamento da aplicação completa e os aceites reais serão tarefas de implementação, não resultados atribuídos a esta pesquisa.

## R1 — SDK e contratos

**Decision**: instalar na implementação `@modelcontextprotocol/sdk@1.32.2` com versão exata. Usar imports públicos `@modelcontextprotocol/sdk/server/mcp.js`, `server/streamableHttp.js`, `types.js` e, nos testes, `client/index.js` e `client/streamableHttp.js`. Fixar a revisão `2025-11-25` nos exemplos; negociar somente revisões suportadas pelo SDK.

**Rationale**: o pacote pedido pertence à linha v1, possui exports CommonJS e ESM, aceita Node>=18 e peer Zod `^3.25 || ^4.0`. O repositório atual também apresenta v2 com pacotes distintos; trocar de geração mudaria o pedido. A pesquisa conferiu tarball1.32.2 e suas constantes, em vez de copiar o comportamento de `latest` da documentação. Um probe temporário com o SDK real e `docTypeSchema` do shared confirmou compilação estrita, initialize, tools/list, resposta estruturada, recusa de input, notificação202 e cleanup.

Usar Zod4.6.7 já presente em `@nexus/shared` para todos os novos contratos MCP; o alias `zod-genkit` existente continua restrito aos contratos Genkit. O SDK aceita schemas de objeto completos e anuncia input/output schemas. Com `outputSchema`, um sucesso deve incluir `structuredContent`; portanto entregar **ambos** `structuredContent: resultado` e `content` textual com o mesmo JSON. Erros usam contrato compartilhado de erro, `isError: true` e conteúdo textual; não são validados contra schema de sucesso.

**Alternatives considered**: SDK v2 rejeitado por mudar pacote/geração; migrar shared para Zod3 ou duplicar validadores rejeitado por já haver compatibilidade Zod4; só texto com outputSchema rejeitado por não satisfazer o SDK.

**Sources**: [metadados do pacote fixado](https://registry.npmjs.org/@modelcontextprotocol/sdk/1.32.2), [repositório oficial](https://github.com/modelcontextprotocol/typescript-sdk), [transporte2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).

## R2 — Ponto único de invocação e auditoria

**Decision**: registrar as três ferramentas com `McpServer.registerTool` para capacidades e descoberta; depois instalar explicitamente o handler público `server.server.setRequestHandler(CallToolRequestSchema, handler)` para `tools/call`. O handler usa um registro tipado com nome, descrições, schemas compartilhados e executor. Essa API substitui o handler anterior; não acessar mapas privados do SDK.

**Rationale**: o callback de `registerTool` só é chamado depois da validação interna. Auditar somente nesse callback perde as recusas de input exigidas por FR-023. O handler central começa a medição e envolve em `finally` a validação compartilhada, autorização, execução, validação de saída e construção do resultado. Uma única rotina de invocação também atende os callbacks registrados, mas cada request passa por ela apenas uma vez; não envolver as duas camadas com wrappers de auditoria.

Envelope JSON-RPC inválido é erro de protocolo, não uma invocação de domínio. Para um envelope válido com nome core conhecido, `arguments` ausente é `{}`, e qualquer falha do schema de negócio é `INVALID_INPUT` auditado. Os objetos de argumentos são estritos: chaves desconhecidas são rejeitadas, mas descartadas da cópia auditada. Nome desconhecido é erro de protocolo, sem log falso de uma tool core. `initialize`, notificações e `tools/list` não geram linhas de invocação. Não anunciar tasks nem aceitar task augmentation experimental nesta entrega.

**Alternatives considered**: wrapper somente de callbacks falha para inputs inválidos; interceptar body de todo POST manualmente duplica o protocolo; acessar estado privado do SDK cria dependência instável.

**Sources**: tarball oficial1.32.2, `dist/cjs/server/mcp.js`, `dist/cjs/shared/protocol.js`, `dist/cjs/types.js`; [fonte oficial do pacote](https://registry.npmjs.org/@modelcontextprotocol/sdk/1.32.2).

## R3 — HTTP e segurança do transporte

**Decision**: um `McpServer` e um `StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })` por POST autenticado. Usar `@Res()` sem retorno Nest; preservar parser JSON existente e `Cache-Control: no-store`. GET/DELETE recebem o mesmo guard e, autenticados, retornam405 com `Allow: POST`; sem credencial, recebem401.

`enableJsonResponse` fixa respostas JSON para chamadas comuns e simplifica curl; é comportamento permitido pelo transporte Streamable HTTP, não implementação própria de protocolo ou suporte ao SSE legado. Notificações aceitas recebem202 sem corpo; não emitir `Mcp-Session-Id` ou manter mapas de sessões. Instalar cleanup antes de conectar, ativado por `finish`, `close` e caminho de erro, com uma única promessa idempotente. Fechar o servidor/transport sem encerrar o AppModule por request. Fechar o transporte não desfaz arquivo que já foi salvo.

**Host/Origin**: derivar autoridade canônica da URL confiável `GOOGLE_CALLBACK_URL`; `Host` deve ser exatamente seu `.host`, inclusive porta. Origins permitidas: `.origin` dessa URL e de `WEB_APP_URL`, quando definida. Não aceitar Origin duplicado, malformado, `null` ou fora da lista; ausência de Origin é permitida para clientes de máquina autenticados. Não autorizar com `req.hostname`, Host fornecido pelo próprio cliente como origem permitida ou `X-Forwarded-*`. Validar Host/Origin no controller/adaptador antes de criar transporte ou usar proteção equivalente verificada do SDK. Não criar outro guard de credencial.

O proxy de produção deve preservar Host canônico; o endpoint usa a mesma origem da API já configurada. Local: `http://localhost:3000` exige callback com a mesma autoridade; não liberar automaticamente aliases127.0.0.1 ou portas arbitrárias. Inspector deve usar proxy/cliente de máquina, evitando depender de CORS direto do navegador. Não adicionar CORS irrestrito nem novas variáveis obrigatórias para este MVP.

**Alternatives considered**: servidor singleton com contexto mutável e sessões em memória rejeitados; trocar Origin por validação de token rejeitado porque são controles distintos; confiar automaticamente em forwarded headers rejeitado; adicionar allowlists independentes desnecessário para a API de origem única configurada.

**Sources**: [segurança e cabeçalhos do transporte](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), tarball1.32.2 e probe de transporte; `apps/api/src/configure-http.ts` e configuração OAuth existentes.

## R4 — Coordenação do diário e publicação do índice

**Decision**: adicionar `McpDailyLockService`, com um único pool PostgreSQL dedicado de no máximo duas conexões por processo. Usar `pg_try_advisory_lock(hashtextextended($1, 0))`, com `$1` igual a uma chave de domínio estável formada por namespace MCP diário e `storage.buildKey(ctx.userId, relativePath)`. A chave física inclui o usuário e a raiz do cofre, impedindo travar diários homônimos de outro proprietário por escolha do payload.

A conexão é mantida da leitura até terminar a ingestão; nenhuma transação SQL fica aberta durante R2/Gemini. Lock ocupado gera `DAILY_LOG_BUSY`, antes de ler/escrever o objeto. Configurar pool de locks com conexão/query/statement timeout de2s; não ocupar o pool principal de dez conexões com locks mantidos enquanto a ingestão precisa dele. Liberar lock na mesma conexão em `finally`; se unlock falhar ou não confirmar liberação, destruir a conexão. Encerrar pool dedicado no shutdown da aplicação, aguardando operações em andamento; não encerrá-lo no cleanup HTTP de cada request. O serviço deve escutar perda de conexão para não continuar iniciando novas etapas sob uma trava perdida e retornar erro seguro se a propriedade da trava não puder ser confirmada.

Dentro da trava, criação usa `If-None-Match: *`; atualização usa o ETag forte obtido pelo GET em `If-Match`. Adicionar `ifMatch?: string` ao `PutObjectInput`, mutuamente exclusivo com `createOnly`. ETag ausente, fraco ou inválido impede atualização; não usar `If-Match: *` nem PUT incondicional como fallback.

**Rationale**: CAS protege o arquivo contra versões concorrentes, mas sozinho permite que A publique um índice antigo depois de B. A trava cobre todo o ciclo MCP e evita essa inversão. O pool separado evita esgotamento circular do pool de domínio. O CAS continua necessário contra mudanças externas que não respeitam a trava.

**Alternatives considered**: mutex local não protege múltiplas instâncias; CAS isolado deixa corrida de indexação; transação longa com chamada Gemini mantém recursos desnecessários; fila/Redis/pg-boss antecipariam a Spec06. A coordenação só cobre escritores MCP que usam a trava: não prometer serialização de Obsidian, PUT externo incondicional ou CLI concorrente não adaptado.

**Sources**: [R2: operações condicionais atômicas](https://developers.cloudflare.com/r2/api/s3/conditional-operations/), [advisory locks PostgreSQL17](https://www.postgresql.org/docs/17/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS), [pool e liberação de clientes](https://node-postgres.com/features/pooling); código instalado S3 e fluxo de publicação atual da Spec04.

## R5 — Conflitos definitivos e resultado de escrita desconhecido

**Decision**: congelar instante, data e entrada antes de tentar escrever. Admitir até **três tentativas CAS totais**, relendo/revalidando/remesclando a cada conflito definitivo. Reler automaticamente somente quando o erro412 comprova uma única tentativa SDK, por `$metadata.attempts === 1`. Três conflitos definitivos geram `DAILY_LOG_CONFLICT` sem ingestão dessa chamada.

O tradutor de erros condicionais deve preservar internamente a distinção entre conflito seguro e escrita ambígua. Em timeout, perda de resposta ou412 após retries internos/quantidade de tentativas desconhecida, retornar `WRITE_OUTCOME_UNKNOWN` com `saved: null`, sem novo append. Não usar GET/HEAD negativo como prova de que uma escrita em voo fracassou. Preservar o erro legado `STORAGE_OBJECT_EXISTS` para consumidores anteriores de `createOnly`; não expor erro cru ou metadados SDK ao cliente MCP.

**Rationale**: o cliente atual faz retries. Um PUT pode ter sido confirmado no R2 e ter perdido a resposta; um retry interno então falha no ETag antigo. Reapendar cegamente duplica a entrada. O erro de resultado desconhecido expressa a limitação sem alegar perda ou sucesso inexistente.

**Alternatives considered**: repetir todo `log_work` automaticamente cria duplicatas; desabilitar retries globais muda a Spec03 sem necessidade; cliente S3 extra só para CAS é evitado nesta versão; não será criado identificador persistente de deduplicação que o pedido não prevê.

**Sources**: [R2: reconciliação de escrita ambígua](https://developers.cloudflare.com/r2/api/s3/conditional-operations/), [consistência R2](https://developers.cloudflare.com/r2/reference/consistency/); `@smithy/core` instalado, middleware de retry que informa `$metadata.attempts`.

## R6 — Edição segura da nota e relógio

**Decision**: acrescentar API de edição em `NoteParserService`, `parseMarkdownNoteForUpdate(r2Key, raw)`, retornando `{ parsed, frontmatter }`, sem alterar os campos obrigatórios de `ParsedNote`. Ela reutiliza `parseMarkdownNote` e `readNoteYaml` para fornecer metadados validados e campos explicitamente presentes. O MCP altera somente tags e corpo e usa `serializeMarkdownNote`.

Preservação é de valores e conteúdo semântico, não bytes, comentários ou estilo YAML; o serializer existente reserializa e ajusta bordas do corpo. Mesclar tags por comparação exata após trim, preservando ordem anterior e ordem das novas. Não materializar inferências em campos antes ausentes nem substituir projeto global por projeto da entrada. Exigir `parsed.environment === environment` canônico da chamada: um frontmatter explícito `Pessoal` não deve ser salvo silenciosamente como nota invisível à busca autorizada `pessoal`. Orientar correção humana no Obsidian, sem migrar metadados antigos.

Validar calendário gregoriano (anos0001–9999) no novo schema de data MCP; não mudar o schema antigo só de regex das specs anteriores. Validar timezone com `Intl.DateTimeFormat` na configuração. Capturar um `Date` por invocação, usar `formatToParts` com calendário gregoriano, dígitos latinos e `hourCycle: h23`; data explícita só substitui a data do arquivo. Não usar data UTC truncada como data local.

**Alternatives considered**: reconstruir frontmatter de `ParsedNote` perde ausência de campos e extras; editar Markdown na tool duplicaria parser; comparar apenas lowercase do frontmatter permitiria indexar metadado que o filtro relacional exato não encontra; mudar automaticamente projeto/ambiente contradiz preservação e isolamento.

**Sources**: parser, `readNoteYaml`, serializer e helper de caminhos existentes; [Intl.DateTimeFormat.formatToParts](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/formatToParts).

## R7 — Busca e descoberta de projetos

**Decision**: autorizar e gerar o embedding antes da transação; dentro de uma transação Drizzle curta, executar SET LOCAL e SELECT pelo mesmo `tx`. Usar o SQL do pedido com parâmetros, vetor serializado como JSON e `::vector`, e ambientes em um único parâmetro de array via `sql.param(ctx.allowedEnvironments)` e `::text[]`. Um probe com Drizzle0.45.4 confirmou que interpolar array diretamente produz tupla inadequada para ANY.

Ordenar por `c.embedding <=> vetor ASC` com LIMIT, preservando a forma utilizável pelo HNSW; só converter distância em similaridade na projeção/corte. Filtros de dono/status/ambiente e opcionais estão no SQL, nunca em uma pós-filtragem JavaScript. O executor HNSW pode filtrar candidatos após percorrer índice; `strict_order` não transforma busca aproximada em recall global exato. Não alegar que EXPLAIN de fixture pequena sempre usa HNSW.

Manter timeouts atuais de2s por consulta; timeout não vira resultado vazio. Usar valores reais para corte e arredondar somente depois com `Number(similarity.toFixed(4))`: JSON numérico não mantém zeros finais. Mapear `doc_date` como string e timestamps ISO explicitamente; os tipos estáticos de `sql<T>` não fazem conversão runtime.

`list_projects` consulta só documents, `COUNT(*)::int`, `MAX(updated_at)`, sem JOIN de chunks. Ambientes indexados precisam corresponder exatamente aos valores canônicos do token; não introduzir `lower(d.environment)`, migração ou reclassificação silenciosa.

**Alternatives considered**: ordenar `1-distance DESC` pode impedir índice; filtro em memória pode vazar/produzir limite incorreto; array Drizzle interpolado sem `sql.param` gera SQL incorreto; aumentar timeout global para aguardar Gemini mistura operações externas e transação.

**Sources**: [pgvector: filtering](https://github.com/pgvector/pgvector#filtering), [iterative scans](https://github.com/pgvector/pgvector#iterative-index-scans), [uso de índice](https://github.com/pgvector/pgvector#troubleshooting), [Drizzle SQL](https://orm.drizzle.team/docs/sql), [transações Drizzle](https://orm.drizzle.team/docs/transactions); pool atual e probe de compilação SQL local.

## R8 — Erros, auditoria e verificabilidade

**Decision**: validar sucessos e erros com schemas shared. Sucessos incluem conteúdo textual e estruturado equivalentes. Erros de ferramenta identificam código, mensagem e estágio; em escrita, também `saved` verdadeiro/falso/desconhecido e indicação de indexação confirmada, conforme [contrato](contracts/mcp-tools.md).

Auditoria: uma tentativa de INSERT, aguardada e protegida, fora da transação da busca; duração calculada antes do próprio INSERT. Usar timeout de banco existente, sem retry infinito, preservando sucesso ou erro principal mesmo quando INSERT falha. Não usar fire-and-forget sem lifecycle nem gravar na transação revertida da atividade. Sanitizar por campos/tipos conhecidos, limitar strings a2.000 e tags a20, mascarar padrões reconhecíveis de Bearer/token MCP/JWT/chaves conhecidas também em campos reconhecidos, não guardar cabeçalhos, erros crus ou respostas. Payload `{ arguments, isError, resultCount }`; contagem matches/projetos/1 para registro bem-sucedido, zero para erro. Os IDs são do contexto e as FKs nullable/ON DELETE SET NULL existentes são preservadas; exclusão concorrente que cause erro no INSERT é falha secundária.

Adicionar `dist-test/src/mcp/*.spec.js` ao runner unitário atual. Reutilizar banco temporário, guards reais, S3 fake e FakeGenkit no runner de integração. Criar vetores unitários com similaridades distintas, dois usuários, ambientes cruzados, múltiplos estados de documentos e tokens de cada permissão. Provar SET LOCAL na mesma conexão e ausência de configuração residual depois; testar rollback,401,405,403, parse/schema, auditoria uma vez, CAS, lock entre instâncias e falhas parciais. Testes automáticos não usam serviços pagos nem credenciais reais.

**Alternatives considered**: logger com erro cru expõe segredos; auditar somente sucessos perde recusas; replicar identidades nos argumentos é desnecessário e inseguro; contar chunks em projetos muda o contrato. Sem nova migration.

**Sources**: schema de auditoria, fixtures e runner atuais; [node-postgres: queries e parâmetros](https://node-postgres.com/features/queries), [Drizzle](https://orm.drizzle.team/docs/sql).

## R9 — Validação do cliente e limites da pesquisa

**Decision**: testes automáticos usam o SDK Client1.32.2 com StreamableHTTPClientTransport real contra a aplicação de teste. O roteiro manual usa curl com protocolo2025-11-25 e MCP Inspector2.18.0, versão consultada no registry. Inspector requer Node `^22.23.4 || ^24.22.1 || >=26.12.1`; a `.nvmrc` do repo24.22.3 atende, mas Node24 anterior a24.22.1 não atende esse cliente. Usar modo proxy/cliente de máquina e conferir a negociação compatível2025-11-25, sem assumir que `initialize` representa a geração mais nova do protocolo.

O registro real de escrita, recuperação com corte0,65, auditoria e isolamento continua obrigatório na implementação. A pesquisa do SDK isolado prova viabilidade de integração e ABI, não certifica a feature que ainda será construída.

**Alternatives considered**: depender somente de curl sem schemas/client impede conferir integração; instalar Inspector sem versão deixa o roteiro sujeito a mudanças; tratar JSON de Claude Code como configuração universal de Cursor/Windsurf introduz promessa não verificada.

**Sources**: [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector), [registry Inspector2.18.0](https://registry.npmjs.org/@modelcontextprotocol/inspector/2.18.0), metadados SDK e configuração Node do projeto.
