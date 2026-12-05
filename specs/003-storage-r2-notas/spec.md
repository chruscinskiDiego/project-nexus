# Feature Specification: Spec 03 — Storage R2 & Contrato de Notas

**Feature Branch**: `feat/r2` (branch existente; nenhum hook de criação configurado).

**Feature Directory**: `specs/003-storage-r2-notas`

**Created**: 2026-12-02

**Status**: Concluída em 2026-12-05 — 56/56 tarefas, testes e gates locais, smoke/HTTP com R2 real e comparação completa do sync aprovados.

## Complemento aprovado — seleção parcial do cofre (2026-12-05)

O responsável definiu `Notas - Project Nexus/` como única árvore local participante.
O Remotely Save usa `^Notas - Project Nexus(/|$)` em Regex Of Paths To Allow e o UUID
em Change The Remote Prefix. Seleção local e destino remoto são configurações distintas.

- **FR-027:** oferecer `R2_VAULT_ROOT` opcional, vazio/ausente para a convenção original.
  Quando preenchido, remover esse prefixo exato somente para inferência, preservar
  r2Key/relativePath/hash físicos, recusar parsing fora dessa raiz e gerar caminhos de
  diário/smoke dentro dela. Validar a configuração no schema Zod compartilhado; rejeitar
  traversal, separadores ambíguos, diretórios ocultos e caracteres de controle. O wrapper
  genérico de storage continua limitado pelo UUID, sem mover ou reescrever objetos.

Aceite adicional: `Notas - Project Nexus/Pessoal/Projetos/Project Nexus/Intro.md`
infere pessoal/project-nexus/note, e a nota Profissional/Projetos/BI Ticket Automation
infere profissional/bi-ticket-automation/note. Anexos continuam shared; caminhos com
prefixo apenas semelhante não são aceitos pelo parser configurado. Constituição 1.3.0.

**Input**: User description: "Implementar armazenamento de objetos integrado ao Cloudflare R2, com isolamento por usuário, convenção de caminhos compatível com Obsidian/Remotely Save, contrato compartilhado de frontmatter YAML, leitura, escrita, serialização, inferência automática de metadados, hash de conteúdo e verificação isolada antes do pipeline de ingestão da Spec 04."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Armazenar e consultar somente meus arquivos (Priority: P1)

Como pessoa usuária do Nexus, quero que meus arquivos mantenham a organização do meu cofre de notas e sejam acessíveis somente no meu espaço, para usar várias máquinas sem misturar meus dados com os de outras pessoas.

**Why this priority**: O armazenamento é a fonte dos arquivos e precisa garantir integridade e isolamento antes da indexação.

**Independent Test**: Com dois proprietários distintos, gravar, consultar, listar, obter acesso temporário e remover arquivos por suas identidades; conferir conteúdo, metadados e ausência de acesso cruzado, sem executar ingestão.

**Acceptance Scenarios**:

1. **Given** um usuário válido e um caminho relativo de nota, **When** seu conteúdo é gravado, **Then** o arquivo fica sob o diretório desse usuário e a confirmação contém chave, ETag disponível e hash do conteúdo enviado.
2. **Given** notas e anexos existentes, **When** o proprietário consulta conteúdo textual, conteúdo binário ou somente propriedades, **Then** recebe o texto UTF-8, os bytes correspondentes ou as propriedades contratadas, sem modificar o objeto; a leitura binária preserva todos os bytes.
3. **Given** arquivos de dois usuários, inclusive mais arquivos do que cabe em uma página do serviço, **When** um deles lista todos os seus arquivos ou restringe por prefixo, **Then** recebe todos os objetos elegíveis no seu prefixo, sem itens do outro usuário nem arquivos ignorados.
4. **Given** traversal, identificador de usuário inválido ou chave completa alheia apresentada a uma operação que recebe chave completa, **When** ocorre a validação, **Then** a operação é rejeitada antes de acessar o armazenamento, sem leitura, alteração, exclusão ou emissão de acesso temporário.
5. **Given** um objeto próprio, **When** o proprietário solicita endereço temporário de leitura, **Then** recebe acesso assinado apenas àquele objeto pelo prazo permitido; omissão usa o padrão configurado e prazo fora dos limites é recusado.
6. **Given** um objeto inexistente, **When** seu conteúdo é solicitado, **Then** a ausência é informada; consulta somente de propriedades retorna ausência. Após exclusão de um objeto existente, a consulta de propriedades também informa ausência.
7. **Given** falha de autenticação com o armazenamento, rede ou serviço, **When** ocorre uma operação, **Then** a falha é reportada sem credenciais e não é apresentada como objeto ausente nem como sucesso.

---

### User Story 2 - Usar notas com metadados inferidos e editáveis (Priority: P1)

Como pessoa que organiza notas no Obsidian, quero que ambiente, projeto, tipo, data e título sejam reconhecidos pelas pastas e pelo texto, podendo sobrescrevê-los no cabeçalho da nota, para evitar preenchimento manual repetitivo.

**Why this priority**: Um contrato previsível permite aproveitar notas existentes e prepara a ingestão sem depender dela.

**Independent Test**: Interpretar notas locais com chaves de exemplo, com e sem frontmatter, e comparar resultados com a tabela de inferência, sem conexão ao armazenamento.

**Acceptance Scenarios**:

1. **Given** notas sem frontmatter nos caminhos da tabela de inferência, **When** são interpretadas, **Then** ambiente, projeto, tipo e data correspondem exatamente à tabela; tags ausentes resultam em lista vazia.
2. **Given** ambiente ou projeto no caminho com acentos, maiúsculas e espaços, **When** os metadados são inferidos, **Then** ficam em minúsculas, sem acentos e com espaços convertidos em hífens, preservando a chave física original.
3. **Given** valores válidos explícitos de `environment`, `project`, `type`, `date` e `title`, **When** a nota é interpretada, **Then** cada valor explícito prevalece sobre o inferido; `project: null` e `date: null` removem a inferência correspondente. Campos omitidos usam a inferência.
4. **Given** título no frontmatter, primeiro H1 no corpo e nome do arquivo diferentes, **When** a nota é interpretada, **Then** usa o título do frontmatter; sem ele, o primeiro H1; sem ambos, o nome sem `.md`.
5. **Given** a mesma data YAML com e sem aspas, ou já representada como objeto de data, **When** o frontmatter é validado, **Then** a data de saída é a mesma string `YYYY-MM-DD`.
6. **Given** tags e campos extras como `status`, `aliases` e objeto livre, **When** a nota é interpretada, **Then** tags ficam na lista própria e em `metadata`; extras são preservados em `metadata`, sem duplicar ali `title`, `environment`, `project`, `type` ou `date`.
7. **Given** campo conhecido inválido ou YAML malformado, **When** a nota é interpretada, **Then** recebe erro estruturado com campo ou causa identificável, sem produzir nota aparentemente válida substituindo o erro por inferência.
8. **Given** arquivo sob `_anexos/`, **When** seu caminho é classificado, **Then** recebe ambiente inferido `shared` e classificação de anexo; conteúdo binário não é submetido ao parser Markdown.
9. **Given** campos extras com estrutura JSON e data YAML válida, **When** a nota é interpretada, **Then** preserva nomes e estrutura, normalizando a data extra para ISO completo; ciclo, número não finito ou tipo incompatível gera erro estruturado com caminho do campo, sem alterar rawContent ou contentHash.

---

### User Story 3 - Gerar notas compatíveis e reconhecer mudanças de conteúdo (Priority: P1)

Como pessoa que utilizará registros criados pelo Nexus, quero notas com cabeçalho válido e conteúdo identificável de forma consistente, para que o Obsidian consiga abri-las e as próximas etapas reconheçam alterações sem perder metadados.

**Why this priority**: Serialização e identificação do conteúdo são contratos para futuras ferramentas de escrita e ingestão incremental.

**Independent Test**: Serializar e interpretar novamente notas com campos conhecidos, nulos, tags e campos livres; comparar valores, corpo normalizado e hashes em execuções repetidas.

**Acceptance Scenarios**:

1. **Given** frontmatter válido e corpo Markdown, **When** a nota é serializada e interpretada novamente, **Then** preserva valores normalizados dos campos conhecidos, tags e extras, com corpo aparado nas extremidades e uma quebra de linha final.
2. **Given** a mesma entrada validada e corpo, **When** a serialização se repete, **Then** produz exatamente o mesmo conteúdo; valores ausentes não se tornam texto `undefined`, e nulos explícitos são preservados.
3. **Given** conteúdo bruto idêntico como texto ou como seus bytes UTF-8, **When** seu hash é calculado, **Then** o resultado é o mesmo identificador hexadecimal de 64 caracteres; alterações nos bytes de corpo ou frontmatter mudam o hash nos exemplos verificados.
4. **Given** ambiente `Profíssional` e data `2026-12-02`, **When** o caminho de diário é gerado, **Then** resulta em `profissional/diario/2026/2026-12-02.md`; ambiente vazio ou contendo separadores/traversal e data fora do contrato são recusados.
5. **Given** frontmatter inválido, **When** é solicitada serialização, **Then** recebe erro de validação e nenhum conteúdo apresentado como nota válida é produzido.
6. **Given** extras válidos ou propriedades de primeiro nível ausentes por valor `undefined`, **When** a nota é serializada, **Then** preserva os extras normalizados e omite as propriedades ausentes; `undefined` em estrutura aninhada, ciclos e valores não representáveis em JSON são rejeitados com caminho do campo.

---

### User Story 4 - Diagnosticar o armazenamento antes da ingestão (Priority: P2)

Como pessoa operadora do Nexus, quero um teste completo pelo terminal e uma consulta administrativa autenticada, para confirmar conexão, isolamento e interpretação das notas antes de ativar o pipeline de ingestão.

**Why this priority**: A verificação isolada distingue problemas de configuração ou armazenamento de problemas das entregas seguintes.

**Independent Test**: Executar o smoke test com usuário de teste e consultar o diagnóstico com sessões de dois usuários e credenciais inválidas; observar resultados sem criar documentos ou embeddings.

**Acceptance Scenarios**:

1. **Given** configuração válida e usuário de teste informado, **When** o smoke test é executado, **Then** serializa uma nota, faz upload, confirma presença na listagem, lê e interpreta o conteúdo, apresenta metadados inferidos, frontmatter validado e hash, gera endereço temporário, exclui a nota e confirma ausência, terminando com código 0.
2. **Given** argumento ausente/inválido, configuração inválida ou falha em qualquer etapa, **When** o smoke test é executado, **Then** termina com código diferente de 0 e diagnóstico da etapa; se criou o objeto, tenta removê-lo e informa eventual falha de limpeza, sem anunciar sucesso.
3. **Given** arquivo preexistente no caminho reservado ao smoke test, **When** o teste é iniciado, **Then** recusa sobrescrevê-lo e não o exclui.
4. **Given** sessão administrativa válida de usuário ativo, **When** consulta o diagnóstico com ou sem prefixo, **Then** recebe HTTP 200 e apenas resumos dos próprios objetos elegíveis; sem correspondências, recebe lista vazia.
5. **Given** credencial ausente, inválida, expirada, token MCP ou usuário inativo, **When** consulta o diagnóstico, **Then** recebe HTTP 401 e não acessa o armazenamento.
6. **Given** sessão válida, **When** o cliente inclui outro identificador de usuário ou prefixo com traversal, **Then** não amplia o escopo: a identidade vem exclusivamente da sessão e traversal resulta em HTTP 400.

---

### User Story 5 - Sincronizar meu cofre sem adicionar o usuário às pastas locais (Priority: P2)

Como pessoa que edita no Obsidian, quero configurar a sincronização para meu diretório remoto mantendo localmente apenas minhas pastas habituais, para que as mesmas notas sejam reconhecidas pelo Nexus.

**Why this priority**: O sync confirma que a organização diária das notas corresponde à convenção do armazenamento.

**Independent Test**: Seguir o guia com cofre de teste contendo nota profissional, estudo pessoal, diário e anexo; executar sync inicial e comparar os objetos listados com os caminhos esperados.

**Acceptance Scenarios**:

1. **Given** plugin configurado conforme o guia e diretório remoto igual ao UUID do usuário, **When** sincroniza `profissional/`, `pessoal/` e `_anexos/`, **Then** os arquivos aparecem sob `{user_id}/...`, sem adicionar esse diretório à árvore local nem duplicá-lo na chave remota.
2. **Given** notas sincronizadas e sessão do proprietário, **When** consulta o diagnóstico, **Then** caminhos e tamanhos correspondem aos arquivos enviados e uma nota lida pode ser interpretada pelo contrato.
3. **Given** arquivos internos ou temporários sincronizados, **When** o Nexus lista objetos elegíveis, **Then** esses arquivos não aparecem; anexos legítimos continuam listados e disponíveis para leitura binária.

### Edge Cases

- **Identidade e fronteira:** exigir UUID válido no primeiro segmento; testar outro UUID, prefixo textual parecido, chave sem usuário e chave sem caminho de objeto. Frontmatter nunca altera proprietário nem autoriza outro prefixo.
- **Separadores e traversal:** normalizar `\` para `/` e remover barras iniciais do caminho relativo; rejeitar segmento `..` antes de filtrar ocultos ou acessar o serviço. Caminho vazio é aceito somente para listar a raiz, não para operar sobre objeto.
- **Pastas e temporários:** ignorar chaves terminadas em `/`, qualquer segmento iniciado por `.`, incluindo `.obsidian`, `.trash`, `.git` e `.DS_Store`, e arquivos `*.tmp` ou `*.conflict*`, em qualquer profundidade.
- **Projeto inexistente:** `profissional/projetos/nota.md` não tem diretório de projeto e resulta em null. Somente terceiro segmento de diretório, seguido do arquivo, permite inferir projeto.
- **Diário em qualquer profundidade:** `diario` e `daily` são segmentos completos de diretório, não substrings de nomes. Nome datado fora deles preenche data, mas continua `type = note`.
- **Precedência independente:** tipo explícito não altera data inferida; título explícito não altera caminho. Campo omitido difere de nulo, permitido somente onde o contrato prevê.
- **Limites do frontmatter:** testar títulos de 1/200 caracteres, ambientes de 1/60, projetos de 1/100 após trim, vazios, excedentes, tipo desconhecido e tags vazias. Array de tags vazio é válido; string única em `tags` é inválida.
- **Datas YAML:** aceitar string aparada e objeto de data válido, normalizando este por ISO em UTC. Manter a validação textual fornecida, sem acrescentar validação de calendário ao schema.
- **Conteúdo bruto:** preservar `rawContent` integral; espaços, quebras de linha ou frontmatter alterados podem mudar o hash. Não calculá-lo apenas sobre o corpo nem sobre reserialização da nota lida.
- **Notas vazias e sem cabeçalho:** Markdown vazio usa título do arquivo e metadados do caminho; ausência de frontmatter não é erro. YAML inválido não equivale a cabeçalho ausente.
- **Nota na raiz do usuário:** sem diretório de ambiente, exigir `environment` explícito válido no frontmatter; sem esse valor, recusar a interpretação por falta de ambiente. A listagem continua disponível para diagnosticar o arquivo.
- **YAML inseguro:** cabeçalhos não podem executar código; tags ou construções que exijam execução são rejeitadas pelo mecanismo seguro, com erro controlado.
- **Campos livres:** Date extra válida vira ISO completo, enquanto `date` conhecido permanece YYYY-MM-DD. Aceitar aliases não cíclicos copiando a estrutura; rejeitar ciclos, não finitos, tipos não JSON e `undefined` aninhado. Na serialização, omitir propriedades de primeiro nível com valor `undefined` como ausentes. Nunca descartar silenciosamente um campo informado com valor incompatível.
- **Ausência versus falha:** somente resposta de objeto ausente se converte em ausência; credencial recusada, falta de permissão e indisponibilidade não viram null ou lista vazia de sucesso.
- **Prazo temporário:** limites inclusivos 60 e 86400 segundos são aceitos; fracionários, menores ou maiores são recusados na configuração e no override.
- **Limpeza do smoke:** remover somente o objeto criado pela execução e encerrar recursos em sucesso e falha; falha de remoção ou confirmação de ausência impede saída 0.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O armazenamento DEVE ser fonte única dos arquivos, preservando a organização relativa do cofre sob `{user_id}/`, sem depender de ingestão ou escrita de registros de documentos.
- **FR-002**: Toda operação de armazenamento DEVE receber UUID de usuário explicitamente e limitar a chave ao prefixo exato `{userId}/`. Operações que aceitem chave completa DEVEM conferir sua correspondência com o usuário autorizado antes de acessar objetos.
- **FR-003**: A construção de chave DEVE normalizar separadores e remover barras iniciais, rejeitando traversal por segmento `..` e caminho de objeto vazio. Normalização de metadados NÃO DEVE renomear objetos físicos.
- **FR-004**: O sistema DEVE gravar texto ou bytes com tipo de conteúdo e retornar chave, ETag disponível e hash do conteúdo enviado; o tipo padrão de nota DEVE ser `text/markdown; charset=utf-8`.
- **FR-005**: O sistema DEVE permitir leitura textual UTF-8, leitura binária sem alterar bytes, consulta de propriedades sem baixar corpo e exclusão. Leitura ausente DEVE produzir erro de não encontrado; propriedades ausentes DEVEM retornar null.
- **FR-006**: A listagem DEVE percorrer todas as páginas do prefixo do usuário, aceitar prefixo relativo, filtrar ignorados e retornar chave, caminho relativo, tamanho, ETag e data de modificação serializada, com null nos metadados opcionais ausentes.
- **FR-007**: O filtro de elegibilidade DEVE ignorar qualquer segmento iniciado por `.`, arquivos `*.tmp`, `*.conflict*` e chaves terminadas em `/`, inclusive em subpastas. Anexos legítimos NÃO DEVEM ser excluídos por serem binários.
- **FR-008**: O sistema DEVE gerar acesso temporário assinado de download somente para objeto do usuário, com prazo inteiro entre 60 e 86400 segundos e padrão configurado quando não houver override.
- **FR-009**: A inferência DEVE obter ambiente do primeiro diretório relativo e projeto do diretório após `projetos` ou `projects` na segunda posição, quando existir arquivo abaixo dele; ambiente e projeto inferidos DEVEM seguir a normalização da convenção.
- **FR-010**: A inferência DEVE atribuir `daily-log` a caminhos com diretório `diario` ou `daily`, e `note` aos demais; DEVE extrair data somente de arquivo `YYYY-MM-DD.md`. Projeto e data não inferíveis DEVEM ser null.
- **FR-011**: Caminhos sob `_anexos/` DEVEM receber ambiente inferido `shared` e classificação de anexo, permitindo leitura binária sem interpretação como nota Markdown.
- **FR-012**: O contrato de frontmatter DEVE validar campos conhecidos com os limites fornecidos, aceitar cabeçalho ausente e preservar campos livres conforme a política de representação JSON abaixo; entrada inválida DEVE produzir erro estruturado, sem fallback silencioso do campo inválido. O passthrough do schema NÃO DEVE substituir a validação de representação feita pelo parser e serializer.
- **FR-013**: Datas de frontmatter DEVEM aceitar string ou objeto de data e produzir string `YYYY-MM-DD`; nulo explícito DEVE continuar nulo. Validação textual e limites DEVEM ser os do contrato fornecido.
- **FR-014**: Valores explícitos válidos de ambiente, projeto, tipo, data e título DEVEM prevalecer individualmente sobre os inferidos, inclusive projeto e data nulos. Título DEVE seguir frontmatter, primeiro H1 e nome do arquivo, nessa ordem.
- **FR-015**: A nota interpretada DEVE conter chave, título, ambiente, projeto, tipo, data, tags, extras, corpo sem frontmatter, conteúdo bruto integral e hash. Tags ausentes DEVEM resultar em `[]`; `metadata` DEVE preservar tags presentes e extras normalizados conforme a política JSON, excluindo os cinco campos conhecidos indicados. Normalização de metadata NÃO DEVE alterar rawContent ou seu hash.
- **FR-016**: O hash DEVE ser SHA-256 hexadecimal dos bytes originais; texto DEVE ser tratado como UTF-8. Gravação, parser e utilitário DEVEM produzir o mesmo hash para os mesmos bytes, sem normalização prévia.
- **FR-017**: A serialização DEVE validar frontmatter e a representação dos extras, preservar extras normalizados e nulos, omitir propriedades de primeiro nível com valor `undefined` como ausentes e produzir Markdown/YAML seguro e determinístico para a mesma entrada, com corpo equivalente a `body.trim() + '\n'`. Valores incompatíveis aninhados DEVEM produzir erro estruturado em vez de descarte silencioso.
- **FR-018**: O gerador de caminho de diário DEVE validar ambiente e data e produzir `{environment_normalizado}/diario/{year}/{date}.md`, sem permitir separadores ou traversal no ambiente.
- **FR-019**: O diagnóstico DEVE listar exclusivamente objetos do usuário da sessão administrativa, aceitar prefixo relativo e aplicar o mesmo filtro; nenhum identificador do cliente DEVE substituir a identidade autenticada.
- **FR-020**: O diagnóstico DEVE exigir somente a autenticação administrativa existente; credenciais MCP NÃO DEVEM conceder acesso. Sessões recusadas DEVEM resultar em HTTP 401 e caminhos inválidos em HTTP 400.
- **FR-021**: O smoke test DEVE carregar configuração, exigir UUID e verificar serialização, upload, listagem, leitura, parsing, hash, acesso temporário, exclusão e ausência final. Código 0 DEVE significar aprovação de todas essas verificações.
- **FR-022**: O smoke test DEVE apresentar metadados inferidos, frontmatter validado e hash, identificar falhas sem expor credenciais de armazenamento, recusar sobrescrita de arquivo existente e tentar limpar seu objeto em falhas posteriores ao upload.
- **FR-023**: A configuração DEVE documentar e validar conta, credenciais, bucket, endpoint e prazo padrão; falhas DEVEM identificar campos sem revelar valores secretos. Schemas de ambiente e notas DEVEM ficar centralizados no pacote compartilhado.
- **FR-024**: O guia DEVE permitir configurar o diretório remoto por UUID mantendo a árvore local sem esse prefixo e demonstrar verificação do sync inicial por listagem autenticada.
- **FR-025**: A entrega DEVE ser verificável por testes do parser, smoke real, diagnóstico autenticado e sync inicial documentado, com builds dos workspaces afetados e gates de estilo da raiz aprovados.
- **FR-026**: Esta entrega NÃO DEVE implementar chunking, embeddings, escrita em `documents`/`document_chunks`, ferramentas ou servidor MCP, webhooks, debounce ou interface web.

### Restrições fornecidas pelo usuário e pela constituição

As restrições abaixo preservam contratos técnicos expressamente solicitados. Não constituem código implementado nem substituem o plano da fase seguinte.

#### Convenção de paths e exemplos verificáveis

Toda chave completa tem a forma `{userId}/{relativePath}`. O primeiro segmento é UUID; os exemplos omitem esse prefixo por legibilidade.

| Caminho relativo | environment | project | docType | docDate | Classificação |
| --- | --- | --- | --- | --- | --- |
| `profissional/projetos/nexus/arquitetura.md` | `profissional` | `nexus` | `note` | null | Nota |
| `profissional/projetos/cliente-x/contrato.md` | `profissional` | `cliente-x` | `note` | null | Nota |
| `profissional/diario/2026/2026-12-02.md` | `profissional` | null | `daily-log` | `2026-12-02` | Nota |
| `pessoal/estudos/nota.md` | `pessoal` | null | `note` | null | Nota |
| `pessoal/projetos/financas/plano.md` | `pessoal` | `financas` | `note` | null | Nota |
| `pessoal/diario/2026/2026-12-02.md` | `pessoal` | null | `daily-log` | `2026-12-02` | Nota |
| `profissional/projects/Néxus App/nota.md` | `profissional` | `nexus-app` | `note` | null | Nota |
| `pessoal/daily/2026/2026-12-02.md` | `pessoal` | null | `daily-log` | `2026-12-02` | Nota |
| `pessoal/estudos/2026-12-02.md` | `pessoal` | null | `note` | `2026-12-02` | Nota |
| `_anexos/diagrama.png` | `shared` | null | `note` | null | Anexo binário; não passa pelo parser de notas |

- Nome de arquivo não infere `architecture`: esse tipo depende de frontmatter. A regex de data é `^(\d{4}-\d{2}-\d{2})\.md$`.
- `inferMetadataFromKey` e `shouldIgnoreKey` devem compartilhar convenções entre parser e listagem; autorização do proprietário no acesso ao R2 continua obrigatória.

#### Contratos compartilhados de notas

Schemas e tipos em `packages/shared/src/schemas/note.schema.ts`, reexportados em `packages/shared/src/index.ts`; preservar o contrato de tokens existente.

| Contrato | Campos e regras |
| --- | --- |
| `docTypeSchema` / `DocType` | Enumeração `daily-log`, `architecture`, `meeting`, `snippet`, `reference`, `note`; tipo inferido do schema. |
| `noteFrontmatterSchema` / `NoteFrontmatter` | Objeto com campos opcionais e passthrough para campos livres. `title`: string com trim, 1–200; `environment`: string com trim, 1–60; `project`: string com trim, 1–100, ou null; `type`: enumeração; `date`: data normalizada ou null; `tags`: array de strings com trim e mínimo 1 por item. Tipo inferido da saída validada. |
| Data do frontmatter | União de string e objeto `Date`; objeto válido usa `toISOString().slice(0, 10)` e string usa trim; validar saída por `^\d{4}-\d{2}-\d{2}$`, com mensagem `date must be in YYYY-MM-DD format`. Data YAML sem aspas deve ser aceita mesmo se convertida em `Date` pela engine. |
| `PathMetadata` e schema correspondente | Inferência validada de ambiente, projeto anulável, tipo, data anulável e classificação de anexo; não representa autorização. A forma exportada deve ser fixada no plano para consumo compartilhado. |
| `ParsedNote` | `r2Key`, `title`, `environment`: string; `project`: string ou null; `docType`: DocType; `docDate`: string ou null; `tags`: string[]; `metadata`: Record<string, unknown>; `body`, `rawContent`, `contentHash`: string. |
| `StorageObjectSummary` | `r2Key`, `relativePath`: string; `size`: number; `etag`, `lastModified`: string ou null, com modificação em ISO. |

#### Política de representação dos campos livres

O schema mantém passthrough para campos livres. Parser e serializer DEVEM aplicar a mesma política de representação, preparando metadata para uso futuro como JSON sem persistir documentos nesta entrega:

- Aceitar null, strings, booleanos, números finitos, arrays e objetos simples com propriedades próprias de string, preservando nomes, valores e estrutura.
- Converter Date extra válida em string ISO completa em UTC; somente o campo conhecido `date` é normalizado para YYYY-MM-DD.
- Aceitar aliases YAML não cíclicos copiando seus valores. Rejeitar ciclos, Date inválida, números não finitos e tipos não representáveis em JSON, identificando o caminho do campo por `INVALID_NOTE_METADATA`.
- Na serialização, omitir propriedades de primeiro nível com valor `undefined` como ausentes; `undefined` em arrays ou objetos aninhados é inválido, assim como funções, símbolos, bigint, Map, Set e valores binários em metadata.
- Preservar chaves livres sem mutar protótipos, descartar conteúdo ou converter valores incompatíveis arbitrariamente para texto. A política não modifica rawContent nem contentHash.

| Exemplo de campo livre | Resultado |
| --- | --- |
| `status: draft`, `aliases: [Apelido]` | Preservar string e array em metadata. |
| `reviewedAt: 2026-12-02` interpretado como Date pelo YAML | `reviewedAt: "2026-12-02T00:00:00.000Z"` em metadata. |
| Alias YAML para estrutura sem ciclo | Preservar estrutura equivalente, sem exigir identidade de referência. |
| `score: .nan` ou `score: .inf` | Rejeitar com caminho `score`; não substituir por null. |
| `extra: &x { self: *x }` | Rejeitar o ciclo com caminho do campo. |
| Entrada de serialização com propriedade superior `status: undefined` | Omitir status; valor aninhado equivalente é erro. |

#### Superfície de armazenamento e parser

| Operação solicitada | Comportamento contratado |
| --- | --- |
| `buildUserKey(userId, relativePath)` | Helper interno: normalizar separadores, remover barras iniciais, recusar traversal por `BadRequestException` e retornar `${userId}/${cleanRelativePath}`. |
| `putObject(params)` | Recebe `userId`, `relativePath`, conteúdo string ou Buffer e tipo opcional; retorna `{ r2Key, etag, contentHash }`. |
| `getObjectText(userId, relativePath)` | Retorna `{ r2Key, content, contentType, etag, lastModified }`; objeto ausente/`NoSuchKey` gera `NotFoundException`. |
| `getObjectBuffer(userId, relativePath)` | Conteúdo como Buffer para anexos, preservando bytes e isolamento; ausência segue o erro de leitura. |
| `headObject(userId, relativePath)` | Retorna `size`, `contentType`, `etag`, `lastModified`, sem corpo, ou null se não existir. |
| `deleteObject(userId, relativePath)` | Remove somente a chave construída para esse usuário. |
| `listObjects(userId, prefix?)` | Retorna `StorageObjectSummary[]` sob `${userId}/${prefix ?? ''}`, percorrendo `ContinuationToken` e aplicando `shouldIgnoreKey`. |
| `getPresignedDownloadUrl(userId, relativePath, expiresInSeconds?)` | URL de download assinada com TTL padrão configurado e override validado. |
| `computeContentHash(rawContent)` | Aceita string ou Buffer; SHA-256 hexadecimal do conteúdo bruto conforme `crypto.createHash('sha256').update(rawContent).digest('hex')`. |
| `parseMarkdownNote(r2Key, rawContent)` | Valida chave/frontmatter, infere metadados, aplica precedência/título, separa corpo/extras, preserva bruto e retorna `ParsedNote`. O chamador verifica correspondência com a identidade autorizada. |
| `serializeMarkdownNote(frontmatter, body)` | Valida frontmatter e usa `matter.stringify(body.trim() + '\n', cleanFrontmatter)`, preservando extras e nulos explícitos. |
| `buildDailyLogRelativePath(environment, date)` | Caminho determinístico de diário com ambiente normalizado e ano extraído da data. |

- `StorageModule` em `apps/api` encapsula `S3Client`, com `region: 'auto'`, `R2_ENDPOINT` e credenciais do ambiente; usar `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` e `gray-matter`.
- Instalação na raiz: `npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner gray-matter -w apps/api`.
- YAML deve usar engine segura, sem execução de JavaScript; não habilitar avaliação de código em outras linguagens de frontmatter.
- Organização solicitada em `apps/api/src/storage`: `storage.controller.ts`, `storage.module.ts`, `r2-storage.service.ts`, `note-parser.service.ts`, `note-parser.service.spec.ts`; CLI em `apps/api/src/scripts/storage-smoke.ts`.
- `GET /storage/objects?prefix=profissional` usa exclusivamente `@UseGuards(JwtAuthGuard)` e `user.id` autenticado, retornando lista de resumos. Não introduz papel adicional de administrador nem usa `McpTokenGuard`.

#### Configuração de ambiente

Atualizar `.env.example` e validação exposta por `apps/api/src/config/env.schema.ts`. Esse arquivo já reexporta o schema compartilhado; a fonte permanece `packages/shared/src/env.schema.ts`, sem validações locais divergentes.

| Variável | Validação | Exemplo/padrão |
| --- | --- | --- |
| `R2_ACCOUNT_ID` | String não vazia | `your-cloudflare-account-id` |
| `R2_ACCESS_KEY_ID` | String não vazia | `your-r2-access-key-id` |
| `R2_SECRET_ACCESS_KEY` | String não vazia | `your-r2-secret-access-key` |
| `R2_BUCKET_NAME` | String não vazia | `nexus-vault` |
| `R2_ENDPOINT` | URL válida explícita | `https://your-cloudflare-account-id.r2.cloudflarestorage.com` |
| `R2_PRESIGNED_URL_TTL_SECONDS` | Coerção numérica, inteiro, mínimo 60 e máximo 86400 | Padrão `900` |

#### Smoke test e guia de sincronização

- Script em `apps/api/package.json`: `storage:smoke` executa `tsx src/scripts/storage-smoke.ts`. Uso: `npm run storage:smoke -w apps/api -- --user-id <USER_UUID>`.
- Carregar `.env` da raiz pelo mecanismo existente e instanciar armazenamento/parser sem exigir ingestão. O plano deve permitir teste isolado sem troca interativa de credenciais de login.
- Usar frontmatter válido com tags e campo livre, deixando ambiente/projeto inferíveis; conferir hash entre upload, leitura e parsing e apresentar frontmatter validado na saída.
- Usar um único caminho `profissional/projetos/nexus/_smoke-test.md`, prefixado pelo usuário. A referência alternativa `_smoke/2026-12-02-test.md` do pedido é exemplo de nota temporária, não segundo objeto necessário. Recusar sobrescrita; limpar somente objeto criado pelo teste.
- Gerar URL temporária, remover o objeto e confirmar `headObject === null`. A emissão da URL antes da exclusão não substitui confirmação de ausência.
- O guia deve orientar: instalar Remotely Save; escolher `S3 or S3-compatible`; configurar endpoint `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, região `auto`, Access Key ID e Secret Access Key, bucket igual a `R2_BUCKET_NAME`, URL Style `Path-Style` e Remote Base Directory igual a `<seu_user_id_uuid>`.
- Documentar opção de desativar sync de ocultos, sync inicial e verificação por `GET /storage/objects`. Filtros do backend continuam obrigatórios mesmo quando o plugin envia arquivos internos.

#### Verificação e gates da implementação

- `npm install` na raiz e builds `npm run build -w packages/shared` e `npm run build -w apps/api` devem concluir sem erros ou warnings de tipagem.
- Testes de `NoteParserService` devem cobrir exemplos de inferência, aliases de diretórios, precedência inclusive null, datas YAML string/Date, três fallbacks de título, extras/tags, ignorados, traversal e ciclo serializar/interpretar com hash determinístico. Verificar também isolamento/paginação de storage e autenticação do diagnóstico com dois usuários.
- Smoke real deve terminar com código 0; diagnóstico autenticado deve retornar HTTP 200 somente com objetos próprios e demonstrar rejeições. Sync inicial deve ter evidência dos caminhos remotos sob o UUID correto.
- Aplicar `npm run lint:fix && npm run format` e verificar `npm run lint && npm run format:check` na raiz, com código zero e lint sem erros nem warnings. ESLint/Prettier da raiz são normativos; não criar padrões divergentes por workspace. Registrar resultados nas evidências da implementação.
- Credenciais reais e sync manual dependem do ambiente do operador; ausência de evidência não autoriza declarar esses aceites concluídos. Nesta fase de especificação não se instalam dependências, executa smoke ou altera código de aplicação.

### Key Entities *(include if feature involves data)*

- **Proprietário:** usuário UUID das Specs 01–02; define a raiz exclusiva dos acessos, independentemente de metadados da nota.
- **Objeto armazenado:** arquivo textual ou binário identificado por chave com proprietário e caminho relativo; conteúdo, tamanho, tipo, ETag e última modificação quando disponíveis.
- **Metadados de caminho:** ambiente, projeto, tipo, data e indicação de anexo inferidos, usados quando não há valor explícito aplicável.
- **Frontmatter de nota:** cabeçalho editável com campos conhecidos validados e campos livres preservados; ausência não impede inferência.
- **Nota interpretada:** visão do Markdown com metadados efetivos, corpo, conteúdo bruto e hash; não é registro persistido nem documento indexado.
- **Resumo de objeto:** chave, caminho relativo, tamanho, ETag e modificação para listagem, sem conteúdo do arquivo.
- **Acesso temporário:** endereço de download de objeto específico, com prazo limitado, derivado do acesso do proprietário.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Com dois proprietários, há zero leituras, gravações, exclusões, listagens ou concessões de acesso temporário fora do espaço autorizado; 100% das tentativas de traversal previstas são rejeitadas.
- **SC-002**: Em 100% dos exemplos de organização e precedência, notas recebem exatamente ambiente, projeto, tipo, data e título esperados, inclusive sem cabeçalho.
- **SC-003**: Em 100% dos ciclos de geração/leitura com entradas válidas pela política JSON, campos conhecidos normalizados, tags e campos livres normalizados são preservados, sem perda de conteúdo além do ajuste explícito das extremidades do corpo na geração; 100% dos exemplos de extras incompatíveis são rejeitados com o caminho do campo.
- **SC-004**: Conteúdos com os mesmos bytes têm identificador de conteúdo idêntico em todas as verificações de gravação/leitura; todos os exemplos de mudança em corpo ou cabeçalho produzem identificador diferente.
- **SC-005**: A listagem recupera 100% dos arquivos elegíveis de conjunto distribuído por mais de uma página e apresenta zero arquivos internos, temporários, conflitos ou marcadores de pasta.
- **SC-006**: Uma execução bem-sucedida do diagnóstico completo comprova escrita, localização, leitura, interpretação, acesso temporário e exclusão, deixando zero objetos de teste e sem alterar arquivos preexistentes.
- **SC-007**: Uma pessoa operadora consegue sincronizar o conjunto de teste de notas, diário e anexo seguindo somente o guia, mantendo 100% dos caminhos relativos locais sob sua única raiz remota e confirmando-os na consulta autenticada.
- **SC-008**: 100% dos casos de entrada inválida ou falha externa previstos produzem diagnóstico identificável sem sucesso aparente nem exposição de credenciais; 100% das tentativas com credencial administrativa recusada deixam os objetos inacessíveis.
- **SC-009**: Armazenamento, interpretação local de notas e diagnóstico podem ser demonstrados separadamente, sem indexar documentos nem executar funcionalidades das próximas entregas.

## Assumptions

- **Base disponível:** Specs 01–02 entregam UUID, configuração compartilhada e autenticação administrativa operacional. Não há catálogo obrigatório de ambientes; inferência produz strings normalizadas e frontmatter aceita strings válidas nos limites definidos.
- **Isolamento:** API opera com caminhos relativos e proprietário explícito; parser de dois argumentos valida estrutura da chave, enquanto o chamador garante correspondência com identidade autorizada. O parser não autoriza autonomamente leitura do R2.
- **Raiz:** notas inferíveis ficam sob um diretório de ambiente; Markdown solto diretamente na raiz do usuário exige ambiente explícito válido no frontmatter ou é recusado por falta de ambiente. A listagem pode mostrá-lo para diagnóstico. `_anexos/` fica reservado à classificação de anexos.
- **Normalização:** aliases `projetos`/`projects` e `diario`/`daily` são comparados após normalizar caixa, acentos e espaços. Valores explícitos do frontmatter recebem trim do contrato, sem normalização adicional ou renomeação física.
- **Validação:** entre warning e erro estruturado permitidos pelo pedido, adota-se erro estruturado para evitar classificação silenciosa incorreta. Campos livres são preservados sem enfraquecer validação dos conhecidos.
- **Representação de extras:** preservação significa equivalência de nomes/estrutura/valores após as normalizações documentadas para JSON; não exige manter objetos Date ou identidade de aliases em memória. A política é compartilhada entre parse e serialize, sem adicionar escrita em JSONB nesta etapa.
- **Datas:** manter aceitação textual solicitada, sem validar calendário ou equivalência entre data do nome e pasta anual. Frontmatter prevalece; nome datado define inferência independentemente do ano da pasta.
- **Determinismo:** mesma entrada validada produz mesma serialização; não se exige YAML idêntico para objetos com ordens de inserção diferentes. Hash identifica bytes reais; reserializar pode mudar hash mesmo preservando metadados.
- **Prefixos:** prefixo de listagem é textual e relativo, como no serviço de objetos, sem pesquisar metadados ou ambiente do frontmatter; primeira página não limita o conjunto retornado.
- **Administração:** diagnóstico usa autenticação do Control Plane sem criar papel global de consulta a arquivos alheios. Acesso permanece restrito ao proprietário.
- **Sync:** operador fornece bucket e credenciais compatíveis. Remote Base Directory organiza o sync, sem substituir isolamento dos métodos da API nem restringir por si só o alcance das credenciais R2.
- **Smoke:** assumir execução exclusiva por usuário de teste para evitar concorrência no caminho reservado. Só remover objeto criado pela execução; saída 0 exige ausência final confirmada.
- **Dependências externas:** smoke e sync reais exigem conta Cloudflare, bucket, credenciais, rede e cofre de teste. Plano deve prever evidências reais separadas dos testes locais; esta spec não afirma que tais verificações já ocorreram.
- **Constituição:** a emenda 1.2.0, aprovada pelo responsável para remediar C1/C2, formaliza o agrupador `projetos/`, pastas sem projeto, anexos e notas na raiz com ambiente explícito. Parser e serializer pertencem formalmente à Spec 03 e serão reutilizados pela Spec 04; chunking, persistência indexada e IA continuam reservados àquela fase.
- **Fronteiras:** não criar migrations nem escrita em `documents`/`document_chunks`; não antecipar Genkit/embeddings, servidor/tools MCP da Spec 05, webhooks/debounce da Spec 06 ou frontend da Spec 07. Edição humana continua no Obsidian.
