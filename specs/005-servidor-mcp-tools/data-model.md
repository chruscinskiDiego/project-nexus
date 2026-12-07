# Phase 1 — Modelo de dados e estados

**Spec**: [Servidor MCP & Tools Core](spec.md). **Estado**: desenho, sem migrations novas.

## 1. Dados persistidos reutilizados

| Entidade existente | Relações/campos usados                                                              | Invariantes nesta spec                                                             |
| ------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| users              | id, isActive                                                                        | Identidade somente do token validado; usuário inativo não invoca ferramentas       |
| mcp_tokens         | id, userId, allowedEnvironments, permissions, isActive, expiresAt                   | read/write independentes; contexto por request; segredo nunca na auditoria         |
| documents          | id, userId, r2Key, title, environment, project, docType, docDate, status, updatedAt | Busca/lista só indexed e escopo permitido; r2Key físico preservado                 |
| document_chunks    | documentId, headingPath, content, embedding                                         | Matches por chunk; vetor768d e L2 reutilizado; não conta chunks como documentos    |
| mcp_audit_logs     | userId, tokenId, toolName, payload, latencyMs, createdAt                            | INSERT por invocação conhecida; falha é secundária; IDs exclusivamente do contexto |
| Objeto Markdown R2 | chave, conteúdo, ETag forte                                                         | Fonte da verdade; criar com ausência condicional e atualizar somente versão lida   |

`mcp_audit_logs.user_id` e `token_id` permanecem nullable com ON DELETE SET NULL; uma invocação autenticada fornece ambos no INSERT. Não fortalecer FK/nulabilidade nesta spec. Exclusões concorrentes podem fazer o INSERT falhar e devem preservar a resposta principal. `document_links` não é usado.

## 2. Entidades de contrato e validação

### McpAuthContext

`userId`/`tokenId` UUID; `allowedEnvironments` não vazio, único e canônico conforme Spec02; permissions read e/ou write. O guard verifica token e usuário a cada requisição. Nenhum schema de ferramenta contém um seletor de identidade.

### SearchMemoryInput / SearchMemoryResult

Consulta após trim de2–1.000; environment1–60 e project1–100 opcionais; docType do enum existente; limit inteiro1–20; minSimilarity finito0–1. Limite efetivo também considera máximo operacional configurado; padrão não pode excedê-lo.

Resultado `{ count, matches }`; count é tamanho da lista, máximo20. Cada match tem documentId UUID, title, r2Key, environment, project nullable, docType, docDate nullable, headingPath nullable, content e similarity numérica. A similaridade da saída é arredondada a quatro casas depois do corte; números JSON não preservam zeros finais.

Relação: uma nota pode gerar vários matches. Nenhuma deduplicação por documento é prometida. Nada é devolvido de documentos pending/failed mesmo que chunks antigos estejam persistidos. Uma busca sem resultados é sucesso vazio; falha externa é erro.

### LogWorkInput / LogWorkResult

Resumo após trim de3–8.000; ambiente obrigatório1–60, projeto opcional1–100, data opcional gregoriana YYYY-MM-DD dos anos0001–9999, tags opcionais até20 strings com trim e mínimo1. Tag sem limite de tamanho de domínio mantém o contrato original; a cópia auditada é truncada.

Resultado: r2Key, relativePath, date, environment, project nullable, createdNewFile e indexedChunks inteiro não negativo. `project` descreve o registro, não o metadado global do diário. `createdNewFile` reflete a escrita final efetivamente confirmada: após conflito com outro criador e merge de arquivo existente, é false. `indexedChunks = ingestionResult.totalChunks`, inclusive quando a ingestão retorna skipped.

### ProjectSummary / ListProjectsResult

Input: environment opcional1–60 após trim. Output `{ allowedEnvironments, projects }`. Cada projeto é par environment/project, documentCount positivo e lastUpdatedAt ISO. Grupos vêm de documentos indexed do usuário com project não nulo; contagem não usa chunks. Ordenação por environment ASC e MAX(updatedAt) DESC; empates não têm ordenação adicional prometida.

### McpToolError

Objeto de erro compartilhado, descrito em [contrato](contracts/mcp-tools.md). Códigos estáveis, mensagem sanitizada e estágio. Em log_work, incluir saved boolean/null e indexed boolean quando há estado de persistência relevante; caminhos somente após validação de escopo. `saved:null` significa resultado desconhecido, não ausência confirmada. Falhas não se passam por um dos schemas de sucesso.

## 3. Diário: composição e preservação

Chave física: `{userId}/{relativePath}`. Caminho gerado pelo parser: `[R2_VAULT_ROOT/]{environmentSlug}/diario/{YYYY}/{YYYY-MM-DD}.md`. A raiz configurada preserva espaços e case; somente o helper existente determina a parte física do ambiente. O slug físico não amplia autorização do ambiente lógico.

Novo frontmatter: título `Diário ${date}`, environment canônico autorizado, type daily-log, date e tags. Sem project global inicial. Corpo com `# Diário ${date}` e registros `## HH:mm — projeto` ou `## HH:mm`.

Arquivo existente: interpretar e validar sem reconstruir metadados a partir de inferências. `parseMarkdownNoteForUpdate` retorna ParsedNote e frontmatter explícito. Preservar title/environment/project/type/date/extras, mesclar tags em ordem por igualdade exata após trim e anexar ao corpo. Comentários e formato YAML não têm garantia byte a byte; valores e conteúdo anterior são preservados conforme serializer existente.

O environment declarado deve corresponder exatamente ao canônico da chamada. Frontmatter `Pessoal` não é silently convertido para `pessoal`: rejeitar e orientar ajuste no Obsidian para garantir recuperação com filtros exatos. Campos existentes incompatíveis não são corrigidos silenciosamente.

### Registros de vários projetos

Um diário de ambiente/data reúne entradas de projetos distintos. Projeto do input afeta o subtítulo e o resultado de log_work; não sobrescreve frontmatter.project. Portanto:

- novo diário com project global ausente é pesquisável pelo ambiente, mas não pelo filtro de um projeto específico;
- não contribui para list_projects até possuir project global explícito;
- diário existente com project global o preserva; isso classifica a nota inteira, não cada entrada;
- não há nova entidade/tabela de entradas ou indexação por projeto de cada registro nesta spec.

## 4. Estados de uma invocação de log_work

| Estado                   | Evento                                                         | Próximo estado / resposta                                                  |
| ------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------- |
| recebido                 | Input/permissão/ambiente/data inválidos                        | rejected; sem lock/R2/embedding; erro auditado                             |
| autorizado               | Lock do diário ocupado                                         | busy; DAILY_LOG_BUSY, saved:false, indexed:false                           |
| locked                   | Objeto ausente confirmado                                      | composing-new; PUT IfNoneMatch:*                                           |
| locked                   | Objeto existente válido com ETag forte                         | composing-append; PUT IfMatch:ETag                                         |
| locked                   | Leitura inválida/incompatível/sem ETag                         | rejected; sem PUT, erro seguro                                             |
| writing                  | 412 definitivo, uma tentativa SDK, ainda abaixo de três ciclos | Reler e recompor mesma entrada com mesmo instante                          |
| writing                  | Terceiro conflito definitivo                                   | conflict; DAILY_LOG_CONFLICT, saved:false                                  |
| writing                  | Timeout/resposta perdida/retry ambíguo                         | unknown; WRITE_OUTCOME_UNKNOWN, saved:null, indexed:false; sem novo append |
| writing                  | PUT confirmado                                                 | saved; iniciar ingestFile normal uma vez                                   |
| saved                    | Ingestão indexed ou skipped                                    | completed; sucesso com totalChunks                                         |
| saved                    | Ingestão failed, ignored ou exceção                            | partial; INDEXING_FAILED, saved:true, indexed:false                        |
| qualquer estado com lock | Encerramento normal/erro                                       | finally libera lock/cliente; auditoria preserva resultado principal        |

A falta de confirmação da indexação não prova que nenhum efeito ocorreu; indexed:false significa que a ferramenta não confirmou o índice atualizado. Não remover objeto para tentar rollback distribuído. Recuperar indexação via nota salva, sem repetir o append.

## 5. Concorrência e recursos transitórios

**McpDailyLock** não é tabela. É advisory lock de sessão PostgreSQL em conexão do pool dedicado max2. Chave estável baseada em namespace de domínio e r2Key já validada; colisão de hash apenas serializa chaves adicionais, não troca o usuário usado para I/O.

- Adquirir com pg_try_advisory_lock; sem espera por outra sessão no mesmo diário. Pool acquisition é limitada a2s.
- Manter da primeira leitura ao resultado da ingestão; não abrir transação SQL longa externa.
- Usar exatamente a mesma conexão para unlock; destruir conexão em falha de liberação e fechar pool no shutdown.
- Busy não salva nada; cliente pode tentar nova invocação depois. Em dois sucessos concorrentes, uma chamada pode primeiro receber busy e ser repetida explicitamente após a outra terminar.
- Lock protege escritores MCP cooperantes; CAS ainda verifica versão alterada por Obsidian. PUT externo posterior e CLI não coordenado não fazem parte da serialização prometida.
- Não assegurar sucesso após perda da conexão de lock; interromper novas etapas e retornar estado parcial/indeterminado. Partições exigem reconciliação, não sucesso presumido.

**Snapshot de objeto**: conteúdo e ETag retornados pelo mesmo GET. ETag não é identidade do escritor nem idempotency key. O tradutor de erro deve distinguir conflito definitivo de resultado desconhecido antes que detalhes do SDK sejam descartados.

**Instante de invocação**: Date capturado uma única vez; componentes locais por Intl com calendário gregoriano/dígitos latinos/hourCycle h23. Congelado entre retries; data explícita substitui só a data do arquivo.

## 6. Auditoria

Payload: `{ arguments: sanitizedArgs, isError: boolean, resultCount: integer >= 0 }`. Ferramenta é um dos três nomes core conhecidos; latencyMs inteiro não negativo, calculado antes de INSERT e createdAt do banco.

Sanitização por lista de campos e tipos, strings limitadas a2.000, tags até20, máscara de padrões reconhecíveis de token/Bearer/JWT/chave. Nenhum header, identidade enviada no input, resultado de busca ou erro cru. Inputs de negócio inválidos também são sanitizados sem assumir que safeParse passou.

Auditoria ocorre fora das transações de domínio. Uma tentativa aguardada com timeout limitado mantém resposta de sucesso/erro se o log falhar. Falha gera aviso genérico, sem fila/retry durável. Malformação de protocolo e nomes desconhecidos não criam falsa invocação core; inicialização/listagem de tools não são chamadas de domínio.

## 7. Configuração e persistência

Quatro variáveis MCP em shared/env e .env.example: corte0,65, defaultLimit10, maxLimit20 e timezone America/Sao_Paulo. Faixas são as do pedido; máximo público continua20 e há validação cruzada do defaultLimit. Host/Origin derivam de URLs canônicas existentes, sem novo segredo ou allowlist aberta.

Não há migration, tabela de sessão, tabela de lock, tabela de entradas de diário ou armazenamento de embeddings de consulta nesta spec. Documentos/chunks continuam sendo atualizados atomicamente pela Spec04; queries apenas consultam esse espelho.
