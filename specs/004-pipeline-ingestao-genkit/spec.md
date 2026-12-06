# Feature Specification: Spec 04 — Pipeline de Ingestão (Genkit)

**Feature Branch**: `feat/r2` (branch existente; nenhum hook de criação configurado).

**Feature Directory**: `specs/004-pipeline-ingestao-genkit`

**Created**: 2026-12-05

**Status**: Implementação local validada em 2026-12-06 — 59/63 tarefas, 102 testes unitários e 22 integrações aprovados. Aceites reais T048/T056/T057 e conclusão integral T063 pendentes de GEMINI_API_KEY válida.

**Input**: Descrição do usuário “Spec 04 — Pipeline de Ingestão (Genkit)”: conectar as notas Markdown armazenadas ao índice de documentos e trechos, com divisão semântica, reaproveitamento incremental, atualização atômica, diagnóstico autenticado e execução manual isolada.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Indexar uma nota preservando seu contexto (Priority: P1)

Como pessoa que mantém notas no Obsidian, quero que uma nota sincronizada seja indexada em trechos que preservem seus títulos e seções, para disponibilizar meu conhecimento às próximas ferramentas de memória sem perder o contexto original.

**Why this priority**: A indexação íntegra de uma nota é a entrega central e a base dos demais fluxos.

**Independent Test**: Ingerir uma nota de teste com metadados, introdução, títulos hierárquicos e código; conferir documento, conteúdo e contexto dos trechos, ordem e representações geradas.

**Acceptance Scenarios**:

1. **Given** uma nota válida ainda não indexada, **When** seu proprietário solicita ingestão, **Then** o resultado é `indexed`, existe um único documento com os metadados interpretados e todos os seus trechos ficam disponíveis juntos, em ordem, sem alterar o arquivo original.
2. **Given** introdução e seções `# Arquitetura`, `## Banco de Dados` e `### Índices HNSW`, **When** a nota é dividida, **Then** a introdução recebe o contexto do título da nota e os demais trechos recebem os caminhos hierárquicos correspondentes; cabeçalhos estruturais não são repetidos no conteúdo limpo das seções.
3. **Given** blocos de código cercados por crases ou tils contendo linhas com `#`, **When** a nota é dividida, **Then** essas linhas permanecem código, inclusive quando há linhas em branco dentro do bloco; cabeçalhos de nível quatro ou superior permanecem no conteúdo da seção corrente.
4. **Given** seção com vários parágrafos acima do limite configurado, **When** a nota é dividida, **Then** os subtrechos preservam a ordem e o mesmo contexto, respeitando fronteiras de parágrafos e mantendo blocos de código inteiros.
5. **Given** seções sem conteúdo ou nota com corpo vazio, **When** ocorre ingestão, **Then** não existem trechos vazios; uma nota válida vazia fica `indexed` com zero trechos e sem solicitar representações externas.
6. **Given** trechos válidos e configuração padrão, **When** suas representações são geradas, **Then** cada trecho recebe uma representação válida e normalizada, associada ao conteúdo correto, e título e hierarquia acompanham o conteúdo enviado para geração.

---

### User Story 2 - Atualizar somente o conhecimento que mudou (Priority: P1)

Como proprietário das notas, quero repetir a sincronização sem pagar pelo processamento de conteúdo inalterado, e atualizar apenas os trechos afetados quando edito uma nota.

**Why this priority**: Evita custo duplicado e oferece a proteção contra reprocessamento necessária às futuras integrações.

**Independent Test**: Ingerir uma nota com três seções, repetir sem edição, alterar uma seção e repetir; observar resultados, chamadas externas e reutilização. Repetir com reindexação forçada.

**Acceptance Scenarios**:

1. **Given** documento `indexed` com o mesmo identificador de conteúdo da nota atual, **When** a ingestão se repete sem força, **Then** retorna `skipped`, motivo `content_hash_unchanged`, sem chamada de geração e sem substituir documento ou trechos.
2. **Given** nota indexada com três seções não vazias e independentes, **When** somente um parágrafo de uma seção muda sem alterar título ou hierarquia, **Then** retorna `indexed`, `totalChunks = 3`, `reusedChunks = 2` e `embeddedChunks = 1`.
3. **Given** alteração somente em metadados que não mudem título, corpo ou hierarquia, **When** a ingestão se repete, **Then** atualiza o documento e reaproveita todas as representações, sem geração externa.
4. **Given** alteração do título da nota ou de um cabeçalho ancestral, **When** ocorre ingestão, **Then** invalida respectivamente todos os trechos ou os trechos sob a hierarquia alterada, preservando o reaproveitamento dos demais.
5. **Given** remoção ou reordenação de seções, **When** ocorre ingestão, **Then** o índice contém somente os trechos atuais em ordem contígua; trechos com conteúdo e contexto inalterados reutilizam suas representações mesmo que mudem de posição.
6. **Given** nota inalterada e solicitação explícita `force = true`, **When** ocorre ingestão, **Then** não pula o documento nem reaproveita vetores antigos, retorna `reusedChunks = 0` e regenera todos os trechos não vazios.
7. **Given** documento `failed` cujos bytes atuais coincidem com um hash já registrado, **When** há nova tentativa sem força, **Then** tenta indexar novamente; o hash isoladamente não transforma uma falha em `skipped`.

---

### User Story 3 - Diagnosticar falhas sem perder a versão anterior (Priority: P1)

Como pessoa operadora, quero identificar a nota e a causa de uma falha e poder tentar novamente, mantendo íntegros os trechos anteriormente indexados.

**Why this priority**: Uma falha externa ou nota inválida não pode destruir o índice anterior nem aparentar sucesso.

**Independent Test**: Simular erro de leitura, frontmatter inválido, falha na geração e falha durante a substituição dos trechos; consultar status e comparar o conjunto anterior antes e depois.

**Acceptance Scenarios**:

1. **Given** documento anteriormente indexado, **When** a geração de novas representações falha, **Then** retorna `failed`, grava status, mensagem e data da tentativa, mantendo intactos os trechos e o conteúdo indexado anterior.
2. **Given** nota nova inválida ou falha de leitura em caminho válido, **When** a tentativa falha e a persistência está disponível, **Then** cria registro diagnóstico `failed` sem trechos, com chave e proprietário corretos, e a listagem permite identificar o erro.
3. **Given** falha após o início da substituição persistida, **When** a operação é revertida, **Then** nenhum documento ou conjunto de trechos parcialmente atualizado é visível; o registro de falha ocorre depois da reversão.
4. **Given** vetor com dimensão incorreta, valor não finito, norma zero ou quantidade de vetores diferente da solicitada, **When** é recebida a resposta externa, **Then** a tentativa falha explicitamente antes de publicar o novo índice.
5. **Given** documento `failed` e causa corrigida, **When** a nova tentativa termina com sucesso, **Then** publica o conjunto atual, muda status para `indexed` e limpa a mensagem de erro.
6. **Given** indisponibilidade do armazenamento de diagnóstico, **When** também falha o registro do erro, **Then** a execução informa a falha de persistência, não anuncia sucesso nem inventa um registro; a versão anterior permanece sujeita à reversão atômica.

---

### User Story 4 - Sincronizar e consultar somente minhas notas (Priority: P2)

Como usuário autenticado, quero iniciar a ingestão de um arquivo ou de todos os meus arquivos elegíveis e consultar o status de cada documento sem acessar o conteúdo de outros proprietários.

**Why this priority**: Permite operar a ingestão antes da automação por eventos, com o mesmo isolamento do armazenamento.

**Independent Test**: Usar duas sessões de proprietários diferentes para ingestão individual, lote com prefixo e listagem, além de tentativas sem autenticação e caminhos inválidos.

**Acceptance Scenarios**:

1. **Given** sessão válida e caminho de nota própria, **When** solicita sincronização individual, **Then** recebe HTTP 200 com resultado estruturado e a operação usa exclusivamente a identidade da sessão.
2. **Given** objetos próprios distribuídos em mais de uma página e prefixo relativo opcional, **When** solicita sincronização em lote, **Then** considera todos os objetos retornados para esse prefixo, ingere notas elegíveis sequencialmente e devolve contadores e um resultado por objeto considerado.
3. **Given** lote com notas válidas, uma nota inválida e anexos, **When** o lote é processado, **Then** a falha individual não impede as demais notas; anexos e arquivos não Markdown são `ignored`, com log informativo e sem leitura de conteúdo ou geração de representações.
4. **Given** documentos próprios com status `indexed`, `failed` e `pending`, **When** consulta o diagnóstico, **Then** recebe HTTP 200 com os resumos ordenados por atualização decrescente, contagem de trechos correta e mensagens de erro aplicáveis; sem documentos, recebe `[]`.
5. **Given** credencial ausente, inválida, expirada, token MCP ou usuário inativo, **When** tenta qualquer uma das três rotas, **Then** recebe HTTP 401, sem acesso ao storage ou índice.
6. **Given** sessão válida, **When** informa outro usuário no corpo, chave alheia como caminho ou traversal, **Then** não amplia o escopo; campos de identidade não substituem a sessão, caminhos inválidos resultam em HTTP 400 e nenhum registro alheio é lido ou alterado.
7. **Given** documento próprio indexado, **When** a operação interna de exclusão por caminho é executada, **Then** retorna `deleted = true` e remove documento e trechos dependentes; nova exclusão retorna `deleted = false`, sem remover o objeto original nem dados de outro usuário.

---

### User Story 5 - Verificar o pipeline pelo terminal e por traces (Priority: P2)

Como pessoa operadora, quero executar o pipeline de forma isolada e inspecionar suas etapas, para distinguir falhas de configuração, leitura, divisão, geração e persistência antes da próxima entrega.

**Why this priority**: Fornece evidência verificável de ponta a ponta e prepara a depuração das futuras ferramentas de memória.

**Independent Test**: Executar o comando para um arquivo, para o cofre inteiro e com força; inspecionar resultados e um trace de ingestão e confirmar encerramento dos recursos.

**Acceptance Scenarios**:

1. **Given** ambiente válido e identificador de usuário existente, **When** executa o comando com `--file` ou `--all`, **Then** usa os mesmos comportamentos da ingestão manual, imprime resumo estruturado com ação, totais e duração e encerra os recursos; execução sem falhas termina com código 0.
2. **Given** argumento inválido, usuário inválido, ausência de seleção, seleção simultânea de `--file` e `--all` ou configuração inválida, **When** executa o comando, **Then** termina com código diferente de 0 e diagnóstico, sem anunciar sincronização concluída.
3. **Given** falha de uma nota ou de infraestrutura, **When** a execução termina, **Then** apresenta os resultados disponíveis, sinaliza falha por código diferente de 0 e fecha os recursos inicializados.
4. **Given** ferramenta local de inspeção iniciada, **When** dispara uma ingestão, **Then** consegue localizar o fluxo `ingestDocument` e inspecionar entrada, resultado, duração e chamadas de geração relacionadas, sem publicar uma nova rota de depuração sem autenticação na aplicação.
5. **Given** serviço de geração disponível, **When** uma consulta textual é convertida isoladamente para representação, **Then** recebe vetor válido com finalidade de consulta, compatível com as representações de documentos; nenhuma ferramenta de busca é antecipada nesta entrega.

### Edge Cases

- **Elegibilidade:** aceitar extensão `.md` sem distinguir caixa; ignorar não Markdown e `_anexos/`, inclusive Markdown dentro da árvore de anexos. Reconhecer a árvore lógica após retirar somente a pasta organizadora configurada. Preservar filtros de ocultos, temporários e conflitos da Spec 03 também no disparo individual.
- **Raiz configurada:** manter caminhos físicos e hash intactos com `R2_VAULT_ROOT`, inclusive `Notas - Project Nexus/`; objetos fora dessa árvore podem existir no storage genérico, mas não são notas elegíveis desta configuração. Não adicionar o prefixo duas vezes.
- **Caminhos inválidos:** validar UUID, prefixo exato e traversal antes de produzir `ignored` ou registrar falha; um caminho inválido não autoriza criar registro diagnóstico.
- **Seções:** suportar saltos de nível, retorno a nível superior, cabeçalhos repetidos e introdução sem cabeçalho. Não inventar níveis ausentes. Cabeçalhos vazios não criam conteúdo artificial nem trechos vazios.
- **Cercas:** abertura de pelo menos três crases ou tils; fechamento usa o mesmo caractere e comprimento suficiente. Marcador de outra família ou menor não fecha o bloco. Cerca não fechada preserva todo o restante como código. Regras de reconhecimento de cabeçalho devem ser compatíveis com o parser existente.
- **Unidade indivisível longa:** parágrafo único ou bloco de código acima do limite permanece inteiro, podendo exceder o limite estimado; não cortar por caracteres ou quebrar código para impor um teto rígido. Linhas em branco dentro de código não são fronteiras de parágrafo.
- **Determinismo:** mesma entrada e configuração geram mesmos trechos, índices, contagem estimada e hashes. O índice ordinal não compõe o hash; mudanças de título ou caminho hierárquico compõem.
- **Trechos idênticos:** ocorrências com o mesmo hash continuam como posições distintas; uma representação já persistida pode atender a todas. Não se exige deduplicação adicional entre trechos novos nesta entrega.
- **Metadados e vazio:** nota só com frontmatter pode ser indexada sem trechos; alteração apenas de metadados não usados no contexto gera atualização sem novos embeddings. Atualizar uma nota para corpo vazio remove todos os trechos antigos somente após sucesso atômico.
- **Falha parcial em lotes de geração:** se um lote externo falha após outros terem sido gerados, não publicar parte dos trechos; custos externos já incorridos aparecem nos traces, sem representar indexação concluída.
- **Falha de listagem:** erro de permissão, rede ou paginação não equivale a lote vazio bem-sucedido. Se o objeto desaparecer após a listagem, registrar falha individual; exclusão automática de documentos ausentes não integra `sync-all`.
- **Paginação e totais:** lote vazio retorna todos os contadores zerados e `results = []`; `totalFiles = results.length = indexed + skipped + ignored + failed`.
- **Concorrência:** cada publicação deve manter documento e trechos consistentes também diante de chamadas sobrepostas. A verificação de hash não é promessa de execução externa única sob concorrência; coordenação distribuída e debounce pertencem à Spec 06.
- **Diagnóstico indisponível:** preservar a causa inicial e indicar falha adicional de registro sem expor chaves de API, credenciais ou tokens em mensagens, logs e traces.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema DEVE ingerir notas Markdown do armazenamento existente para o índice de documentos e trechos, reutilizando interpretação, metadados e hash da Spec 03, sem alterar os arquivos originais.
- **FR-002**: Toda leitura, reaproveitamento, gravação, listagem e exclusão DEVE validar explicitamente o proprietário. Acesso a trechos por documento DEVE estar ancorado em documento previamente selecionado com o usuário autorizado.
- **FR-003**: O sistema DEVE validar caminhos antes de acessá-los e ignorar arquivos não elegíveis com log informativo, sem baixar conteúdo, gerar embeddings ou criar documentos para arquivos ignorados. DEVE respeitar a pasta organizadora e os filtros existentes.
- **FR-004**: A divisão DEVE respeitar cabeçalhos de níveis um a três, preservar a hierarquia ativa por trecho e tratar níveis superiores como conteúdo, sem fatiamento por quantidade fixa de caracteres.
- **FR-005**: A divisão DEVE proteger código cercado por crases e tils, atribuir contexto do título à introdução, eliminar trechos vazios e gerar índices contíguos a partir de zero.
- **FR-006**: Seções acima do limite estimado DEVEM ser subdivididas por parágrafos completos em ordem, com o mesmo contexto, preservando unidades indivisíveis e admitindo excesso de limite somente para essas unidades.
- **FR-007**: Cada trecho DEVE ter conteúdo limpo separado do texto contextual enviado para geração, contagem estimada de tokens e hash determinístico que considere título, hierarquia e conteúdo aparado.
- **FR-008**: Toda ingestão normal DEVE verificar o hash integral e o status antes de gerar embeddings; documento já indexado e inalterado DEVE ser `skipped` sem chamadas externas ou substituição de registros.
- **FR-009**: Para documento alterado ou anteriormente falho, o sistema DEVE comparar hashes de trechos próprios e reaproveitar representações persistidas compatíveis, enviando somente trechos novos ou modificados para geração, salvo força explícita.
- **FR-010**: Uma solicitação manual e explícita de reindexação de manutenção com `force = true` DEVE ignorar as duas otimizações por hash e gerar novamente todos os trechos atuais não vazios, registrando o uso de força no trace. Essa opção NÃO DEVE ser habilitada implicitamente nem por eventos automáticos; o comportamento normal continua idempotente, conforme o princípio IV da constituição 2.0.0.
- **FR-011**: O serviço de representações DEVE oferecer geração de documentos em lotes configuráveis e geração individual de consulta, com finalidades distintas e vetores de 768 dimensões normalizados por L2. Entrada documental vazia DEVE retornar lista vazia sem chamada externa.
- **FR-012**: O sistema DEVE verificar dimensão, quantidade, associação por ordem, valores finitos e norma não nula dos vetores antes de publicar um índice; resposta inválida DEVE gerar falha explícita, sem persistência parcial.
- **FR-013**: A publicação bem-sucedida DEVE atualizar documento e substituir integralmente seus trechos em uma única unidade atômica, persistindo metadados atuais, status `indexed`, erro nulo e data de atualização, preservando o identificador do documento existente.
- **FR-014**: Falhas DEVEM produzir resultado `failed` com motivo e duração. Havendo documento existente, o sistema DEVE atualizar somente o diagnóstico da tentativa e preservar a versão de conteúdo e trechos anterior; sem documento, DEVE persistir registro mínimo de falha quando houver identidade/caminho válidos e persistência disponível.
- **FR-015**: Nova tentativa após falha DEVE ser permitida mesmo com hash igual ao registrado; sucesso DEVE substituir a versão anterior atomicamente e limpar a falha. Erro ao registrar diagnóstico NÃO DEVE resultar em sucesso aparente.
- **FR-016**: O sistema DEVE permitir exclusão interna de documento por proprietário e caminho, informar se existia e remover dependentes automaticamente, sem excluir o objeto original. Não é exigida nova rota HTTP de exclusão nesta entrega.
- **FR-017**: O disparo individual e cada ingestão elegível do lote e do CLI DEVEM usar o mesmo fluxo rastreável, com entrada e resultado validados, evitando divergências de comportamento entre entradas.
- **FR-018**: As três rotas manuais DEVEM usar somente autenticação administrativa existente, obter o usuário da sessão e validar os contratos compartilhados; não podem conceder acesso com token MCP nem aceitar identidade do corpo como autorização.
- **FR-019**: A sincronização em lote DEVE listar todos os objetos próprios do prefixo relativo, percorrer todas as páginas, processar notas elegíveis sequencialmente, contabilizar ignorados e continuar após falha individual. Erro da listagem DEVE ser informado como falha da operação.
- **FR-020**: A listagem de diagnóstico DEVE retornar somente documentos próprios, em ordem de atualização decrescente, com identificação, classificação, status, erro, contagem de trechos e data serializada, incluindo documentos sem trechos.
- **FR-021**: Contratos de disparo, resultado individual, resumo do lote, listagem e entrada do fluxo DEVEM ser compartilhados, tipados e validados, com os nomes, campos, valores e nulabilidade especificados abaixo.
- **FR-022**: O CLI DEVE carregar a configuração existente, exigir usuário válido e exatamente uma seleção entre arquivo e cofre, aceitar força, imprimir resultados estruturados e encerrar recursos em sucesso e falha. Código 0 DEVE indicar execução sem falhas.
- **FR-023**: A configuração DEVE validar chave de geração não vazia, modelo, dimensão compatível e limites de divisão/lote; o ambiente de exemplo DEVE documentar as cinco variáveis desta entrega, sem duplicar schemas de ambiente entre pacotes.
- **FR-024**: A pessoa operadora DEVE conseguir inspecionar o fluxo e suas chamadas externas pela ferramenta local de traces, distinguindo skip, sucesso e falha, sem expor credenciais ou abrir endpoint administrativo desprotegido.
- **FR-025**: A entrega DEVE oferecer testes isolados de divisão, idempotência, diff e falha, além de evidência real da ingestão, repetição sem custo, edição incremental, exclusão e isolamento autenticado. Verificações externas pendentes DEVEM permanecer identificadas como pendentes.
- **FR-026**: A implementação DEVE satisfazer instalação, builds, testes e gates de lint/formatação da raiz, sem erros ou warnings, e preservar a fronteira com as funcionalidades das Specs 05–07.

### Restrições fornecidas pelo usuário e pela constituição

Esta seção registra contratos técnicos explícitos do pedido e da constituição 2.0.0, para orientar o planejamento. Não constitui implementação nem comprovação dos aceites. Cenários e resultados mensuráveis permanecem separados dessas restrições.

#### Escopo, dependências e organização

- Base: Specs 01–03, com `DatabaseModule`, tabelas existentes, autenticação administrativa, `R2StorageService`, `NoteParserService` e `ParsedNote`. Reutilizar `R2_VAULT_ROOT` e a precedência de frontmatter; não reinterpretar metadados nem renomear chaves físicas.
- `apps/api/src/ai/`: `ai.module.ts`, `genkit.provider.ts` e `embedding.service.ts`.
- `apps/api/src/ingestion/`: `ingestion.module.ts`, `ingestion.controller.ts`, `ingestion.service.ts`, `ingestion.service.spec.ts`, `ingest-document.flow.ts`, `markdown-chunker.service.ts` e `markdown-chunker.service.spec.ts`.
- `apps/api/src/scripts/`: `run-ingestion.ts` e `genkit-dev.ts`; o segundo é necessário para o comando de Developer UI informado no pedido.
- `packages/shared/src/schemas/ingestion.schema.ts`, reexportado por `packages/shared/src/index.ts`. Preservar os schemas de notas e tokens existentes.
- Dependências solicitadas na implementação: `npm install genkit @genkit-ai/google-genai -w apps/api` e `npm install -D genkit-cli -w apps/api`.
- Fora do escopo: servidor/transporte/tools MCP (`search_memory`, `log_work`, `list_projects`), webhooks R2, debounce e filas, extração multimodal, geração de arestas em `document_links` e interface React. Preparar embedding de consulta não autoriza implementar busca.

#### Contratos compartilhados

| Contrato | Campos e validação |
| --- | --- |
| `syncFileRequestSchema` / `SyncFileRequest` | `relativePath`: string com trim e mínimo 1; `force`: boolean opcional, padrão false. Validação de caminho reutiliza a Spec 03. |
| `syncAllRequestSchema` / `SyncAllRequest` | `prefix`: string com trim opcional; `force`: boolean opcional, padrão false. Prefixo vazio equivale à raiz do usuário. |
| `ingestionActionSchema` / `IngestionAction` | Enum `indexed`, `skipped`, `ignored`, `failed`. |
| `ingestionResultSchema` / `IngestionResult` | `r2Key`: string; `documentId`: UUID ou null; `action`: enum; `reason`: string opcional; `totalChunks`, `reusedChunks`, `embeddedChunks`, `durationMs`: inteiros não negativos. |
| `SyncAllResult` | `totalFiles`, `indexed`, `skipped`, `ignored`, `failed`: inteiros não negativos; `results`: lista de `IngestionResult`. Definir também schema Zod correspondente para validar a saída. |
| `IndexedDocumentSummary` | `id`: UUID; `r2Key`, `title`, `environment`: strings; `project`: string ou null; `docType`: tipo de nota existente; `docDate`: data textual ou null; `status`: `pending`, `indexed` ou `failed`; `errorMessage`: string ou null; `chunkCount`: inteiro não negativo; `updatedAt`: timestamp ISO. Definir schemas Zod do resumo e de sua lista. |
| Entrada do fluxo | `userId`: UUID; `relativePath`: caminho não vazio; `force`: boolean opcional com padrão false. Schema compartilhado para o fluxo tipado. |

Semântica dos resultados:

- `indexed`: `documentId` persistido; `totalChunks = reusedChunks + embeddedChunks`, correspondendo ao conjunto publicado. Nota vazia tem os três contadores iguais a zero.
- `skipped`: ID existente, `reason = 'content_hash_unchanged'`, `totalChunks` igual ao conjunto atual e `reusedChunks = embeddedChunks = 0`, pois não houve reconstrução.
- `ignored`: ID null e contadores zerados; `reason = 'non-markdown-file'` para extensão não Markdown e anexos, inclusive `.md` em `_anexos/`. Filtros internos e fora da raiz configurada podem usar motivos distintos e estáveis.
- `failed`: ID do documento diagnóstico se disponível, ou null se não foi possível persistir; motivo identifica a falha sem segredos. Contadores de reutilização e geração são zero por não existir nova publicação; `totalChunks` informa o conjunto anterior preservado, ou zero para nota nova. Chamadas externas já realizadas são observadas nos traces.
- `durationMs` mede a tentativa completa. Contadores do lote classificam cada resultado uma única vez; falha não é skip. A listagem usa `chunkCount` para a quantidade realmente persistida, inclusive em documentos falhos com trechos anteriores.

#### Configuração de ambiente

Atualizar `.env.example` e o schema central de `packages/shared/src/env.schema.ts`; `apps/api/src/config/env.schema.ts` continua como fachada existente. Não criar validação divergente na API.

| Variável | Validação | Padrão ou exemplo |
| --- | --- | --- |
| `GEMINI_API_KEY` | String com mínimo 1 | `your-gemini-api-key` |
| `EMBEDDING_MODEL` | String com mínimo 1 | `gemini-embedding-001` |
| `EMBEDDING_DIMENSIONS` | Coerção numérica, inteiro, exatamente 768 | `768`; erro `EMBEDDING_DIMENSIONS must match pgvector vector(768)` |
| `INGESTION_MAX_CHUNK_TOKENS` | Coerção numérica, inteiro, mínimo 128 e máximo 2048 | `512` |
| `INGESTION_EMBEDDING_BATCH_SIZE` | Coerção numérica, inteiro, mínimo 1 e máximo 100 | `50` |

#### Geração de embeddings

- `AiModule` expõe o serviço e um singleton `GENKIT_AI`, inicializado com Genkit e `googleAI({ apiKey: config.getOrThrow('GEMINI_API_KEY') })` de `@genkit-ai/google-genai`.
- `EmbeddingService.embedDocuments(texts: string[]): Promise<number[][]>` retorna `[]` para entrada vazia; divide em lotes sequenciais até o tamanho configurado, preserva ordem e gera usando modelo configurado e finalidade `RETRIEVAL_DOCUMENT`.
- Contrato de chamada solicitado: `ai.embedMany`, `googleAI.embedder(model)` e opções `outputDimensionality: 768`, `taskType: 'RETRIEVAL_DOCUMENT'`.
- `EmbeddingService.embedQuery(query: string): Promise<number[]>` usa `ai.embed` com `outputDimensionality: 768` e `taskType: 'RETRIEVAL_QUERY'`.
- Usar a redução de dimensão oferecida pelo modelo, sem corte silencioso local de vetor incompatível. Validar `embedding.length === 768` e aplicar `normalizeL2`: cada componente dividido pela norma euclidiana. Recusar norma zero, componentes não finitos e cardinalidade divergente; validar vetores reutilizados antes de publicar.
- Aceite numérico: norma L2 de cada vetor persistido difere de 1 em no máximo `1e-5`, considerando a representação numérica persistida. Registrar modelo/finalidade/dimensão nos testes e traces pertinentes, sem chaves de API.
- O planejamento deve verificar a disponibilidade e a tipagem dessas chamadas na versão instalada de Genkit e a compatibilidade com Zod compartilhado. Não se presume API de SDK validada por esta etapa documental.

#### Divisão semântica e identificação de trechos

`MarkdownChunkerService.chunkMarkdown(title: string, body: string)` retorna `DocumentChunkDraft[]`, com `chunkIndex: number`, `headingPath: string | null`, `content: string`, `embeddingInput: string`, `chunkHash: string` e `tokenCount: number`.

- Manter pilha dos cabeçalhos ativos de níveis 1, 2 e 3; cabeçalho de nível N remove níveis maiores ou iguais antes de entrar. Juntar os cabeçalhos com ` > `, preservando seus marcadores: `# Arquitetura > ## Banco de Dados > ### Índices HNSW`.
- Texto não vazio antes do primeiro cabeçalho usa `headingPath = '# ' + title`. Se uma seção de nível quatro surgir nesse texto, permanece conteúdo sob o contexto do título.
- `content` contém somente o corpo da seção, aparado nas extremidades, preservando estrutura interna e código. Cabeçalhos de níveis 1–3 integram o contexto; níveis 4+ continuam no conteúdo.
- `estimateTokens(text) = Math.ceil(text.length / 4)` sobre o conteúdo do trecho; esse valor é estimativa e não tokenização oficial. O contexto adicionado ao embedding não muda `tokenCount`.
- Seção longa é subdividida por fronteiras de parágrafos (`\n\n`, com tratamento equivalente para quebras de linha da nota) fora de código, acumulando unidades até o limite. Uma unidade maior que o limite permanece inteira.
- `embeddingInput` segue exatamente `Título: {title}\nSeção: {headingPath ?? ''}\n\n{content}`.
- `chunkHash` é SHA-256 hexadecimal de `${title}\n${headingPath ?? ''}\n${content.trim()}`. Índice ordinal não compõe o hash. Não alterar o cálculo de `contentHash` bruto entregue pelo parser.

#### Orquestração, transação e falhas

- `ingestDocumentFlow` usa `ai.defineFlow`, nome `ingestDocument`, entrada compartilhada e saída `ingestionResultSchema`. Controller, lote e CLI passam pelo mesmo fluxo e pelas mesmas chamadas rastreáveis. O plano deve evitar recursão entre wrapper e serviço.
- `IngestionService.ingestFile(userId, relativePath, force = false)` valida escopo, filtra elegibilidade, obtém texto com `R2StorageService.getObjectText`, interpreta por `NoteParserService.parseMarkdownNote(r2Key, rawContent)` e aplica skip/diff antes da geração externa.
- Para registrar falhas de leitura ou parsing em documento existente, localizar o documento próprio pela chave válida antes das operações que podem falhar. Não depender de parsing bem-sucedido para encontrar seu diagnóstico anterior.
- No diff, consultar `document_chunks` do documento autorizado e montar a associação `chunkHash -> embedding`; consultar essa associação antes de gerar, inclusive em retomada após falha. `force = true` invalida o reaproveitamento somente em manutenção manual explícita e deve constar no trace; nunca habilitar força implicitamente ou por eventos automáticos.
- Gerar embeddings pendentes antes da publicação. `db.transaction` DEVE fazer upsert em `documents` pelo conflito de `r2Key`, obter o ID, excluir trechos antigos e inserir todos os atuais em ordem, na mesma transação PostgreSQL (`BEGIN ... COMMIT`). Documento existente e pertencimento ao usuário devem ser verificados também na mutação.
- Documento publicado contém `title`, `contentHash`, `environment`, `project`, `docType`, `mimeType = 'text/markdown'`, `docDate`, `metadata`, `status = 'indexed'`, `errorMessage = null`, `updatedAt` atual e `userId` autorizado. Não criar novos documentos para a mesma chave nem usar conflito de chave para trocar proprietário.
- `catch` após eventual rollback registra `status = 'failed'`, `errorMessage` e `updatedAt`; não sobrescreve hash/metadados da última versão consistente de documento existente nem seus trechos.
- Documento novo em falha usa os dados interpretados quando disponíveis; sem parsing completo, usa título do nome do arquivo, ambiente inferível ou `shared` apenas como fallback diagnóstico, tipo `note`, projeto/data nulos e metadados vazios. Hash usa conteúdo bruto quando disponível e SHA-256 de texto vazio quando nem a leitura foi possível. Esse registro permanece `failed`, sem trechos, e não representa conteúdo indexado.
- Falha de banco ao registrar diagnóstico deve ser propagada ou informada como falha de infraestrutura, sem mascarar a causa original. Caminho/identidade inválidos são rejeitados antes de qualquer tentativa de diagnóstico persistido.
- `deleteDocumentByKey(userId: string, relativePath: string): Promise<{ deleted: boolean }>` reutiliza a construção validada de chave e exclui por `user_id` e `r2_key`. FK `ON DELETE CASCADE` remove trechos; a operação não chama exclusão de objeto R2. O construtor de chave atual é privado no storage; o plano deve prever reuso validado por utilitário/provider existente ou exposição mínima, sem duplicar regras.

#### Rotas de controle e comportamento do lote

Todas as rotas usam `@UseGuards(JwtAuthGuard)` e `user.id` de `@CurrentUser()`, sem papel adicional nem `McpTokenGuard`.

| Método e rota | Entrada e efeito | Resposta |
| --- | --- | --- |
| `POST /ingestion/sync-file` | Valida `syncFileRequestSchema`; executa fluxo para a nota própria | HTTP 200 com `IngestionResult`, inclusive falha individual já diagnosticada |
| `POST /ingestion/sync-all` | Valida `syncAllRequestSchema`; lista objetos com `listObjects(user.id, prefix)`; ingere sequencialmente somente notas elegíveis | HTTP 200 com `SyncAllResult` após completar a listagem/processamento; falhas individuais ficam nos resultados |
| `GET /ingestion/documents` | Consulta documentos próprios com contagem de trechos, inclusive zero; ordena por `updatedAt DESC` | HTTP 200 com `IndexedDocumentSummary[]` |

- Lote considera cada objeto da listagem filtrada da Spec 03: arquivos não elegíveis produzem resultado `ignored` sem disparar geração nem parsing. Assim, preserva ingestão sequencial dos `.md` e torna o contador `ignored` observável.
- Não incluir na contagem objetos que o próprio storage omite por serem ocultos/temporários. Não remover documentos automaticamente quando o objeto não aparece no lote.
- Entrada inválida produz HTTP 400 antes de ingestão; autenticação recusada produz 401. Falha global de listagem ou de infraestrutura que impeça diagnóstico não retorna HTTP 200 com lote vazio fictício; segue os erros existentes da aplicação.

#### CLI, Developer UI e verificação da entrega

Scripts de `apps/api/package.json`:

- `ingestion:run`: `tsx src/scripts/run-ingestion.ts`.
- `genkit:ui`: `genkit start -- tsx --watch src/scripts/genkit-dev.ts`.

Execuções esperadas:

```sh
npm run ingestion:run -w apps/api -- --user-id <USER_UUID> --file profissional/projetos/nexus/arquitetura.md
npm run ingestion:run -w apps/api -- --user-id <USER_UUID> --all
npm run ingestion:run -w apps/api -- --user-id <USER_UUID> --file profissional/projetos/nexus/arquitetura.md --force
npm run genkit:ui -w apps/api
```

- Se `R2_VAULT_ROOT` estiver configurada, `--file` usa o caminho físico completo relativo ao UUID, por exemplo `Notas - Project Nexus/Pessoal/Projetos/Project Nexus/Intro.md`, sem mudar a convenção dos comandos.
- Carregar `.env` da raiz pelo mecanismo existente; usar `NestFactory.createApplicationContext(AppModule)`, `IngestionService.ingestFile` ou `syncAllForUser` conforme seleção, e `await app.close()` em finalização garantida, com fechamento do pool PostgreSQL.
- A UI local deve registrar o fluxo com dependências reais para depuração, sem colocar a aplicação administrativa em modo público. Seus traces podem conter conteúdo de notas; manter o uso local e as proteções existentes, sem criar um novo sistema de observabilidade nesta spec.
- Executar `npm install` na raiz; `npm run build -w packages/shared` e `npm run build -w apps/api` sem erros ou warnings de tipagem.
- Testes do chunker devem cobrir hierarquia, crases/tils, código com `#` e linhas em branco, subdivisão por parágrafos, unidade longa, descarte de vazios, índices e determinismo/hash sensível ao contexto.
- Testes de ingestão devem cobrir skip com zero chamadas, três seções com duas reutilizadas e uma gerada, força, não Markdown/anexos, nota vazia, falha externa com preservação de trechos, criação de diagnóstico antes de parsing, retomada, rollback e isolamento. Verificar também batch, finalidade de documento/consulta, normalização e respostas inválidas do serviço de embeddings.
- Evidência real: executar ingestão `--all` com R2 e PostgreSQL reais, demonstrar `documents.status = 'indexed'`, trechos com vetores válidos, reexecução com skip de todas as notas inalteradas e edição de um parágrafo com geração somente do trecho alterado. Demonstrar HTTP 200 nas rotas autenticadas e isolamento com dois usuários; demonstrar exclusão por chave e limpeza de dependentes.
- Aplicar `npm run lint:fix && npm run format`, depois verificar `npm run lint && npm run format:check` na raiz com código zero e lint sem erros ou warnings. Manter ESLint/Prettier centralizados; não criar exclusões para esconder falhas nem configurações divergentes por workspace.
- Credenciais e execução real são dependências da implementação. Esta fase não instala SDKs, executa ingestão real, modifica código de aplicação ou afirma conclusão dos testes e gates da entrega.

### Key Entities *(include if feature involves data)*

- **Proprietário:** usuário existente cuja identidade limita objetos, documentos, trechos e diagnósticos; metadados da nota não podem alterá-lo.
- **Nota interpretada:** conteúdo bruto, hash, título, corpo e metadados obtidos pelo contrato existente; entrada para indexação sem nova interpretação concorrente.
- **Documento indexado:** espelho de uma chave de objeto própria, com metadados, hash da versão consistente, estado e diagnóstico da última tentativa; pode estar falho mantendo trechos anteriores.
- **Rascunho de trecho:** unidade semântica ordenada, com conteúdo limpo, hierarquia, contexto para geração, hash e estimativa de tamanho.
- **Trecho persistido:** rascunho publicado e associado ao documento, acrescido de representação vetorial válida; sua posição pode mudar sem invalidar conteúdo e contexto.
- **Tentativa de ingestão:** usuário, chave, força, ação, motivo, contadores, duração e trace; resultado operacional sem exigir nova tabela de histórico.
- **Resumo de sincronização:** conjunto de resultados individuais com totais por ação; representa os objetos considerados em uma execução.
- **Resumo de documento:** visão de diagnóstico sem conteúdo integral nem vetores, incluindo classificação, status, erro, contagem de trechos e atualização.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% das notas válidas do conjunto de aceite são disponibilizadas com título, classificação e trechos esperados, em ordem, sem alterar nenhum arquivo original; notas vazias ficam identificáveis com zero trechos.
- **SC-002**: Em 100% dos exemplos de hierarquia, introdução, código e seção longa, o conteúdo é preservado na seção correta, sem trechos vazios ou cortes dentro de unidades indivisíveis, e repetições da mesma entrada produzem divisão idêntica.
- **SC-003**: Repetir imediatamente a sincronização sem editar as notas classifica 100% das notas previamente indexadas como inalteradas e realiza zero novas solicitações de geração de representações.
- **SC-004**: Na nota de três seções do aceite, alterar somente um parágrafo de uma seção reaproveita exatamente duas representações e gera exatamente uma; a atualização de metadados sem mudança de contexto gera zero novas representações.
- **SC-005**: Em 100% das falhas simuladas antes ou durante a publicação, zero documentos ficam com conjunto parcialmente substituído; a versão anterior é preservada e, quando o diagnóstico está disponível, a falha pode ser localizada e corrigida por nova tentativa.
- **SC-006**: Com dois proprietários, 100% das tentativas de acesso fora do escopo ou sem credencial válida são recusadas ou mantidas no próprio escopo, com zero documentos, trechos ou resultados alheios acessados ou alterados.
- **SC-007**: Todo lote concluído contabiliza exatamente uma vez 100% dos objetos considerados; arquivos ignorados geram zero solicitações externas, e uma falha individual não impede processar os arquivos seguintes.
- **SC-008**: A pessoa operadora consegue executar ingestão individual, completa e forçada pelos comandos documentados, identificar ação, contagem e duração de cada tentativa e localizar uma execução na ferramenta de traces; 100% dos encerramentos testados liberam os recursos inicializados e distinguem sucesso de falha.
- **SC-009**: A consulta de diagnóstico apresenta 100% dos documentos próprios, inclusive falhos ou sem trechos, com contagem coerente e ordem de atualização; excluir um documento remove 100% dos seus trechos e zero arquivos originais ou documentos de terceiros.

## Assumptions

- **Dependências:** Specs 01–03 estão disponíveis e seus contratos são normativos. A base inspecionada oferece chaves físicas sob UUID, parser configurável, metadados JSON compatíveis e banco com vetores de 768 dimensões; não se presume validação externa das novas integrações.
- **Separação de fases:** esta invocação cria a especificação e sua revisão. O planejamento detalhará compatibilidade do SDK, injeção de dependências, mecanismo transacional e testes sem antecipar as próximas specs.
- **Contratos técnicos explícitos:** bibliotecas, métodos, rotas, arquivos, variáveis e fórmulas desta spec derivam do pedido. A seção de restrições os preserva para o planejamento; os critérios de sucesso descrevem resultados observáveis sem depender desses fornecedores.
- **Raiz e anexos:** caminhos de entrada são físicos e relativos ao usuário; a pasta organizadora configurada só é retirada para interpretação lógica. A identificação de anexos reutiliza a convenção da Spec 03 para `_anexos/` na raiz lógica, sem criar nova gramática para pastas internas com nome semelhante.
- **Ignorados:** para conciliar processamento apenas de Markdown com o contador `ignored`, cada objeto visível no lote recebe resultado, mas só notas elegíveis entram no fluxo completo; individual também aplica filtros antes de leitura. Objetos fora da raiz lógica configurada são ignorados com motivo específico.
- **Limite semântico:** o tamanho configurado é alvo estimado, não teto rígido para parágrafo ou código indivisível. Não se introduz segmentação por frases, tokenizer adicional, sobreposição de trechos ou corte arbitrário.
- **Hash e força:** otimizações usam o conteúdo atual e o mesmo perfil configurado de geração. `force = true` é a exceção de manutenção manual explícita formalizada no princípio IV da constituição 2.0.0, com registro no trace e sem acionamento implícito ou por eventos automáticos; reindexar com força é necessário após mudança de modelo ou política que exija regeneração, sem exigir novo campo de versão no schema desta entrega.
- **Falhas:** dados incompletos de nota nova servem apenas ao diagnóstico `failed`; fallback `shared` não autoriza indexar nota sem ambiente válido. Reingestão bem-sucedida substitui integralmente esses valores. Sem banco disponível não se promete persistência do próprio diagnóstico.
- **Contadores:** geração/reutilização no resultado quantificam uma publicação concluída; consumo externo de uma tentativa fracassada é observado no trace. Nenhum histórico de tentativas precisa ser persistido em tabela nova.
- **Lote e exclusão:** o lote não é uma transação única entre arquivos; atomicidade é por documento. Arquivo removido do R2 não causa exclusão automática nesta spec, que oferece apenas a operação interna explícita por chave.
- **Concorrência:** execução sequencial do lote reduz sobreposição interna; chamadas simultâneas ainda exigem publicação consistente, sem garantia de uma única chamada externa. Não implementar fila/debounce ou lock distribuído da etapa futura.
- **CLI:** código 0 descrito pelo pedido corresponde a execução concluída sem falhas; falhas individuais ou globais exigem código diferente de 0. O usuário informado deve existir, e recursos são fechados também nos caminhos de erro.
- **Evidências externas:** conta/bucket R2, notas de teste, usuário existente, PostgreSQL, chave Gemini, rede e sessão administrativa válidos são necessários para aceites reais. Ausência dessas evidências não autoriza marcar implementação concluída.
