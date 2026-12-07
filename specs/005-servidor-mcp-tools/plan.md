# Implementation Plan: Spec 05 — Servidor MCP & Tools Core

**Branch**: `feat/genkit` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: `specs/005-servidor-mcp-tools/spec.md` e [restrições do pedido](constraints.md).

**Estado**: implementação e aceite concluídos, 66/66 tarefas. C1 remediado pela emenda constitucional 3.0.0 aprovada em 2026-12-06. Ciclo real executado pelo operador e conferência posterior somente de leitura consolidados em [validation.md](validation.md). O setup retornou o identificador lógico `BRANCH=005-servidor-mcp-tools`; o branch Git real continua `feat/genkit`. Nenhum branch foi criado ou trocado.

## Summary

Entregar `POST /mcp` remoto com Streamable HTTP stateless e as ferramentas `search_memory`, `log_work` e `list_projects`. Autenticar por `McpTokenGuard`, autorizar cada operação pelo contexto do token e auditar cada invocação core válida no nível do protocolo, inclusive rejeições de argumentos, sem substituir o resultado principal por erro de auditoria.

Fixar `@modelcontextprotocol/sdk@1.32.2` e a revisão de smoke `2025-11-25`; usar Zod4 já compartilhado, texto JSON e `structuredContent` equivalentes. Cada requisição recebe servidor e transporte próprios. O dispatcher público de tools/call controla validação, autorização, execução e uma auditoria final.

Busca usa embeddings de consulta da Spec04 e SELECT vetorial parametrizado dentro de transação com SET LOCAL. O diário usa parser/serializer da Spec03, append com ETag CAS e trava PostgreSQL por diário, mantida até terminar a ingestão normal da Spec04. A fonte da verdade continua sendo o R2; falhas parciais são explícitas, sem rollback fictício entre armazenamento e índice.

## Technical Context

**Language/Version**: TypeScript5.9.3 estrito; Node24 e npm11. `.nvmrc`24.22.3 atende também ao Inspector2.18.0; manter CommonJS/Node16 module resolution da API e os contratos portáveis do shared.

**Primary Dependencies**: NestJS11.2.12/Express, `@modelcontextprotocol/sdk`1.32.2 novo e fixado, Zod4.6.7, Drizzle0.45.4, pg8.23.1, AWS S3 SDK já instalado, Genkit1.44.0 e `EmbeddingService` existentes. Não migrar schemas Genkit em `zod-genkit`.

**Storage**: PostgreSQL17/pgvector0.8+ e Cloudflare R2 existentes. Reutilizar seis tabelas; nenhuma migration prevista. Pool principal atual max10; um pool dedicado max2 por processo para advisory locks de diário, sem transação aberta durante chamadas externas.

**Testing**: `node:test`/`node:assert`, compilação `tsc -p tsconfig.test.json`, SDK Client real contra Nest de teste, PostgreSQL temporário, S3/embeddings fake nos testes automáticos; MCP Inspector2.18.0/curl/cliente real para aceite externo.

**Target Platform**: serviço Node de longa duração, local e deploy remoto em origem única da API; sem publicar infraestrutura nesta fase. Produção deve preservar Host público canônico e HTTPS já previsto no ambiente.

**Project Type**: backend de monorepo npm Workspaces, servidor MCP remoto e contratos compartilhados; sem frontend.

**Performance Goals**: até dez matches por padrão, máximo público vinte; nenhuma geração de consulta em chamadas negadas; reindexação imediata após append, sem debounce; limitar rebase a três tentativas e locks por aquisição não bloqueante. Não foi solicitado um SLO de latência geral: medir chamadas e não prometer percentis sem benchmark. Busca mantém transação curta e timeouts de consulta atuais de2s.

**Constraints**: isolamento por usuário/ambiente antes de I/O de domínio; read/write independentes; busca vetorial pura, corte padrão0,65 e SET LOCAL strict_order; 768d/L2; preservação de frontmatter e conteúdo; zero força implícita; auditoria sanitizada; recursos por request liberados; nenhuma antecipação das Specs06–07.

**Scale/Scope**: uso pessoal em várias máquinas e múltiplos usuários isolados já suportados pelo modelo; exatamente três ferramentas, um endpoint MCP, até duas operações de diário simultâneas por processo em chaves distintas; uma operação por diário entre instâncias enquanto a trava está mantida. Sem fila durável, ledger de deduplicação ou novas tabelas.

## Constitution Check

_Gate de desenho reavaliado em 2026-12-06 contra a [constituição 3.0.0](../../.specify/memory/constitution.md), após a emenda aprovada para resolver C1 da análise da Spec 05. A coluna anterior registra o conflito identificado sob a versão 2.0.0._

| Princípio/invariante                | Antes da remediação (2.0.0) | Após a emenda (3.0.0) | Evidência no desenho                                                                                                |
| ----------------------------------- | ----------------- | ------------- | ------------------------------------------------------------------------------------------------------------------- |
| I — R2 como fonte da verdade        | PASS              | PASS          | Salvar Markdown antes da ingestão; erro parcial distingue arquivo e índice                                          |
| II — Busca vetorial pura            | CONFLITO C1       | PASS          | Padrão 10, máximo público 20 e efetivo min(20, MCP_MAX_SEARCH_LIMIT), com rejeição de limites incompatíveis; embedding antes de tx, SET LOCAL+SELECT no mesmo tx, filtros no SQL e sem FTS/RRF |
| III — Usuário, ambiente e permissão | PASS              | PASS          | Guard MCP exclusivo; contexto por request; autorização antes de domínio; filtro obrigatório e chave do proprietário |
| IV — Hashes e força explícita       | PASS              | PASS          | log_work chama ingestão normal sem force; recuperar índice não reapenda conteúdo                                    |
| V — Tipagem e contratos             | PASS              | PASS          | Schemas Zod4 de inputs/outputs/erros no shared, integração SDK pesquisada sem casts para esconder incompatibilidade |
| VI — Escopo incremental             | PASS              | PASS          | Reutilizar Specs01–04; apenas MCP, auditoria, três tools e guia; sem schema/fila/web                                |
| VII — Estilo e gates centralizados  | PASS              | PASS          | Configurações da raiz, novo glob de .spec, lint/format e builds previstos no aceite                                 |
| SQL/storage e lifecycle             | PASS              | PASS          | Mesmas seis tabelas, SQL parametrizado, CAS, pools limitados e encerrados; sem transação longa externa              |

A emenda constitucional 3.0.0 foi aprovada para permitir o máximo público de vinte resultados, preservando dez como padrão, configuração explícita válida e corte padrão 0,65. Ela resolve C1 e substitui a conclusão anterior de que nenhuma emenda seria necessária. Não há exceção adicional pendente. A revisão pós-design é documental e não equivale à execução dos gates de implementação. Checklist de requisitos16/16 consultada somente para qualidade, sem modificar seus marcadores.

## Project Structure

### Documentation (this feature)

```text
specs/005-servidor-mcp-tools/
├── spec.md
├── constraints.md
├── checklists/requirements.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── mcp-http.openapi.json
    ├── mcp-tools.schema.json
    ├── mcp-tools.md
    └── internal-services.md
```

`tasks.md` será criado por `$speckit-tasks`, fora desta fase. Evidências de implementação serão registradas em `validation.md` durante execução, sem criar resultados fictícios agora.

### Source Code (repository root)

```text
apps/api/src/
├── app.module.ts                         # importar McpModule
├── configure-http.ts                     # preservar no-store, sem CORS amplo
├── mcp/
│   ├── mcp.module.ts
│   ├── mcp.controller.ts
│   ├── mcp-server.factory.ts
│   ├── mcp-tools.service.ts
│   ├── mcp-tools.service.spec.ts
│   ├── mcp-audit.service.ts
│   ├── mcp-audit.service.spec.ts
│   ├── mcp-daily-lock.service.ts
│   ├── mcp-http-policy.ts
│   └── mcp-tool.error.ts
└── storage/
    ├── r2-storage.service.ts              # ifMatch e classificação de conflitos/ambiguidade
    ├── r2-storage.service.spec.ts
    ├── note-parser.service.ts            # parseMarkdownNoteForUpdate
    └── note-parser.service.spec.ts
apps/api/test/
├── unit/
│   ├── mcp-contract.test.ts
│   ├── mcp-environment.test.ts
│   └── mcp-sdk-compatibility.test.ts
├── integration/
│   ├── mcp-http.test.ts
│   ├── mcp-search.test.ts
│   ├── mcp-diary.test.ts
│   └── mcp-audit.test.ts
└── support/
    ├── auth-app.ts                       # override do pool de locks em banco temporário
    └── mcp-fixtures.ts
packages/shared/src/
├── env.schema.ts                         # quatro variáveis MCP e validações cruzadas
├── index.ts
└── schemas/mcp-tools.schema.ts
apps/api/package.json                     # SDK fixado e glob src/mcp/*.spec.js
package-lock.json
.env.example
```

**Structure Decision**: ampliar os módulos existentes com um McpModule sem dependências circulares. Ele importa AuthModule, StorageModule, AiModule e IngestionModule; usa DatabaseModule global. McpDailyLockService possui o pool de locks e seu shutdown; não exportar PG_POOL privado do DatabaseModule apenas para manter locks no pool principal.

## Phase 0 — Research

Concluída em [research.md](research.md), decisõesR1–R9. Três agentes pesquisaram SDK/transporte, diário/storage e busca/auditoria, com fontes primárias e probes temporários de compatibilidade. Questões de SDK/Zod, invalidação antes da auditoria, origem canônica, CAS/retries, concorrência e parametrização foram resolvidas.

Provas de pesquisa: compilação do SDK com Zod4 do projeto; handshake stateless e notificações/cleanup isolados; compilação de SQL Drizzle para array/vetor; tipagem S3 IfMatch. Não são execução de testes do McpModule ainda inexistente.

## Phase 1 — Design & Contracts

### 1. Contratos e configuração

- Schemas de entrada/saída/erro em shared, Zod4; inferir os tipos públicos deles e reusar docTypeSchema. Valores desconhecidos não selecionam proprietário nem entram na auditoria. Aparar entradas, normalizar somente ambiente para lowercase; projeto é filtro exato após trim.
- Validar datas reais0001–9999, fuso reconhecido e `defaultLimit <= min(20, configuredMax)` na configuração. Quatro novas variáveis recebem os padrões do pedido; não tornar storage smoke/seed dependentes da configuração MCP.
- [Contrato de ferramentas](contracts/mcp-tools.md), [schemas](contracts/mcp-tools.schema.json), [HTTP](contracts/mcp-http.openapi.json) e [serviços internos](contracts/internal-services.md) definem campos, códigos e lifecycle. JSON Schema documenta a forma; refinamentos de calendário, autorização e contagens são aplicados pelos schemas/serviços compartilhados.

### 2. Transporte e dispatcher

- Criar servidor/transporte por POST, conectar e delegar req.body já parseado. `enableJsonResponse:true`, sem sessão, no-store, resposta controlada pelo SDK. Cada POST contém uma mensagem: arrays/batches são recusados com400 antes de criar o servidor, mantendo a revisão de protocolo escolhida.
- Origin/Host são comparados às URLs confiáveis já configuradas, sem aceitar forwarded headers como autorização. GET/DELETE recebem McpTokenGuard e retornam405 para credenciais válidas. Configuração local usa localhost igual ao callback; browser MCP direto fora das origens permitidas não é habilitado.
- Registrar as três ferramentas com schemas para descoberta; depois substituir tools/call pela API pública de handler. Uma função de invocação inicia cronômetro, valida input, autoriza, chama serviço, valida output, monta texto+structuredContent e tenta uma única auditoria em finally. O próprio serviço mantém autorização como defesa para chamadas internas, sem auditar novamente.
- Chamada de ferramenta conhecida com input de negócio inválido gera `isError:true` auditado. Envelope inválido, nome desconhecido e método JSON-RPC não suportado são erros de protocolo, sem fingir invocação core. Não anunciar resources/prompts/tasks nem aceitar task augmentation nesta spec.
- Instalar cleanup antes de connect/handleRequest; encerrar no finish/close/erro uma única vez, sem dupla escrita quando headers já foram enviados. Após início de escrita externa, desconexão não autoriza repetir append; finish do handler ainda deve executar finally e liberar trava.

### 3. Busca e projetos

- McpToolsService valida permissões e ambiente antes de chamar EmbeddingService.embedQuery. Não abre transação durante geração de vetor.
- Uma transação Drizzle executa SET LOCAL e a consulta vetorial do pedido. Valores ligados por parâmetros; array de ambientes usa `sql.param`, vetor JSON usa `::vector`; ORDER BY é distância ASC, não expressão inversa.
- Filtrar usuário, indexed, ANY(ambientes), filtros opcionais e corte no mesmo SQL. Mapear coluna date para texto; arredondar saída depois do corte. Não prometer recall global exato de HNSW.
- Listagem consulta documents diretamente e conta documentos, não chunks. Retorna todos os ambientes autorizados do token mais grupos filtrados e timestamp ISO.

### 4. Diário: fluxo coordenado

1. Validar input e write; normalizar/autorizar ambiente e validar calendário; capturar um instante e gerar caminho com parser existente.
2. Adquirir lock não bloqueante pelo diário em conexão de pool dedicado max2. Contenção retorna DAILY_LOG_BUSY antes de GET/PUT.
3. Ler o objeto. Só ausência confirmada permite criação. Para existente, usar API de edição do parser e exigir ambiente canônico exato, preservando todos os campos explícitos.
4. Mesclar tags e append da entrada congelada. PUT novo com createOnly, PUT existente com ifMatch de ETag forte; nenhum fallback incondicional.
5. Somente conflito definitivo de uma tentativa SDK permite reler e refazer o merge; máximo três tentativas totais. Erros ambíguos geram WRITE_OUTCOME_UNKNOWN, sem reapendar.
6. Com PUT confirmado, chamar ingestFile uma vez, sem force, ainda sob o lock. indexed/skipped permitem sucesso e indexedChunks=totalChunks; failed/ignored/exceção viram INDEXING_FAILED com saved:true e indexed:false.
7. Finalmente liberar advisory lock na mesma conexão e devolver/destruir cliente com segurança. Falha de liberação destrói a conexão e emite aviso; não converte um PUT já confirmado em saved:false.

O lock garante ordem entre escritores MCP cooperantes e CAS protege contra mudança concorrente externa antes do PUT. Não existe promessa de bloquear editor/cliente externo que escreve incondicionalmente depois, nem de tolerância distribuída perfeita sob partição de rede. Se a conexão do lock é perdida, a operação deve interromper novas etapas, declarar estado parcial/indeterminado conforme a etapa e exigir reconciliação pela nota salva, sem anunciar sucesso sob lock perdido.

### 5. Auditoria e erros

- McpAuditService monta payload `{arguments, isError, resultCount}` por lista de campos/tipos; trunca strings a2.000, limita tags a20 e mascara padrões reconhecíveis de segredo. Descartar extras, headers e resultados, também na recusa de input.
- Uma tentativa INSERT independente, aguardada e com timeout de2s do pool existente; catch/warn sanitizado preserva sucesso ou erro principal. latencyMs mede a invocação antes do INSERT. Não prometer ausência de atraso de rede de log nem retenção garantida quando a auditoria está indisponível.
- Distinguir rejeição de autorização, erro de dependência, conflito de diário, resultado de escrita desconhecido e arquivo salvo/indexação falha. Não retornar erros crus do SDK, SQL ou frontmatter com conteúdo pessoal.
- Descrever em log_work que repetir a chamada cria nova entrada. Recuperar erro de indexação com ingestão da nota, não repetindo automaticamente a escrita.

## Validation Strategy & Sequence

A ordem abaixo orienta a futura geração de tarefas; não é a lista de tarefas executada.

| Etapa         | Escopo e prova                                                                                                    | Requisitos                                         |
| ------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Fundação      | Instalar SDK exato, contratos/env, ABI Zod4, exports e glob de testes                                             | FR-005/006/009/012/028/031                         |
| Conexão       | Guard real, init/list/call/notificação, stateless, Host/Origin,405 e cleanup                                      | FR-001/002/026/027; SC-001/002                     |
| Leitura       | SET LOCAL mesma tx, corte/limites, isolamento, ausência de resultados, listagem/contagens                         | FR-003/004/007/008/010/011/021/022; SC-002/003/006 |
| Escrita       | Parser de edição, data/fuso, CAS, lock entre instâncias, indexação e falha parcial                                | FR-013–020; SC-004/005/008                         |
| Auditoria     | Sucesso, recusa de schema/permissão/escopo, FK/INSERT falho, truncamento e segredo                                | FR-023–025; SC-007/008                             |
| Operação real | Inspector/cliente com token read/write, diário de controle, consulta seguinte e auditoria; duas identidades reais | FR-029/030; SC-004/006/009                         |
| Fechamento    | Suites completas, build shared/API, lint:fix/format e lint/format:check, evidências e escopo                      | FR-031/032; SC-010                                 |

Testar duas camadas separadamente: unitários sem PostgreSQL externo e integrações com PostgreSQL temporário/guards reais e R2/Gemini fake. Vetores unitários determinísticos representam similaridades distintas e casos perto do corte; Não fazer assertions frágeis de plano HNSW em tabelas pequenas. O runner precisa descobrir explicitamente os novos .spec.

Fixtures do pool de locks devem apontar para o banco temporário do teste, nunca para o DATABASE_URL real da máquina. Para teste entre instâncias, usar dois contextos Nest/pools independentes contra esse mesmo banco. Adquirir lock externo e confirmar DAILY_LOG_BUSY; executar escrita em sequência/retry explícito depois da liberação para confirmar preservação e ordem de índice. Testar um segundo diário em paralelo para mostrar que a trava não é global.

Aceites reais exigem dados controlados, chave Gemini e token MCP válidos; não usar --force implicitamente, não alterar notas pessoais alheias ao teste e não guardar tokens nos artefatos. Falta de ambiente ou evidência mantém o aceite operacional identificado como pendente; o fechamento da implementação deve registrar separadamente logs verificados e confirmação manual do operador, quando aplicável.

## Complexity Tracking

Nenhuma violação constitucional. O pool de locks limitado e o CAS são a complexidade mínima escolhida para duas garantias diferentes: serializar gravação+indexação entre máquinas e detectar alterações externas do objeto. Não há nova tabela, fila, transação distribuída, Redis ou framework adicional.

## Resultado da revisão pós-design

Gates de arquitetura: PASS sob a constituição 3.0.0, após remediação de C1 pela emenda aprovada; sem esclarecimento bloqueante ou exceção adicional. [Pesquisa](research.md), [modelo](data-model.md), [contratos](contracts/mcp-tools.md), [quickstart](quickstart.md) e [tarefas](tasks.md) definidos. Nenhum código de produção, dependência, banco ou .env foi alterado no planejamento; nenhum aceite real da Spec005 foi anunciado. Implementação e aceites posteriores consolidados em [validation.md](validation.md).

## Estado da implementação

Endpoint stateless, três ferramentas, auditoria e integração ao AppModule entregues. Instalação, builds, 121 testes unitários, 33 integrações, lint e formatação aprovados. Inspector 2.18.0 e SDK Client 1.32.2 comprovaram descoberta e auditoria no AppModule real com PostgreSQL temporário e duas identidades de teste, sem acesso a R2/Gemini. T065 concluída com criação/append reais e recuperação imediata fornecidos pelo operador (similarity0.8198); leituras restritas confirmaram arquivos, tags, chunks, escopo de projetos e cinco auditorias. T066 concluída após consolidar essas fontes, sem novas escritas R2 ou embeddings pelo agente.
