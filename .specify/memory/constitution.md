<!--
Sync Impact Report — material temporário para revisão; remover antes do commit.
Versão: 2.0.0 → 3.0.0 (MAJOR: flexibilização do teto normativo de dez resultados).
Motivação: o responsável aprovou em 2026-12-06 a remediação de C1 da análise da Spec 05,
preservando o máximo público solicitado de vinte resultados e o padrão de dez.
Princípio modificado: II. Busca vetorial pura com pré-filtragem relacional (título preservado);
a regra de limite referenciada pelo princípio é detalhada na seção de search_memory.
Princípios I e III–VII: preservados. Seções adicionadas/removidas: nenhuma.
Máximo efetivo min(20, MCP_MAX_SEARCH_LIMIT), configuração explícita válida e rejeição de
limites incompatíveis formalizados; corte padrão 0,65, filtros e SET LOCAL preservados.
Impacto: FR-008/009/028 e SC-003 da Spec 05; reavaliar Constitution Check e referência
de governança das tarefas. Spec, contratos e testes planejados já preveem o máximo vinte.
Sem migration, alteração de dados ou reabertura dos aceites das Specs 01–04.
Templates e comandos: inalterados; consultam a constituição vigente em runtime.
Nenhum placeholder ou TODO de governança pendente.
-->

# Nexus Constitution

## Core Principles

### I. Armazenamento desacoplado da indexação

O Cloudflare R2 DEVE ser a fonte única da verdade para arquivos Markdown, PDFs, imagens e
áudios. O PostgreSQL DEVE funcionar como espelho lógico indexado, com `r2_key` como referência
única ao objeto. Git e GitHub NÃO DEVEM ser utilizados como armazenamento de binários ou
arquivos pesados. A separação mantém a persistência dos arquivos independente da indexação.

### II. Busca vetorial pura com pré-filtragem relacional

A recuperação de memória DEVE utilizar exclusivamente similaridade de cosseno com pgvector,
índice HNSW e filtros relacionais de usuário, status e ambiente. Toda consulta vetorial com
esses filtros DEVE usar transação e `SET LOCAL hnsw.iterative_scan = strict_order;`.
`pg_trgm`, `tsvector`, índices de Full-Text Search e fusão por RRF NÃO DEVEM integrar a
arquitetura atual. A busca DEVE cumprir os filtros, o corte de similaridade e o limite
definidos nesta constituição.

### III. Isolamento estrito por usuário e escopo

Nenhum dado de usuário DEVE ser lido ou gravado sem validação explícita de `user_id`.
No acesso MCP, a autorização DEVE validar também os ambientes de `allowed_environments`
e as permissões do token. Esse isolamento DEVE alcançar documentos, chunks, vínculos,
storage e ferramentas MCP. Autenticação do Control Plane e autenticação MCP DEVEM usar
guards separados. O Bearer Token completo DEVE ser exibido somente uma vez, na criação,
e NUNCA persistido em texto puro no banco.

### IV. Idempotência e anti-loop por hash

Toda ingestão normal ou automática DEVE verificar `content_hash`, calculado com SHA-256
do documento, e `chunk_hash`, calculado com SHA-256 de cada chunk, antes de gerar embeddings.
Apenas chunks novos ou alterados DEVEM ser enviados em lote ao modelo; conteúdo inalterado
NÃO DEVE gerar embeddings duplicados.

Excepcionalmente, uma reindexação de manutenção iniciada manualmente, com `force = true`
explícito, PODE regenerar todos os embeddings do documento. Essa opção NÃO DEVE ser
habilitada implicitamente nem por eventos automáticos. Seu uso DEVE constar no trace da
execução.

Ambas as modalidades DEVEM preservar isolamento por usuário, validação dos vetores e
persistência atômica de documentos e chunks. A modalidade normal DEVE manter a proteção
contra loops entre escrita via MCP e eventos do R2.

### V. Tipagem ponta a ponta com Zod

Variáveis de ambiente, frontmatter YAML, fluxos de IA e contratos entre `apps/api` e
`apps/web` DEVEM utilizar schemas Zod centralizados em `packages/shared`. O código DEVE
utilizar TypeScript em modo estrito. O build dos workspaces afetados DEVE concluir sem
erros ou warnings de tipagem, mantendo contratos verificáveis entre as camadas.

### VI. Entrega incremental por camadas de dependência

As especificações DEVEM seguir a ordem oficial 01–07. Cada spec DEVE limitar código e schema
ao escopo previsto para ela. A criação das seis tabelas centrais e do HNSW na Spec 01 é
expressamente parte da fundação; isso NÃO autoriza antecipar os comportamentos das specs
posteriores. O marco prioritário DEVE ser o servidor MCP funcional conectado ao harness,
concluído na Spec 05, antes da automação por eventos e da interface web.

A Spec 03 DEVE entregar o contrato de notas, a inferência de metadados por caminho,
o parser/serializer local de Markdown e frontmatter, o hash de conteúdo e a verificação
isolada do storage. A Spec 04 DEVE reutilizar esses contratos e utilitários ao implementar
chunking, embeddings e persistência indexada; essas operações NÃO DEVEM ser antecipadas
pela Spec 03. A divisão formaliza os pré-requisitos do pipeline sem inverter o roadmap.

### VII. Formatação e lint centralizados e verificáveis

Todo código novo ou modificado em `apps/api`, `apps/web`, `packages` e scripts do projeto
DEVE seguir as configurações compartilhadas da raiz: `eslint.config.mjs`, `.prettierrc`
e `.prettierignore`. Essas configurações DEVEM ser a fonte única das regras; configurações
por workspace NÃO DEVEM introduzir padrões divergentes. Os perfis de ambiente DEVEM
respeitar Node.js no backend e nos scripts, e navegador/JSX/TSX no frontend.

O padrão de formatação DEVE preservar indentação de dois espaços, ponto e vírgula,
preferência por aspas simples, vírgulas finais onde suportadas e largura configurada de
100 caracteres, conforme `.prettierrc`. As regras de espaçamento e linhas em branco
DEVEM seguir o ESLint da raiz e permanecer compatíveis com o Prettier.

Antes de concluir uma spec, `npm run lint` e `npm run format:check`, executados na raiz,
DEVEM terminar com código de saída zero. O lint NÃO DEVE admitir erros nem warnings.
Arquivos de build, dependências, cobertura, arquivos sensíveis e histórico gerado do
Drizzle DEVEM respeitar as exclusões das ferramentas; fontes autorais NÃO DEVEM ser
excluídas apenas para ocultar falhas. Exceções locais de lint DEVEM ter justificativa
explícita junto à regra afetada, preservando requisitos de segurança e comportamento.

Ajustes de estilo DEVEM preservar a lógica da aplicação. Qualquer correção funcional
necessária DEVE ser identificada nas tarefas e nas evidências, com validação apropriada.
A centralização evita divergências entre workspaces e torna o padrão verificável por
qualquer pessoa que execute os comandos da raiz.

## Propósito, fronteiras e restrições técnicas

### Propósito e fronteiras do sistema

O Nexus é um servidor MCP (Model Context Protocol) remoto que opera como segundo cérebro
pessoal para múltiplas máquinas de trabalho com IA (harness). O sistema DEVE manter contexto
contínuo sobre projetos, registros diários e arquivos de referência, classificados por
`environment`, `project`, `doc_type` e `doc_date`.

- **Backend — `apps/api`:** servidor MCP remoto via Streamable HTTP, gestão de usuários e
  tokens, integração com Object Storage, pipeline de ingestão e embeddings e API administrativa.
- **Edição humana:** DEVE ocorrer exclusivamente no Obsidian, sincronizado pelo plugin
  Remotely Save. O frontend React NÃO DEVE recriar um editor de notas no MVP.
- **Control Plane — `apps/web`, Fase 2:** painel para gestão de tokens MCP, auditoria de
  chamadas, observabilidade da ingestão e exploração visual do grafo semântico.
- **Fora de escopo:** indexação estrutural por AST de repositórios de código-fonte bruto.
  A base DEVE permanecer focada em contexto episódico, arquitetura, registros diários e
  notas pessoais.

### Stack tecnológica obrigatória

| Camada | Padrão e restrições |
| --- | --- |
| Monorepo | npm Workspaces em `apps/*` e `packages/*`. Turborepo somente na Spec 07, se necessário. |
| Linguagem e runtime | TypeScript estrito e Node.js; compilação sem erros ou warnings de tipagem. |
| Qualidade de código | ESLint e Prettier centralizados na raiz; perfis Node.js e navegador; `npm run lint` e `npm run format:check` obrigatoriamente aprovados. |
| API e MCP | NestJS com `@nestjs/platform-express`; transporte MCP Streamable HTTP; `DatabaseModule` global com encerramento limpo via `OnApplicationShutdown`. |
| Banco de dados | PostgreSQL 17 e pgvector 0.8+; imagem local obrigatória `pgvector/pgvector:pg17`, com suporte a `hnsw.iterative_scan`. |
| ORM e migrations | Drizzle ORM com `drizzle-orm`, `drizzle-kit` e `pg`; Prisma e TypeORM proibidos; primeira migration DEVE garantir `CREATE EXTENSION IF NOT EXISTS vector;`. |
| Orquestração de IA | Genkit com fluxos tipados por Zod; embeddings de 768 dimensões; `gemini-embedding-001` como modelo padrão de referência. |
| Object Storage | Cloudflare R2 com `@aws-sdk/client-s3`, adotado pelo egress sem custo; arquivos pesados e binários fora de Git/GitHub. |
| Fila de debounce | pg-boss preferencial sobre o PostgreSQL existente; BullMQ permitido mediante justificativa da necessidade de Redis. |
| Control Plane — Fase 2 | Vite, React, Tailwind, shadcn/ui e TanStack Query. Grafo em Canvas/WebGL com `react-force-graph-2d` ou Sigma.js; SVG puro proibido. |

### Modelo de dados: seis tabelas centrais

As migrations da Spec 01 DEVEM estabelecer as seguintes tabelas e invariantes:

| Tabela | Campos e invariantes obrigatórios |
| --- | --- |
| `users` | Identidade Google OAuth com `google_id` imutável, `email` e `is_active`. |
| `documents` | Espelho do R2 com `user_id`, `r2_key` único, `content_hash`, `environment`, `project`, `doc_type`, `mime_type`, `doc_date`, `metadata` JSONB com índice GIN e `status` restrito a `pending`, `indexed` ou `failed`. |
| `document_chunks` | Blocos semânticos vinculados ao documento, com `heading_path`, `chunk_hash` e `embedding vector(768)`; índice HNSW com `embedding vector_cosine_ops` e `WITH (m = 16, ef_construction = 64)`. |
| `document_links` | Arestas entre documentos, com tipo `explicit`, `semantic` ou `entity`, `weight` e restrição `source_document_id <> target_document_id`. |
| `mcp_tokens` | Chaves por máquina com `token_prefix`, `token_hash` SHA-256 único, `allowed_environments`, `permissions`, `is_active` e `expires_at`. |
| `mcp_audit_logs` | Auditoria de todas as chamadas MCP com `user_id`, `token_id`, `tool_name`, `payload` e `latency_ms`. |

Exclusões de documentos DEVEM propagar aos registros dependentes por `ON DELETE CASCADE`.
Vínculos entre documentos DEVEM respeitar o isolamento de usuário e os ambientes autorizados.

### Regras de busca vetorial — `search_memory`

Toda busca DEVE aplicar simultaneamente:

- `d.user_id = $userId`;
- `d.status = 'indexed'`;
- `d.environment = ANY($allowedEnvironments)`.

A consulta DEVE executar dentro de transação com
`SET LOCAL hnsw.iterative_scan = strict_order;`. O corte mínimo padrão DEVE ser
`(1 - (c.embedding <=> $embedding)) >= 0.65`. Os resultados DEVEM ser ordenados por
similaridade de cosseno decrescente. O limite padrão DEVE ser dez resultados. O contrato
público PODE aceitar `limit` inteiro entre 1 e 20, respeitando também o máximo operacional
configurado. O máximo efetivo DEVE ser `min(20, MCP_MAX_SEARCH_LIMIT)`; configurar um máximo
operacional acima de vinte NÃO DEVE ampliar o contrato público. Valores solicitados acima
do máximo efetivo e configurações cujo limite padrão o exceda DEVEM ser rejeitados.
Configuração explícita válida PODE substituir o limite padrão de dez, sem ultrapassar o
máximo efetivo. Esses limites NÃO DEVEM ampliar o escopo autorizado nem reduzir
automaticamente o corte de similaridade.

### Autenticação e autorização

- **Login web:** Google OAuth/OIDC com verificação obrigatória de `ALLOWED_EMAILS` no callback,
  impedindo cadastros não autorizados.
- **Control Plane:** `JwtAuthGuard` DEVE ser exclusivo das rotas administrativas.
- **Servidor MCP:** `McpTokenGuard` DEVE ser exclusivo do MCP e validar hash SHA-256,
  `is_active`, `expires_at`, usuário, ambientes e permissões.
- **Segredo dos tokens:** o valor completo DEVE ser apresentado uma única vez na criação;
  o banco DEVE persistir somente o hash e os metadados previstos, nunca o token em texto puro.

### Contratos de ingestão, storage e IA

- **Chaves no R2:** DEVEM seguir `{user_id}/{relativePath}`, com UUID válido e prefixo
  exato do proprietário conferido antes de qualquer acesso; traversal por segmento `..`
  DEVE ser rejeitado. `relativePath` DEVE preservar a organização física do cofre Obsidian,
  sem exigir um diretório de projeto em toda chave. A convenção física para organização
  por pastas de projeto DEVE ser `{environment}/projetos/{project}/...`, com o alias
  `projects` permitido. O gerador de caminhos de diário DEVE usar
  `{environment}/diario/{year}/{date}.md`; a inferência DEVE reconhecer também `daily`.
  Outras notas podem usar `{environment}/estudos/...` e outras pastas sem projeto, com
  inferência inicial de `project = null`. Valores explícitos válidos de frontmatter DEVEM
  prevalecer sobre a inferência, inclusive para projeto, tipo e data em outros caminhos
  válidos, sem exigir movimentação do arquivo.
  `_anexos/...` DEVE ser permitido sob a raiz do usuário e ter ambiente inferido `shared`.
  Uma nota Markdown diretamente na raiz do usuário DEVE exigir ambiente explícito válido.
  A inferência e os overrides válidos de frontmatter NÃO DEVEM mudar a chave física nem
  conceder acesso a outro proprietário. O diretório remoto do plugin NÃO DEVE substituir
  a validação do prefixo feita pelo backend.
  Uma pasta organizadora opcional do cofre PODE anteceder essa árvore, mediante
  configuração explícita e validada. Nesse caso, a inferência DEVE remover somente
  esse prefixo exato de diretórios da interpretação lógica, preservando a chave física,
  o UUID e o hash. O gerador de caminhos DEVE recolocar o prefixo configurado. A seleção
  local de arquivos no plugin DEVE ser independente do diretório remoto por UUID.
- **Frontmatter YAML:** toda nota Markdown DEVE suportar `environment`, `project`, `type`
  e `date`, validados por schema Zod. Os valores de `type` DEVEM ser `daily-log`,
  `architecture`, `meeting`, `snippet`, `reference` ou `note`. `type` e `date` correspondem
  a `doc_type` e `doc_date` no espelho relacional.
- **Chunking semântico:** documentos Markdown DEVEM ser divididos por cabeçalhos `#`, `##`
  e `###`, preservando `heading_path` em cada chunk. Fatiamento por número fixo de caracteres
  é proibido.
- **Diff incremental:** na ingestão normal ou automática, `content_hash` e `chunk_hash`
  DEVEM ser verificados antes da geração de embeddings; apenas chunks com hash novo ou
  alterado DEVEM ser enviados em lote ao modelo. A reindexação manual de manutenção PODE
  regenerar os embeddings somente nos termos da exceção explícita do princípio IV.
- **Atomicidade:** a atualização de `documents` e `document_chunks` DEVE ocorrer na mesma
  transação, com `BEGIN ... COMMIT`, impedindo persistência parcial.
- **Debounce:** a partir da Spec 06, eventos do R2/Obsidian DEVEM aguardar uma janela de
  30 a 60 segundos antes de disparar o pipeline de embeddings.

## Fluxo SDD, critérios de qualidade e roadmap

### Definition of Done

Uma especificação implementada somente DEVE ser considerada concluída quando atender a
todos os critérios:

1. **Aderência ao escopo:** código e schema DEVEM cumprir a spec atual, sem antecipar
   funcionalidades de specs futuras além do schema explicitamente previsto na fundação.
2. **Ambiente reprodutível:** dependências DEVEM ser resolvidas por `npm install` na raiz;
   infraestrutura local DEVE funcionar com `docker compose up -d`; variáveis DEVEM estar
   documentadas em `.env.example`.
3. **Integridade de migrations:** toda alteração de banco DEVE ser gerada por
   `drizzle-kit generate` e aplicada de forma limpa por `drizzle-kit migrate` em banco zerado.
4. **Verificabilidade isolada:** cada camada DEVE oferecer um meio independente de teste
   antes da integração final, incluindo `GET /health` com validação de pgvector na Spec 01,
   CLI/seed do primeiro usuário e token na Spec 02, parser local, smoke CLI e diagnóstico
   autenticado de storage na Spec 03 e disparo manual de ingestão na Spec 04.
5. **Build limpo:** o build TypeScript dos workspaces afetados DEVE terminar sem erros ou
   warnings de tipagem.
6. **Lint limpo:** `npm run lint` na raiz DEVE terminar com código zero, sem erros ou
   warnings e sem exceções não justificadas para o código do escopo da ferramenta.
7. **Formatação consistente:** `npm run format:check` na raiz DEVE terminar com código
   zero; o código DEVE aderir às configurações compartilhadas previstas no princípio VII.
   Os resultados de lint e formatação DEVEM constar nas evidências de validação da spec.

### Gates de estilo no ciclo SDD

As próximas specs que introduzam ou alterem código DEVEM incorporar o princípio VII aos
critérios de qualidade, independentemente de o pedido da funcionalidade repetir esse padrão.

- **Planejamento:** o Constitution Check DEVE verificar o uso das configurações da raiz,
  o ambiente de cada workspace e a compatibilidade das ferramentas com os novos arquivos.
- **Tarefas:** a lista DEVE prever aplicação do padrão e execução dos dois checks antes
  do aceite final, incluindo os arquivos de API, web, pacotes e scripts afetados.
- **Implementação:** DEVEM ser usados `npm run format` e `npm run lint:fix` quando houver
  correções de estilo. As duas verificações DEVEM ser repetidas após as correções até
  aprovarem juntas; autofix isolado NÃO DEVE ser tratado como evidência de conformidade.
- **Validação e revisão:** `npm run lint` e `npm run format:check` DEVEM ser executados
  na raiz e seus resultados registrados junto aos builds e testes aplicáveis. A spec
  NÃO DEVE ser marcada como concluída enquanto qualquer um desses gates falhar.

A obrigação vale para as próximas entregas e alterações de código. Aceites de specs
anteriores NÃO DEVEM ser reabertos apenas pela adoção desta emenda. Mudanças futuras no
padrão DEVEM seguir a governança da constituição e manter as configurações coerentes.

### Ordem oficial das especificações

| Ordem | Spec | Escopo consolidado |
| --- | --- | --- |
| 01 | Fundação & Banco de Dados | Monorepo npm Workspaces, Docker Compose com `pgvector/pgvector:pg17`, Drizzle ORM, migrations das seis tabelas e HNSW, `DatabaseModule` global e `GET /health`. |
| 02 | Auth, Usuários & Tokens MCP | Google OAuth e `ALLOWED_EMAILS`, geração e revogação de `mcp_tokens`, `JwtAuthGuard`, `McpTokenGuard` e script CLI/seed do primeiro usuário e token. |
| 03 | Storage R2 & Contrato de Notas | `StorageModule` com `@aws-sdk/client-s3`, isolamento por UUID, convenção de paths Obsidian, schemas Zod, parser/serializer local Markdown/frontmatter, inferência, SHA-256, smoke CLI, diagnóstico autenticado e sync inicial via Remotely Save. |
| 04 | Pipeline de Ingestão — Genkit | Reuso do parser e dos contratos da Spec 03, chunking por cabeçalhos, diff incremental por `content_hash` e `chunk_hash`, embeddings, upsert transacional e gatilho manual de depuração. |
| 05 | Servidor MCP & Tools Core | Transporte Streamable HTTP, auditoria em `mcp_audit_logs` e tools `search_memory`, `log_work` e `list_projects`. Marco do MVP utilizável conectado ao harness. |
| 06 | Sync Event-Driven & Debounce | R2 Event Notification / Worker para `POST /webhooks/ingest`, fila de debounce de 30–60 segundos e trava anti-loop por `content_hash`. |
| 07 | Control Plane React & Grafo | App Vite e React com Tailwind/shadcn/ui e TanStack Query, gestão de tokens e logs, observabilidade da ingestão, job de arestas em `document_links`, endpoint `/graph` e visualização Canvas/WebGL. |

## Governance

Esta constituição DEVE prevalecer sobre specs, planos, tarefas e decisões de implementação
incompatíveis com suas regras. Os termos DEVE, DEVEM, NÃO DEVE, NÃO DEVEM e NUNCA expressam
obrigações verificáveis. Preferências com alternativa permitida DEVEM ter a escolha
documentada no plano da spec correspondente.

Toda emenda DEVE registrar motivação, regras afetadas, impacto nas specs e necessidade de
migração ou adaptação. A proposta DEVE ser revisada e aprovada pelo responsável pelo projeto
antes da adoção. Alterações de escopo, stack ou invariantes DEVEM ser formalizadas na
constituição antes de uma implementação que delas dependa.

O versionamento DEVE seguir SemVer: MAJOR para remoção ou redefinição incompatível de
princípios ou governança; MINOR para novos princípios, seções ou ampliação material de
orientações compatíveis; PATCH para correções editoriais e esclarecimentos sem mudança
semântica. A data de ratificação original DEVE ser preservada; cada emenda DEVE atualizar
a versão e a data de última alteração em formato ISO `YYYY-MM-DD`.

Specs, planos, tarefas e revisões de código DEVEM verificar aderência a esta constituição,
incluindo isolamento, contratos, escopo da etapa, formatação/lint e Definition of Done.
Divergências DEVEM ser corrigidas ou tratadas por emenda aprovada antes da conclusão
da spec. Templates e comandos dependentes DEVEM consultar a constituição vigente em runtime.

### Registro de emendas

- **1.1.0 — 2026-12-02:** a pedido do responsável pelo projeto, formaliza o padrão de
  ESLint/Prettier já adotado na raiz como princípio VII e adiciona os gates de lint e
  formatação ao fluxo SDD e à Definition of Done. Impacta o planejamento, as tarefas e
  as evidências das próximas specs. Não exige migration nem alteração de comportamento
  da aplicação. A ratificação original e os princípios I–VI são preservados.

- **1.2.0 — 2026-12-02:** mediante aprovação do responsável para remediar C1/C2 da análise
  da Spec 03, formaliza parser/serializer local, inferência e hash nessa entrega, com reuso
  na Spec 04. Explicita a gramática `{user_id}/{relativePath}` e a árvore Obsidian com
  agrupador de projetos, diários, notas sem projeto e anexos, mantendo o UUID obrigatório
  e os controles de acesso do princípio III. Amplia os contratos e o roadmap sem remover
  princípios ou mudar os gates de qualidade. Impacta os artefatos da Spec 03 e o futuro
  plano da Spec 04; não exige migration de banco, migração de storage ainda não entregue
  ou reabertura dos aceites das Specs 01–02. Ratificação original preservada.

- **1.3.0 — 2026-12-05:** formaliza a pasta organizadora opcional solicitada pelo
  responsável (`Notas - Project Nexus/`) para selecionar parte do cofre existente.
  Adiciona configuração explícita de raiz lógica sem mover objetos, alterar hashes ou
  relaxar isolamento por UUID. Impacta parser, geração de caminhos, smoke e artefatos
  da Spec 03; não exige migração de dados nem mudança nas Specs 01–02 ou na indexação.

- **2.0.0 — 2026-12-06:** mediante aprovação do responsável para remediar C1 da análise
  da Spec 04, formaliza reindexação de manutenção manual com `force = true` explícito.
  O princípio IV passa a permitir regeneração de conteúdo inalterado somente nessa
  modalidade, com registro no trace; acionamento implícito ou por evento automático
  permanece proibido. Trata-se de MAJOR por introduzir exceção à proibição normativa
  anterior. Atualiza também o contrato de diff incremental e exige alinhamento de
  spec/plan/tasks da Spec 04. Mantém isolamento, validação dos vetores, atomicidade e
  proteção anti-loop da modalidade normal; não exige migration nem alteração de dados
  e não reabre aceites das Specs 01–03. Ratificação original preservada.

- **3.0.0 — 2026-12-06:** mediante aprovação do responsável para remediar C1 da análise
  da Spec 05, redefine o limite da busca vetorial: dez resultados por padrão e parâmetro
  público inteiro de 1 a 20, sujeito a `min(20, MCP_MAX_SEARCH_LIMIT)`. Configuração
  explícita válida pode substituir o padrão; limites e configurações incompatíveis são
  rejeitados. Trata-se de MAJOR por flexibilizar o teto normativo anterior de Top 10,
  referenciado pelo princípio II. Preserva corte padrão 0,65, ordenação por similaridade,
  filtros de isolamento, transação com SET LOCAL e demais princípios. Alinha a constituição
  aos contratos de busca já previstos na Spec 05 e exige reavaliação do Constitution Check
  e atualização da referência nas tarefas. Não exige migration, alteração de dados ou
  reabertura dos aceites das Specs 01–04. Ratificação original preservada.

**Version**: 3.0.0 | **Ratified**: 2026-11-30 | **Last Amended**: 2026-12-06
