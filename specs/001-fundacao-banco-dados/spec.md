# Feature Specification: Spec 01 — Fundação & Banco de Dados

**Feature Branch**: Não criada; nenhum hook de branch está configurado.

**Feature Directory**: `specs/001-fundacao-banco-dados`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "Estruturar o monorepo Nexus com npm Workspaces, disponibilizar
PostgreSQL 17 com pgvector 0.8+, estabelecer as seis tabelas centrais e seus índices por
migrations Drizzle e conectar o banco ao NestJS com validação de saúde em GET /health."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Preparar um ambiente local reproduzível (Priority: P1)

Como pessoa desenvolvedora do Nexus, quero instalar as dependências e iniciar a infraestrutura
local a partir da raiz do projeto, para trabalhar na mesma base sem configurar serviços externos.

**Why this priority**: As próximas camadas dependem de uma instalação reproduzível e de um
serviço de persistência disponível.

**Independent Test**: Partindo de uma cópia limpa e da configuração de exemplo, instalar as
dependências na raiz e iniciar somente a infraestrutura; verificar a resolução dos dois
pacotes e a indicação de disponibilidade do banco, sem iniciar a API.

**Acceptance Scenarios**:

1. **Given** uma cópia limpa com os pré-requisitos instalados, **When** a pessoa executa
   `npm install` na raiz, **Then** `@nexus/api` e `@nexus/shared` são resolvidos sem erros e
   o pacote compartilhado fica disponível localmente à API, sem publicação externa.
2. **Given** a configuração local baseada em `.env.example`, **When** a pessoa executa
   `docker compose up -d`, **Then** o banco inicia com verificação de disponibilidade positiva
   e suporte à extensão vetorial exigida.
3. **Given** registros previamente persistidos, **When** a infraestrutura é parada e iniciada
   novamente sem remoção explícita do volume, **Then** os registros permanecem disponíveis.
4. **Given** uma configuração obrigatória ausente ou inválida, **When** a pessoa tenta iniciar
   a API ou executar uma operação de migração, **Then** recebe um erro de configuração
   identificável, sem exposição de credenciais nem uso silencioso de outro banco.

---

### User Story 2 - Estabelecer a base de dados completa (Priority: P1)

Como pessoa responsável pela evolução do Nexus, quero criar a estrutura central de dados
em uma instalação vazia, para que as próximas especificações encontrem relações e regras de
integridade já estabelecidas.

**Why this priority**: As seis entidades são a fundação expressamente prevista na constituição;
sua integridade precisa ser verificável antes de autenticação, ingestão e ferramentas MCP.

**Independent Test**: Com somente o banco disponível, gerar e aplicar as migrations em uma
base vazia; inspecionar as seis tabelas, índices e restrições e usar registros sintéticos
para verificar unicidade, vínculos, exclusões e rejeição de valores inválidos.

**Acceptance Scenarios**:

1. **Given** o modelo inicial e nenhum histórico de migrations gerado, **When** a pessoa
   executa `npm run db:generate`, **Then** obtém a migration das seis tabelas centrais e
   dos índices declarados. O histórico inicial entregue inclui a habilitação da extensão
   vetorial antes de seu primeiro uso, conforme FR-009.
2. **Given** um banco vazio e as migrations versionadas, **When** a pessoa executa
   `npm run db:migrate`, **Then** a extensão, as seis tabelas e todos os índices são criados
   sem erro e sem preparação manual anterior do banco.
3. **Given** a base já migrada, **When** a pessoa reaplica o mesmo histórico, **Then** nenhuma
   tabela ou registro é duplicado e a operação termina sem erro.
4. **Given** o modelo sem alterações e seu histórico gerado, **When** uma nova geração é
   solicitada, **Then** nenhuma mudança estrutural adicional é proposta.
5. **Given** a base migrada, **When** são inseridos identificadores únicos repetidos, posições
   de chunk repetidas no mesmo documento, vínculos duplicados, autorrelações, estados ou
   tipos de vínculo inválidos, **Then** cada operação viola a restrição correspondente.
6. **Given** documentos com chunks e vínculos, **When** um documento é excluído, **Then** seus
   chunks e todos os vínculos em que participa são removidos, sem afetar documentos restantes.
7. **Given** auditorias ligadas a usuário e token, **When** o usuário ou token é excluído,
   **Then** a auditoria é preservada e apenas as referências removidas tornam-se nulas.
8. **Given** a base migrada, **When** sua estrutura vetorial é inspecionada, **Then** aceita
   embeddings de 768 dimensões e contém o índice por cosseno com os parâmetros exigidos,
   sem componentes de busca textual.

---

### User Story 3 - Verificar a prontidão e encerrar a API (Priority: P2)

Como pessoa operadora do Nexus, quero consultar a saúde da conexão e encerrar a aplicação
sem deixar conexões abertas, para distinguir uma instalação utilizável de uma dependência
indisponível e repetir o ciclo de desenvolvimento.

**Why this priority**: O diagnóstico precisa demonstrar que a aplicação acessa o banco real,
enquanto o encerramento limpo evita conexões órfãs em reinicializações.

**Independent Test**: Iniciar a API com a infraestrutura disponível, consultar sua saúde,
repetir a consulta com o banco indisponível ou a extensão incompatível e encerrar a API
verificando o fechamento das conexões que ela abriu.

**Acceptance Scenarios**:

1. **Given** banco acessível e extensão compatível, **When** `GET /health` é consultado,
   **Then** retorna HTTP 200 com `status: "ok"`, `database: "connected"` e
   `pgvectorVersion` igual à versão realmente instalada, desde que seja 0.8.0 ou superior.
2. **Given** banco inacessível ou credenciais rejeitadas, **When** a saúde é consultada,
   **Then** retorna HTTP 503 com indicação de indisponibilidade, sem declarar sucesso nem
   revelar a URL de conexão ou credenciais.
3. **Given** banco acessível com extensão ausente ou inferior à versão mínima, **When** a
   saúde é consultada, **Then** retorna HTTP 503 e identifica a dependência incompatível.
4. **Given** uma API em execução com conexões abertas, **When** recebe encerramento normal,
   incluindo SIGINT ou SIGTERM, **Then** fecha seu pool antes de concluir o encerramento.
5. **Given** uma instalação limpa das dependências, **When** `npm run build:api` é executado
   na raiz, **Then** o backend e os contratos compartilhados necessários compilam sem erros
   ou warnings de tipagem e sem exigir compilação manual prévia de outro workspace.

### Edge Cases

- **Porta local ocupada:** a infraestrutura deve acusar a falha; a porta pode ser alterada
  na configuração sem editar os arquivos de serviço. A URL de conexão deve acompanhar a alteração.
- **Configuração inválida:** porta fora do intervalo válido, ambiente inválido ou URL de
  conexão ausente/inválida devem impedir a operação com diagnóstico sem segredos.
- **Extensão previamente habilitada:** a migration inicial não deve falhar por ela já existir.
- **Versão diferente do exemplo:** uma extensão compatível mais recente não deve falhar por
  não ser exatamente `0.8.0`; sua versão real deve ser reportada.
- **Dimensão incorreta:** um embedding que não tenha 768 dimensões deve ser rejeitado.
- **Integridade referencial:** chunks, vínculos e tokens não podem referenciar registros
  inexistentes; exclusão de um usuário remove seus documentos e tokens, preservando auditorias.
- **Unicidade contextual:** a mesma posição de chunk é permitida em documentos diferentes;
  no mesmo documento, posições distintas podem conter o mesmo hash. A unicidade de vínculo
  considera origem, destino e tipo, sem impor simetria entre as direções.
- **Campos opcionais:** documentos sem projeto ou data, chunks sem caminho de cabeçalho ou
  contagem de tokens e tokens sem expiração devem ser aceitos conforme o modelo fornecido.
- **Falha após inicialização:** uma conexão bem-sucedida no início não autoriza resposta
  saudável posterior se a dependência deixar de responder.
- **Escopo do health:** a saúde confirma conexão e extensão compatível; não substitui a
  inspeção das migrations nem comprova prontidão de autenticação, storage ou ingestão.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O projeto DEVE permitir instalação única na raiz, resolvendo o backend e o
  pacote compartilhado como workspaces locais, sem publicação em registro de pacotes.
- **FR-002**: A estrutura DEVE separar backend, contratos compartilhados e espaço reservado
  para o futuro Control Plane. Nenhuma aplicação web funcional DEVE ser criada nesta etapa.
- **FR-003**: A raiz DEVE oferecer comandos para desenvolvimento da API, build, geração e
  aplicação de migrations e inspeção do banco, conforme os nomes fornecidos pelo usuário.
- **FR-004**: O ambiente local DEVE disponibilizar banco com suporte vetorial compatível,
  configuração por variáveis, verificação de disponibilidade e persistência após reinício.
- **FR-005**: Todas as variáveis utilizadas nesta etapa DEVEM estar documentadas no arquivo
  de exemplo, com os valores locais de referência e indicação de quais são obrigatórias.
- **FR-006**: A API e os comandos que dependem de conexão DEVEM validar sua configuração antes
  de utilizá-la e rejeitar valores ausentes ou inválidos sem expor segredos.
- **FR-007**: Os schemas de validação e as constantes de domínio DEVEM ter fonte única no
  pacote compartilhado e ser consumidos pela API, conforme a constituição.
- **FR-008**: O modelo DEVE representar exatamente as seis entidades centrais descritas em
  Key Entities, com todos os campos, valores padrão e relacionamentos definidos nesta spec.
- **FR-009**: O histórico inicial de migrations DEVE criar as seis tabelas, suas restrições
  e índices em banco zerado, habilitando a extensão vetorial antes de criar colunas ou
  índices que dependam dela. O histórico entregue DEVE funcionar sem edição manual pelo operador.
- **FR-010**: A geração DEVE refletir o modelo declarado; a aplicação do mesmo histórico
  DEVE ser repetível sem duplicação, e nova geração sem alteração do modelo não DEVE produzir
  mudança estrutural.
- **FR-011**: A base DEVE garantir unicidade de identidade Google, email, chave de objeto e
  hash de token; também DEVE garantir posição única de chunk por documento e vínculo único
  por origem, destino e tipo.
- **FR-012**: A base DEVE restringir estados de documento a `pending`, `indexed` ou `failed`,
  tipos de vínculo a `explicit`, `semantic` ou `entity` e impedir vínculo de documento consigo mesmo.
- **FR-013**: Os documentos DEVEM carregar proprietário e ambiente obrigatórios; chunks e
  vínculos DEVEM apontar para documentos existentes e tokens DEVEM apontar para usuários existentes.
  Esta etapa NÃO DEVE expor leitura ou escrita pública desses dados.
- **FR-014**: A exclusão de usuário DEVE remover seus documentos e tokens; a exclusão de
  documento DEVE remover seus chunks e vínculos em ambas as direções. Auditorias DEVEM ser
  preservadas com referências nulas quando usuário ou token forem removidos.
- **FR-015**: Cada chunk DEVE conter embedding de exatamente 768 dimensões. A base DEVE conter
  o índice vetorial por cosseno e os índices relacionais definidos nas restrições fornecidas,
  sem extensões ou índices de busca textual.
- **FR-016**: A conexão de banco DEVE estar disponível de forma global aos módulos do backend,
  por dependência injetável tipada com o modelo completo.
- **FR-017**: O encerramento normal da API DEVE fechar o pool de conexões que ela criou,
  incluindo o encerramento iniciado por sinais do processo.
- **FR-018**: `GET /health` DEVE verificar a conexão por operação real e consultar a versão da
  extensão instalada em cada chamada; somente conexão válida e versão compatível permitem HTTP 200.
- **FR-019**: A resposta saudável DEVE conter `status: "ok"`, `database: "connected"` e
  `pgvectorVersion` com a versão real. Falha de conexão, extensão ausente ou incompatível
  DEVE produzir HTTP 503 e diagnóstico da dependência, sem credenciais ou detalhes internos sensíveis.
- **FR-020**: O build iniciado na raiz DEVE compilar os workspaces afetados em modo estrito,
  incluindo os contratos consumidos pelo backend, sem erros ou warnings de tipagem.
- **FR-021**: A validação da fundação DEVE ser possível sem credenciais Google, R2 ou de IA,
  sem emissão de tokens reais e sem execução de serviços de fases posteriores.
- **FR-022**: Esta spec NÃO DEVE implementar OAuth, JWT, guards de autenticação, emissão ou
  revogação de tokens, seed do primeiro usuário/token, storage R2, ingestão Genkit, busca ou
  transporte MCP, auditoria de chamadas em runtime, webhooks, fila, jobs de grafo ou interface web.
  As tabelas correspondentes são apenas a fundação estrutural prevista na Spec 01.

### Restrições fornecidas pelo usuário e pela constituição

Estas restrições preservam os contratos explícitos da entrada e a constituição v1.0.0.
Não constituem um plano de implementação; a organização interna restante pertence ao planejamento.

| Área | Restrição obrigatória |
| --- | --- |
| Monorepo | npm Workspaces em `apps/*` e `packages/*`; raiz `nexus` privada; pacotes `@nexus/api` e `@nexus/shared`; dependência local `"@nexus/shared": "*"`; sem Turborepo nesta spec. |
| Estrutura | `apps/api` contém `drizzle/`, `drizzle.config.ts`, `src/config/env.schema.ts`, `src/database/{database.module.ts,database.provider.ts,schema.ts}`, `src/health/health.controller.ts`, `src/app.module.ts`, `src/main.ts`, `package.json` e `tsconfig.json`; `packages/shared` contém `src/constants.ts`, `src/index.ts`, `package.json` e `tsconfig.json`; `apps/web` fica reservado. |
| Backend | TypeScript estrito, Node.js, NestJS com `@nestjs/platform-express`; dependências principais `@nestjs/common`, `@nestjs/core`, `@nestjs/config`, `drizzle-orm`, `pg`, `zod` e `@nexus/shared`; ferramentas `drizzle-kit`, `@types/pg`, `tsx` e `typescript`. |
| Contratos | Schemas Zod centralizados em `packages/shared`; `src/config/env.schema.ts` da API consome essa definição. Constantes compartilhadas para tipos de documento, estados, tipos de vínculo e permissões; valores de documento `daily-log`, `architecture`, `meeting`, `snippet`, `reference`, `note`; permissões `read`, `write`. |
| Scripts raiz | `dev:api` → `npm run start:dev -w @nexus/api`; `build:api` → `npm run build -w @nexus/api`; `db:generate`, `db:migrate`, `db:studio` delegam aos scripts homônimos de `@nexus/api`. |
| Scripts de banco | `db:generate` → `drizzle-kit generate`; `db:migrate` → `drizzle-kit migrate`; `db:studio` → `drizzle-kit studio`. |
| Infraestrutura | `docker-compose.yml`; serviço `postgres`; imagem `pgvector/pgvector:pg17`; PostgreSQL 17, pgvector 0.8+; container `nexus-postgres`; reinício `unless-stopped`; porta local configurável com padrão 5432; volume `nexus_pgdata` em `/var/lib/postgresql/data`. |
| Disponibilidade local | Healthcheck do container por `pg_isready` com usuário e banco configurados; intervalo 5s, timeout 5s, cinco tentativas. Esse healthcheck não substitui a verificação da extensão pela API. |
| Configuração de exemplo | `NODE_ENV=development`, `PORT=3000`, `POSTGRES_USER=nexus`, `POSTGRES_PASSWORD=nexus_dev`, `POSTGRES_DB=nexus`, `POSTGRES_PORT=5432`, `DATABASE_URL=postgresql://nexus:nexus_dev@localhost:5432/nexus`. |
| Migrations | Drizzle ORM com `drizzle-orm`, `drizzle-kit`, `pg`; schema `./src/database/schema.ts`, saída `./drizzle`, dialeto `postgresql`, conexão por `DATABASE_URL`, configuração `strict: true` e `verbose: true`; primeira migration SQL com `CREATE EXTENSION IF NOT EXISTS vector;` antes do primeiro uso de vector. |
| Conexão | `DatabaseModule` global; token `DRIZZLE_DB`; tipo `DrizzleDb` vinculado ao schema; pool de `pg` configurado com `DATABASE_URL`; liberação por `pool.end()` no ciclo `OnApplicationShutdown`. |
| Saúde | `GET /health` verifica `SELECT 1` e obtém `extversion` em `pg_extension` para `extname = 'vector'`; `0.8.0` é exemplo de resposta, não versão fixa. |
| Índices de documentos | `idx_documents_filters` em usuário, ambiente, projeto e tipo; `idx_documents_date` em usuário e data; `idx_documents_metadata` GIN sobre metadados. |
| Índices de chunks | `uq_chunks_doc_index` em documento e posição; `idx_chunks_doc_hash` em documento e hash; `idx_chunks_embedding_hnsw` com `embedding vector_cosine_ops`, `m = 16` e `ef_construction = 64`. |
| Índices de vínculos | `uq_links_source_target_type` em origem, destino e tipo; `idx_links_source` e `idx_links_target` nas respectivas referências. |
| Outros índices | `idx_mcp_tokens_user` em usuário; `idx_audit_user_created` em usuário e data de criação; unicidades adicionais conforme Key Entities. |

### Key Entities *(include if feature involves data)*

As seis entidades usam identificador UUID com geração automática. Datas e horários usam fuso
horário quando representam instantes; a data documental não inclui horário. Campos descritos
como opcionais aceitam ausência; os demais são obrigatórios, salvo as referências de auditoria.

- **Usuário — `users`:** identidade à qual pertencem documentos e tokens. Campos: `id`,
  `google_id` único e imutável, `email` único, `name` opcional, `avatar_url` opcional,
  `is_active` com padrão verdadeiro, `last_login_at` opcional, `created_at` e `updated_at`
  com padrão do instante de criação. Nenhum login é implementado nesta spec.
- **Documento — `documents`:** espelho lógico de um objeto; campos: `id`, `user_id`,
  `r2_key` único, `title`, `content_hash`, `environment`, `project` opcional, `doc_type`
  com padrão `note`, `mime_type` com padrão `text/markdown`, `doc_date` opcional,
  `metadata` como objeto JSONB com padrão vazio, `status` com padrão `indexed`,
  `error_message` opcional, `created_at` e `updated_at` com padrão do instante de criação.
  O hash representa SHA-256 do documento; sua geração pertence à ingestão futura.
- **Chunk — `document_chunks`:** bloco de um documento; campos: `id`, `document_id`,
  `chunk_index` inteiro, `heading_path` opcional, `content`, `chunk_hash`, `token_count`
  inteiro opcional, `embedding` obrigatório de 768 dimensões e `created_at` com padrão do
  instante de criação. O hash representa SHA-256 do chunk; não é globalmente único.
- **Vínculo — `document_links`:** aresta direcionada entre dois documentos distintos;
  campos: `id`, `source_document_id`, `target_document_id`, `link_type`, `weight` real com
  padrão 1.0 e `created_at` com padrão do instante de criação. Tipos permitidos: `explicit`,
  `semantic`, `entity`. Não há criação automática de arestas nesta etapa.
- **Token MCP — `mcp_tokens`:** estrutura de credencial por máquina; campos: `id`, `user_id`,
  `name`, `token_prefix`, `token_hash` SHA-256 único, `allowed_environments` como lista de
  textos obrigatória, `permissions` como lista com padrão `read` e `write`, `is_active` com
  padrão verdadeiro, `expires_at` opcional, `last_used_at` opcional e `created_at` com padrão
  do instante de criação. Não existe campo para armazenar o token completo em texto puro.
- **Auditoria MCP — `mcp_audit_logs`:** estrutura para registros de chamadas futuras;
  campos: `id`, `user_id` opcional, `token_id` opcional, `tool_name`, `payload` como objeto
  JSONB opcional, `latency_ms` inteiro opcional e `created_at` com padrão do instante de
  criação. Referências a usuário e token usam exclusão com preservação do registro e valor nulo.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Partindo de uma cópia limpa e dos pré-requisitos documentados, uma pessoa
  desenvolvedora conclui instalação, inicialização local, preparação dos dados e diagnóstico
  sem edição de código e sem credenciais de serviços externos; 100% das etapas terminam com sucesso.
- **SC-002**: As seis entidades centrais e 100% das regras de unicidade, relacionamento,
  exclusão e domínio especificadas podem ser verificadas em uma instalação inicialmente vazia.
- **SC-003**: Em duas aplicações consecutivas do mesmo histórico de estrutura, a segunda
  preserva 100% dos registros existentes e não cria entidades ou alterações duplicadas.
- **SC-004**: Em 100% dos cenários de diagnóstico definidos — dependência disponível,
  inacessível, recurso vetorial ausente e versão incompatível — a pessoa operadora recebe
  indicação correta de prontidão, sem falsos positivos.
- **SC-005**: Ao reiniciar a infraestrutura sem remover seu armazenamento, 100% dos registros
  previamente gravados permanecem disponíveis.
- **SC-006**: Ao concluir um encerramento normal, nenhuma conexão pertencente ao processo
  encerrado permanece aberta; uma nova execução consegue conectar-se normalmente.
- **SC-007**: A pessoa desenvolvedora produz o build do backend a partir da raiz após uma
  instalação limpa, sem etapas manuais adicionais, erros ou avisos de tipagem.

## Assumptions

- A pessoa executora dispõe de Node.js, npm, Docker e Docker Compose compatíveis, de acesso
  inicial aos registros de pacotes/imagens e de permissão para criar o banco e habilitar a
  extensão. Versões exatas das ferramentas de desenvolvimento serão registradas no planejamento.
- A configuração local usa arquivo `.env` na raiz, preparado a partir de `.env.example`.
  API, infraestrutura e comandos de banco devem consumir valores coerentes; alterar
  `POSTGRES_PORT` exige ajustar a porta da `DATABASE_URL`, sem inferência automática.
- `DATABASE_URL` é obrigatória para operações conectadas ao banco. `NODE_ENV` aceita
  `development`, `test` e `production`; portas são inteiros no intervalo 1–65535.
  Os padrões de desenvolvimento fornecidos devem ser documentados, não tratados como segredos de produção.
- `GET /health` é o único endpoint de aplicação necessário nesta spec e pode ser consultado
  sem autenticação, pois não expõe dados de usuários. HTTP 503 é o padrão adotado para falha
  de dependência; o diagnóstico não inclui segredos, consultas internas nem stack traces.
- A versão mínima é pgvector 0.8.0. O health informa a versão realmente instalada e não
  exige correspondência literal ao exemplo. A validação de tabelas e índices permanece
  separada da verificação de conexão e extensão.
- O arquivo de configuração da API pode reexportar ou consumir a definição compartilhada;
  o schema Zod não deve ser duplicado fora de `packages/shared`, em respeito à constituição.
- Os valores padrão do modelo fornecido são preservados, inclusive `documents.status = indexed`.
  A escolha de estado durante a futura ingestão e transições de estado pertence à Spec 04.
- `updated_at` recebe valor inicial; não se presume atualização automática por trigger nesta
  fundação. Regras de alteração de identidade e demais operações de negócio serão tratadas
  nas specs responsáveis, preservando o contrato de identidade Google imutável.
- Os testes isolados de integridade podem usar registros sintéticos diretamente na base;
  isso não introduz cadastro, autenticação nem o CLI/seed reservado à Spec 02.
- A identidade de usuário e o escopo documental ficam representados no modelo; autorização
  por token e validação de ambientes serão implementadas nas camadas correspondentes.
  Nenhuma rota para acessar dados de usuários é disponibilizada nesta spec.
- Busca vetorial em runtime, geração de embeddings, sync, auditoria operacional e cálculo
  de arestas ficam nas specs futuras. A existência antecipada das seis tabelas é parte
  explícita da fundação e não autoriza essas funcionalidades.
