# Feature Specification: Spec 05 — Servidor MCP & Tools Core

**Feature Branch**: `feat/genkit` (branch existente; nenhum hook de criação configurado).

**Feature Directory**: `specs/005-servidor-mcp-tools`

**Created**: 2026-12-06

**Status**: Concluída — 66/66 tarefas, gates locais e aceites T059/T065/T066 consolidados. Ciclo real executado pelo operador e corroborado por leituras restritas; evidências em [validation.md](validation.md).

**Input**: Descrição do usuário “Spec 05 — Servidor MCP & Tools Core”: conectar assistentes de trabalho à memória pessoal do Nexus, com busca de notas, registro imediato de atividades, descoberta de projetos, permissões por token e auditoria de chamadas. As restrições técnicas explícitas do pedido estão preservadas em [constraints.md](constraints.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar meu assistente à memória autorizada (Priority: P1)

Como pessoa que trabalha com assistentes em diferentes máquinas, quero conectar cada máquina ao Nexus com sua própria credencial e descobrir as ferramentas disponíveis, mantendo o acesso limitado à minha identidade e aos ambientes autorizados.

**Why this priority**: É a porta de entrada do primeiro MVP utilizável; as demais jornadas dependem de uma conexão autenticada e isolada.

**Independent Test**: Configurar um cliente compatível com uma credencial válida, iniciar a conexão e listar ferramentas. Repetir com credenciais inválidas e com dois usuários, sem depender da existência de notas.

**Acceptance Scenarios**:

1. **Given** credencial de máquina ativa, não expirada e pertencente a usuário ativo, **When** um cliente realiza a inicialização e consulta as ferramentas, **Then** recebe exatamente `search_memory`, `log_work` e `list_projects`, com descrições e contratos de entrada e saída verificáveis.
2. **Given** requisição sem credencial, com token revogado, expirado, inválido, de usuário inativo ou com credencial administrativa web, **When** tenta acessar o servidor MCP, **Then** recebe rejeição de autenticação sem executar ferramenta ou retornar dados pessoais.
3. **Given** dois clientes de usuários ou tokens distintos, **When** enviam chamadas intercaladas ou simultâneas, **Then** cada chamada mantém sua própria identidade, permissões e ambientes, sem depender da requisição anterior.
4. **Given** token com permissão somente de leitura, **When** chama `log_work`, **Then** recebe erro de permissão compreensível e nenhum arquivo é lido ou alterado pela ferramenta; descobrir o nome da ferramenta não concede autorização para executá-la.
5. **Given** token com permissão somente de escrita, **When** chama `search_memory` ou `list_projects`, **Then** recebe erro de permissão antes de qualquer busca ou geração de representação da consulta.

---

### User Story 2 - Consultar conhecimento relevante sem expor outros ambientes (Priority: P1)

Como usuário de um assistente, quero recuperar trechos de notas relevantes à minha pergunta, com origem e contexto, limitando a busca aos ambientes e projetos em que posso trabalhar.

**Why this priority**: Transforma as notas já indexadas na Spec 04 em memória utilizável durante o trabalho.

**Independent Test**: Preparar notas de referência em dois usuários e múltiplos ambientes, incluindo documentos indisponíveis para busca; consultar com e sem filtros e comparar resultados, ordem, corte e limite.

**Acceptance Scenarios**:

1. **Given** notas indexadas em ambientes autorizados, **When** envio uma pergunta válida sem filtros opcionais, **Then** recebo até dez trechos por padrão, em relevância decrescente, todos com similaridade de pelo menos 0,65 e dados suficientes para identificar a nota e sua seção.
2. **Given** ambientes autorizados e filtros de ambiente, projeto ou tipo de nota, **When** consulto a memória, **Then** cada resultado atende simultaneamente à identidade, aos ambientes autorizados e a todos os filtros informados.
3. **Given** ambiente explícito fora da autorização do token, **When** solicito a busca, **Then** recebo erro de escopo antes de geração da consulta ou leitura das notas; um filtro não pode ampliar a autorização.
4. **Given** notas de outro usuário, de ambiente não autorizado ou ainda não indexadas com sucesso, **When** busco conteúdo semelhante, **Then** nenhuma delas aparece, mesmo que seja mais relevante que as notas permitidas.
5. **Given** nenhum trecho acima do corte, **When** a busca termina, **Then** recebo `count = 0` e uma lista vazia, sem conteúdo inventado nem redução automática do corte.
6. **Given** limite e corte válidos explícitos, **When** pesquiso, **Then** são respeitados; entradas fora dos limites aceitos são rejeitadas, e a similaridade exibida usa quatro casas decimais sem alterar a decisão de elegibilidade.
7. **Given** indisponibilidade na geração da consulta ou recuperação das notas, **When** pesquiso, **Then** recebo erro identificável, sem uma lista vazia que aparente busca bem-sucedida.

---

### User Story 3 - Registrar uma atividade e encontrá-la imediatamente (Priority: P1)

Como usuário de um assistente, quero registrar trabalho, decisões ou anotações no diário de um ambiente autorizado e consultar esse novo conhecimento assim que a operação for confirmada.

**Why this priority**: Completa o ciclo de escrita e leitura do MVP sem depender da automação futura de sincronização.

**Independent Test**: Registrar uma atividade em data sem diário, adicionar outra na mesma data e consultar o conteúdo recém-registrado; conferir organização, metadados, preservação da nota e casos de falha.

**Acceptance Scenarios**:

1. **Given** token com escrita e ambiente autorizado sem diário na data solicitada, **When** registro uma atividade válida, **Then** é criada uma nota diária com título, ambiente, tipo, data e tags, contendo o registro com horário e projeto quando informado; o resultado informa criação de arquivo e quantidade de trechos indexados.
2. **Given** diário válido existente com frontmatter e registros anteriores, **When** adiciono uma atividade, **Then** preservo seus campos e conteúdo anteriores, acrescento o novo registro e mesclo tags sem duplicação.
3. **Given** atividade sem data explícita perto da mudança de dia, **When** registro o trabalho, **Then** data, pasta anual e horário usam o mesmo instante de referência no fuso configurado, cujo padrão é `America/Sao_Paulo`.
4. **Given** uma data explícita válida, **When** registro a atividade, **Then** o arquivo corresponde àquela data e o horário do registro representa o momento atual no fuso configurado.
5. **Given** gravação e indexação concluídas, **When** consulto imediatamente por uma frase de controle do registro no ambiente correspondente, **Then** o novo conteúdo é recuperável sem aguardar sincronização automática ou editar a nota manualmente.
6. **Given** ambiente não autorizado ou data impossível, **When** solicito registro, **Then** a operação é rejeitada antes de acessar ou modificar o diário.
7. **Given** diário existente inválido ou com ambiente declarado incompatível com o solicitado, **When** tento acrescentar uma atividade, **Then** recebo erro e o arquivo não é sobrescrito para corrigir silenciosamente a incompatibilidade.
8. **Given** diário gravado e falha posterior de indexação, **When** a tentativa termina, **Then** recebo erro que distingue conteúdo salvo de conteúdo ainda não indexado, preservando a nota e o diagnóstico; a ferramenta não anuncia sucesso completo.
9. **Given** duas chamadas concorrentes para o mesmo diário, **When** ambas são confirmadas como bem-sucedidas, **Then** ambos os registros e o conteúdo anterior permanecem presentes; um conflito que impeça essa garantia resulta em erro explícito, nunca em perda silenciosa.

---

### User Story 4 - Descobrir projetos válidos antes de pesquisar (Priority: P2)

Como assistente autorizado pelo usuário, quero conhecer os projetos e ambientes disponíveis para escolher filtros válidos sem adivinhar nomes ou consultar dados de outros escopos.

**Why this priority**: Melhora a qualidade das consultas e torna a memória navegável mesmo sem conhecimento prévio da organização do cofre.

**Independent Test**: Listar projetos de uma coleção conhecida, com mais de um ambiente, documentos sem projeto e documentos não indexados; repetir com tokens de escopo diferente.

**Acceptance Scenarios**:

1. **Given** projetos indexados em ambientes permitidos, **When** chamo `list_projects`, **Then** recebo os ambientes autorizados do token e os pares ambiente/projeto existentes, com contagem de documentos e data da atualização mais recente.
2. **Given** projeto com vários trechos por nota, **When** listo projetos, **Then** a contagem considera documentos, sem multiplicá-los pela quantidade de trechos.
3. **Given** filtro de ambiente autorizado, **When** listo projetos, **Then** a lista de projetos é limitada a esse ambiente e a lista de ambientes autorizados continua representando o escopo do token.
4. **Given** documentos sem projeto, não indexados, de outro usuário ou fora do escopo, **When** listo projetos, **Then** esses documentos não contribuem para os grupos ou contagens.
5. **Given** nenhum projeto indexado no escopo, **When** listo projetos, **Then** recebo uma lista vazia e os ambientes permitidos, sem inventar projetos.

---

### User Story 5 - Acompanhar o uso sem interromper o trabalho (Priority: P2)

Como proprietário do Nexus, quero que as invocações de ferramentas sejam auditadas com identidade e resultado, sem expor credenciais e sem transformar uma falha secundária de auditoria em falha da atividade principal.

**Why this priority**: Oferece rastreabilidade das máquinas conectadas e permite investigar erros e limites de acesso.

**Independent Test**: Executar chamadas bem-sucedidas, sem permissão, fora do escopo, com entrada inválida e com falha de dependência; conferir os registros e simular indisponibilidade apenas da auditoria.

**Acceptance Scenarios**:

1. **Given** invocação autenticada de uma ferramenta core, **When** ela termina com sucesso ou erro, **Then** há uma tentativa única de registrar usuário, token, ferramenta, argumentos sanitizados, indicador de erro, quantidade retornada e duração não negativa.
2. **Given** resumo com mais de dois mil caracteres ou argumentos desconhecidos com conteúdo sensível, **When** a chamada é auditada, **Then** campos textuais longos são limitados e somente argumentos reconhecidos e seguros são registrados, sem credenciais ou conteúdo integral dos resultados.
3. **Given** auditoria indisponível e atividade principal bem-sucedida, **When** a gravação do log falha, **Then** o cliente mantém o resultado da atividade e a falha secundária produz aviso sanitizado.
4. **Given** atividade principal com erro e falha adicional de auditoria, **When** a resposta é entregue, **Then** o erro original permanece identificável e não é substituído pela falha secundária.

### Edge Cases

- Token válido com apenas uma das permissões: leitura e escrita são independentes; escrita não implica leitura nem o inverso.
- Entrada de ambiente com espaços externos ou maiúsculas: normalizar antes da autorização, sem remover a validação de caminho ou converter um escopo negado em outro permitido.
- Parâmetros com identidade, chave física ou ambiente de terceiros: a identidade vem exclusivamente da credencial autenticada, nunca de argumentos da ferramenta.
- Consulta sem correspondências, projeto sem documentos e ambiente autorizado sem projeto: produzir listas vazias bem-sucedidas; falhas de infraestrutura continuam sendo erros.
- Similaridade próxima ao corte: filtrar pelo valor original antes de arredondar a apresentação.
- Vários trechos da mesma nota: cada trecho é uma correspondência; a busca limita trechos, enquanto a lista de projetos conta documentos.
- Limite explícito incompatível com o máximo efetivo ou configuração padrão maior que o máximo: rejeitar entrada ou configuração, respectivamente, sem ampliar silenciosamente o acesso.
- Data como `2026-02-30`, mudança de ano, ano bissexto ou fuso inválido: validar calendário e fuso antes de construir um caminho ou escrever uma nota.
- Arquivo ausente versus acesso negado ou falha de rede: somente ausência confirmada permite criar um novo diário; os demais erros não autorizam sobrescrita.
- Diário contendo campos extras, tags anteriores e registros de vários projetos: preservar frontmatter e registros; projeto do novo registro não reclassifica o diário inteiro.
- Conflito entre gravações do mesmo diário: preservar todas as escritas confirmadas ou informar conflito; repetir uma chamada manualmente pode criar outra entrada, pois deduplicação automática de invocações não faz parte do contrato inicial.
- Cliente desconectado, requisição inválida ou método não suportado: encerrar recursos da chamada e responder conforme o contrato do transporte, sem manter contexto reutilizável entre tokens.
- Revogação entre chamadas: a próxima requisição deixa de ser autorizada; não há cancelamento retroativo prometido para uma chamada já em execução.
- Auditoria de argumentos inválidos: a tentativa autenticada de uma ferramenta conhecida também é contabilizada, mesmo que a validação impeça a execução do seu comportamento.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema DEVE permitir conexão MCP remota compatível com Streamable HTTP, descoberta e execução das três ferramentas core, usando contexto independente em cada requisição e sem exigir sessão persistente entre chamadas.
- **FR-002**: O acesso MCP DEVE aceitar exclusivamente credenciais MCP válidas, ativas e não expiradas, associadas a usuário ativo; credenciais ausentes, revogadas, inválidas ou administrativas web DEVEM ser rejeitadas antes da execução de ferramentas.
- **FR-003**: `search_memory` e `list_projects` DEVEM exigir `read`; `log_work` DEVE exigir `write`. Uma recusa DEVE produzir erro estruturado e compreensível antes de qualquer operação de domínio ou geração externa.
- **FR-004**: Toda leitura e escrita DEVE usar exclusivamente o proprietário autenticado e os ambientes permitidos no token. Ambiente explícito DEVE ser aparado e convertido para minúsculas antes da autorização; ambiente omitido em leitura DEVE limitar os resultados a todos e somente os ambientes autorizados.
- **FR-005**: As três ferramentas DEVEM oferecer entradas e saídas validadas por contratos compartilhados, com nomes de campos, nulabilidade, limites e formatos definidos no pedido. Argumentos desconhecidos NÃO DEVEM determinar identidade, ampliar escopo ou vazar para a auditoria.
- **FR-006**: `search_memory` DEVE aceitar consulta de 2 a 1.000 caracteres após trim, filtros opcionais de ambiente, projeto e tipo de nota, limite inteiro opcional e similaridade mínima opcional entre 0 e 1.
- **FR-007**: A busca DEVE usar relevância semântica exclusivamente, considerar somente documentos indexados com sucesso e aplicar conjuntamente proprietário, ambientes autorizados e todos os filtros explícitos antes de selecionar os resultados retornados.
- **FR-008**: A busca DEVE ordenar trechos por similaridade decrescente, usar corte padrão de 0,65 e limite padrão de dez trechos; parâmetros explícitos válidos DEVEM substituir os padrões dentro dos limites aceitos. Não há expansão automática do escopo ou redução automática do corte.
- **FR-009**: O contrato público DEVE aceitar `limit` entre 1 e 20, respeitando também o máximo operacional configurado. O máximo efetivo é o menor entre 20 e o máximo configurado; valores explícitos acima dele DEVEM ser rejeitados e o padrão configurado NÃO DEVE ultrapassá-lo.
- **FR-010**: Cada correspondência DEVE incluir identificador, título e chave da nota, ambiente, projeto, tipo, data, caminho da seção, conteúdo do trecho e similaridade com quatro casas decimais; campos opcionais ausentes DEVEM manter a nulabilidade definida. O resultado DEVE incluir `count` igual ao tamanho de `matches`.
- **FR-011**: A consulta DEVE usar a mesma representação semântica compatível com o índice existente e sua finalidade de consulta; erro de geração ou recuperação NÃO DEVE ser apresentado como busca vazia bem-sucedida.
- **FR-012**: `log_work` DEVE aceitar resumo de 3 a 8.000 caracteres após trim, ambiente obrigatório, projeto opcional, data opcional válida no calendário e até vinte tags não vazias. Os demais limites dos campos seguem os contratos do pedido.
- **FR-013**: A data omitida e o horário do registro DEVEM ser obtidos de um mesmo instante no fuso configurado, cujo padrão é `America/Sao_Paulo`. A data explícita DEVE definir o dia da nota; o horário continua sendo o da execução.
- **FR-014**: O diário DEVE ser identificado pelo ambiente e pela data, com organização anual, preservando o namespace do proprietário e a pasta organizadora opcional já configurada para o cofre.
- **FR-015**: Na ausência confirmada de diário, `log_work` DEVE criar nota diária válida com título, ambiente, tipo de diário, data e tags, contendo um título principal e uma entrada com horário e projeto, quando fornecido.
- **FR-016**: Em diário existente, `log_work` DEVE preservar os campos válidos do frontmatter e todo o corpo anterior, mesclar tags sem duplicatas e anexar a entrada separada por linha em branco. Não deve alterar o projeto global da nota a cada novo registro.
- **FR-017**: Erros de acesso ou rede, frontmatter inválido, caminhos inválidos e ambiente declarado incompatível com o solicitado DEVEM produzir erro sem substituir o diário; somente ausência confirmada permite criação de arquivo novo.
- **FR-018**: Depois de gravar a nota, a ferramenta DEVE iniciar sua ingestão normal imediatamente, respeitando o reaproveitamento incremental e sem ativar força implicitamente. Sucesso completo exige conteúdo salvo e índice atualizado, com resultado `indexed` ou `skipped` coerente; `failed` ou `ignored` não equivalem a sucesso de registro indexado.
- **FR-019**: O sucesso de `log_work` DEVE retornar chave física, caminho relativo, data, ambiente, projeto do registro ou null, indicação de criação de arquivo e quantidade de trechos realmente publicados. Falha após gravação DEVE identificar que o conteúdo foi salvo e que a indexação não foi confirmada, sem remover o arquivo para simular atomicidade entre armazenamento e índice.
- **FR-020**: Escritas concorrentes confirmadas no mesmo diário DEVEM preservar todas as entradas e o conteúdo anterior; conflitos não resolvidos DEVEM ser reportados explicitamente. Uma leitura seguida de gravação não pode confirmar sucesso se tiver descartado outra escrita conhecida.
- **FR-021**: `list_projects` DEVE aceitar ambiente opcional e retornar os ambientes autorizados do token, além dos pares ambiente/projeto de documentos indexados do proprietário com projeto não nulo, filtrados pelo ambiente quando informado.
- **FR-022**: Cada projeto DEVE informar contagem de documentos e data da atualização mais recente, com ordenação por ambiente crescente e atualização mais recente decrescente dentro do ambiente. Notas sem projeto e sem indexação bem-sucedida NÃO DEVEM contribuir para contagens.
- **FR-023**: Toda invocação autenticada de ferramenta core conhecida DEVE gerar uma tentativa de auditoria, inclusive em rejeições de permissão, escopo, validação e falhas de execução, sem duplicar o registro por envolver mais de uma camada interna.
- **FR-024**: A auditoria DEVE identificar usuário, token, ferramenta, argumentos sanitizados, erro ou sucesso, quantidade retornada e duração inteira não negativa em milissegundos, sem persistir credenciais, argumentos desconhecidos ou o conteúdo dos resultados. Campos textuais de argumentos DEVEM ser limitados a 2.000 caracteres.
- **FR-025**: Falha secundária de auditoria DEVE produzir aviso sanitizado e preservar o resultado ou erro da operação principal; ela NÃO DEVE transformar uma atividade concluída em erro nem expor detalhes internos ao cliente.
- **FR-026**: Resultados bem-sucedidos DEVEM ser entregues em conteúdo textual com objeto estruturado serializado, compatível com o cliente MCP. Erros de negócio DEVEM indicar falha estruturada sem pilha de execução ou segredos; erros de protocolo e autenticação DEVEM respeitar as respectivas camadas.
- **FR-027**: O serviço DEVE liberar os recursos de cada chamada ao concluir, falhar ou encerrar a conexão, sem compartilhar instâncias com credenciais diferentes. Métodos de transporte não suportados DEVEM retornar rejeição explícita e não iniciar operações de domínio.
- **FR-028**: A configuração DEVE expor corte padrão, limite padrão, máximo operacional e fuso, com validação de faixas, consistência entre limites e validade do fuso, documentada junto à configuração existente.
- **FR-029**: A entrega DEVE incluir guia de conexão para ao menos um cliente real, prova de inicialização e descoberta, exemplos das três ferramentas e procedimento de teste isolado, sem incluir credenciais reais nos artefatos.
- **FR-030**: A implementação DEVE ser acompanhada de testes de autorização, busca com filtros e limites, criação e append de diário, preservação de conteúdo, indexação imediata e auditoria resiliente, além das verificações de autenticação e transporte e do ciclo real de escrita e recuperação.
- **FR-031**: A implementação DEVE satisfazer instalação reprodutível, builds sem problemas de tipagem e gates centralizados de estilo sem erros ou warnings; as evidências DEVEM separar testes locais de chamadas reais, sem declarar aceites externos por inferência.
- **FR-032**: A entrega DEVE reutilizar as capacidades das Specs 01–04 e limitar-se ao servidor, auditoria, três ferramentas e guia de conexão; automação por eventos, filas, interface web, grafo, resources e prompts customizados permanecem fora do escopo.

### Key Entities *(include if feature involves data)*

- **Credencial de máquina / contexto MCP**: Identifica proprietário, token, permissões e ambientes autorizados de cada chamada, sem incluir o segredo completo nos registros persistidos.
- **Consulta de memória**: Pergunta e filtros opcionais, com limite e corte de similaridade, sempre subordinados ao contexto autenticado.
- **Correspondência de memória**: Trecho autorizado de nota indexada, com referência à origem, seção, metadados e similaridade; vários trechos podem pertencer à mesma nota.
- **Registro de trabalho**: Resumo, ambiente, projeto opcional, data e tags informados pelo assistente; compõe uma entrada no diário e não cria um projeto global para a nota automaticamente.
- **Nota diária**: Arquivo do proprietário identificado por ambiente e data, com frontmatter preservável, entradas ordenadas por append e reflexo indexado para consulta.
- **Resumo de projeto**: Par ambiente/projeto observado em notas indexadas, acompanhado da quantidade de documentos e da última atualização.
- **Invocação auditada**: Tentativa de ferramenta autenticada, seus argumentos sanitizados, resultado resumido e duração; falhas de auditoria não substituem o resultado da ferramenta.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Um cliente compatível configurado com credencial válida consegue iniciar a conexão e descobrir exatamente as três ferramentas core; uma segunda máquina pode repetir o fluxo sem depender de uma sessão aberta na primeira.
- **SC-002**: Em todos os cenários de credencial inválida, ausência de permissão, ambiente negado e acesso cruzado entre dois usuários, nenhum conteúdo protegido é retornado ou alterado e nenhuma geração externa é iniciada pela ferramenta recusada.
- **SC-003**: Na coleção de teste, toda busca retorna no máximo o limite efetivo solicitado, somente trechos elegíveis, ordenados por relevância, com corte padrão de 0,65 e máximo de dez resultados quando não há configuração ou entrada alternativa.
- **SC-004**: Em um ciclo real de registro e consulta, uma atividade confirmada como salva e indexada pode ser encontrada na chamada seguinte por uma consulta de controle, com similaridade de pelo menos 0,65, sem intervenção manual entre as duas operações.
- **SC-005**: Em criação, append e duas escritas concorrentes confirmadas no diário de teste, 100% das entradas anteriores e novas são preservadas; tags repetidas aparecem uma única vez e datas-limite correspondem ao fuso escolhido.
- **SC-006**: Para uma coleção conhecida com dois usuários, múltiplos ambientes e pelo menos um documento sem projeto, cada lista de projetos coincide com os pares e contagens autorizados esperados, sem contribuição de notas fora do escopo ou não indexadas.
- **SC-007**: Com auditoria disponível, cada invocação autenticada conhecida dos cenários de sucesso e rejeição gera exatamente um registro com identidade correta e duração não negativa; nenhum campo textual auditado excede 2.000 caracteres ou contém credencial inserida em argumento desconhecido.
- **SC-008**: Com falha apenas na auditoria, todas as chamadas de teste mantêm o resultado principal; com gravação concluída e indexação falha, nenhuma resposta anuncia indexação bem-sucedida ou perda do registro salvo.
- **SC-009**: Seguindo o guia, o operador consegue demonstrar descoberta, consulta, registro e listagem em um cliente real e distinguir seus resultados dos testes locais, registrando evidências sem segredos.
- **SC-010**: Todas as verificações obrigatórias de instalação, build, testes e estilo terminam aprovadas, com zero erro ou warning nos gates que os proíbem, antes do aceite da implementação.

## Assumptions

- As Specs 01–04 estão disponíveis e a Spec 04 foi encerrada por aceite do operador. A nova spec depende dos contratos existentes de identidade e tokens, notas, caminhos físicos, ingestão incremental e representação semântica, sem reabrir aceites anteriores.
- O MVP oferece credenciais de máquina previamente emitidas e revogáveis. Cadastro de clientes, emissão de novas modalidades de credencial, interface de gestão e publicação de infraestrutura não fazem parte desta entrega.
- O formato de configuração de conexão depende do cliente escolhido. O guia deve mostrar configuração realmente testada, sem pressupor que um mesmo arquivo de exemplo funciona em todos os harnesses.
- O limite público máximo permanece em vinte resultados, conforme o contrato de entrada solicitado; configurar máximo operacional acima de vinte não amplia esse contrato. A configuração padrão deve ser consistente com o máximo efetivo. Corte 0,65 e Top 10 são os padrões, sujeitos às substituições explicitamente previstas no pedido.
- Nome de projeto é um filtro exato após trim, sem descoberta aproximada de nomes. Normalização de ambiente não substitui as regras de caminho nem autoriza outro escopo. Datas precisam existir no calendário e o fuso precisa ser reconhecido, além de ter formato não vazio.
- O diário é único por ambiente e data e pode conter vários projetos. O projeto passado a `log_work` identifica a entrada e a resposta, mas não substitui o projeto global do frontmatter. Assim, filtro de projeto em busca e listagem usa o metadado da nota inteira; diários novos sem projeto global são encontrados por busca no ambiente e não criam grupos em `list_projects`.
- A prova de recuperação imediata de um registro usa uma consulta de controle do conteúdo no ambiente autorizado, sem depender de filtro por projeto no diário compartilhado. Não se promete que toda paráfrase arbitrária ultrapasse o corte de similaridade.
- Não há transação única entre salvar o arquivo e indexá-lo: o arquivo continua sendo a fonte da verdade. Em falha de indexação após gravação, recuperar o índice deve reutilizar a ingestão da nota salva; repetir `log_work` é uma nova invocação e pode criar outra entrada. Deduplicação automática de chamadas não foi solicitada.
- Uma chamada com escrita é autorizada a indexar a nota que acabou de gravar como parte dessa operação, sem conceder permissão de consulta ao token. A proteção contra perda de escritas concorrentes deve ser definida no planejamento sem introduzir a fila de eventos da Spec 06.
- A auditoria registra quantidade de correspondências para busca, quantidade de projetos para listagem e uma unidade para registro concluído. Retornos de erro usam zero como quantidade retornada. Em indisponibilidade da auditoria, não se promete recuperação automática do log perdido ou uma nova fila de auditoria.
- A compatibilidade entre protocolo, cliente e dependência oficial solicitada deve ser fixada no planejamento. As [restrições fornecidas](constraints.md) preservam os contratos técnicos do pedido e as referências consultadas, sem substituir a investigação de compatibilidade da próxima fase.
- Webhooks, debounce, filas, extração multimodal, interface React, geração de arestas, recursos MCP e prompts customizados permanecem fora de escopo. Suporte ao transporte remoto não inclui, por si só, configurar domínio, proxy ou realizar deploy.
