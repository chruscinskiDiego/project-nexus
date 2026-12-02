# Feature Specification: Spec 02 — Auth, Usuários & Tokens MCP

**Feature Branch**: Não criada; nenhum hook de branch está configurado. Branch atual: `main`.

**Feature Directory**: `specs/002-auth-usuarios-tokens-mcp`

**Created**: 2026-12-01

**Status**: Implemented and validated — aceite manual confirmado pelo usuário em 2026-12-02

**Input**: User description: "Implementar identidade, autenticação e controle de acesso do Nexus: login Google restrito por allowlist, sessões administrativas, gestão de tokens MCP por usuário, autorização MCP com ambientes e permissões, verificação isolada e bootstrap pelo terminal, sobre a fundação da Spec 01."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Entrar com uma identidade autorizada (Priority: P1)

Como pessoa autorizada a usar o Nexus, quero entrar com minha conta Google e consultar meu perfil, para administrar minhas credenciais sem permitir cadastros de terceiros.

**Why this priority**: A identidade autorizada e ativa é a origem de todo acesso administrativo e do vínculo de propriedade dos tokens.

**Independent Test**: Com a fundação disponível e contas controladas autorizadas e não autorizadas, concluir o login e consultar o próprio perfil, sem painel web nem ferramentas MCP.

**Acceptance Scenarios**:

1. **Given** uma pessoa iniciando login, **When** escolhe autenticar com Google, **Then** é direcionada ao consentimento com acesso ao e-mail e perfil.
2. **Given** um e-mail ausente da allowlist, **When** o provedor conclui a autenticação, **Then** o login é recusado com HTTP 403 e `Email not allowed`, sem criar nem alterar qualquer usuário.
3. **Given** um e-mail autorizado sem usuário existente, **When** o login é concluído, **Then** é criado um usuário ativo com identidade Google, e-mail normalizado, nome, avatar quando disponível e horário do login; a pessoa recebe sua credencial administrativa e perfil.
4. **Given** um usuário ativo já conhecido pela identidade Google ou pelo e-mail, **When** volta a entrar, **Then** mantém o mesmo identificador interno, atualiza os metadados e horários de login e atualização e não ganha uma segunda conta.
5. **Given** um usuário criado pelo bootstrap com identidade `seed:<email>`, **When** entra pela primeira vez com a conta Google correspondente, **Then** o vínculo provisório é substituído pela identidade Google, preservando identificador, tokens e demais vínculos existentes.
6. **Given** um usuário inativo, **When** tenta entrar, **Then** recebe HTTP 403 com `User is inactive`, sem reativação nem emissão de credencial.
7. **Given** uma credencial administrativa válida de usuário ativo, **When** consulta o próprio perfil, **Then** recebe HTTP 200 com apenas identificador, e-mail, nome, avatar e último login; credencial ausente, adulterada ou expirada, usuário removido ou inativo resultam em HTTP 401.
8. **Given** um login concluído, **When** não houve pedido explícito de retorno web, **Then** a resposta contém credencial e perfil em JSON; com pedido de retorno web associado ao fluxo iniciado e destino configurado, a pessoa é direcionada exclusivamente ao callback web configurado com a credencial emitida.

---

### User Story 2 - Criar o primeiro acesso pelo terminal (Priority: P1)

Como pessoa operadora do Nexus, quero cadastrar minha identidade e emitir a primeira credencial MCP pelo terminal, para verificar o acesso sem depender do painel ou do login interativo.

**Why this priority**: O bootstrap permite testar esta camada isoladamente e prepara o acesso usado na entrega posterior do servidor MCP.

**Independent Test**: Com o banco migrado e configuração válida, executar o bootstrap para um e-mail autorizado, conferir os metadados emitidos e usar o segredo obtido na verificação isolada de acesso.

**Acceptance Scenarios**:

1. **Given** e-mail autorizado e argumentos obrigatórios válidos, **When** o bootstrap é executado, **Then** cria o usuário ativo caso ausente, com identidade provisória `seed:<email>`, e emite um token vinculado a ele com ambientes normalizados e permissões solicitadas.
2. **Given** um usuário ativo existente com o mesmo e-mail normalizado, **When** o bootstrap é repetido, **Then** reutiliza o usuário sem substituir sua identidade Google nem dados de perfil e cria um novo token, sem invalidar os anteriores.
3. **Given** uma emissão bem-sucedida, **When** o comando termina, **Then** exibe `userId`, `tokenId`, `tokenPrefix`, `allowedEnvironments` e o Bearer Token completo uma única vez, com aviso de que não será exibido novamente; fecha suas conexões e termina com código 0.
4. **Given** e-mail fora da allowlist, usuário inativo, argumento obrigatório ausente ou entrada inválida, **When** o comando é executado, **Then** termina com código diferente de 0 e diagnóstico sem segredos, sem criar usuário ou token.
5. **Given** permissões não informadas, **When** o comando emite o token, **Then** atribui `read` e `write`; se ocorrer falha de conexão ou persistência, não anuncia emissão bem-sucedida e encerra as conexões abertas.

---

### User Story 3 - Administrar as credenciais das minhas máquinas (Priority: P1)

Como pessoa autenticada, quero criar, listar e revogar credenciais de máquinas com ambientes e permissões delimitados, para controlar o acesso de cada integração às minhas memórias.

**Why this priority**: Segredos recuperáveis e operações entre proprietários comprometeriam o isolamento exigido para as camadas seguintes.

**Independent Test**: Usar duas identidades administrativas distintas para criar tokens, listar os próprios e tentar revogar tokens próprios e alheios; verificar as respostas e os dados persistidos.

**Acceptance Scenarios**:

1. **Given** sessão administrativa válida e nome, ambientes e permissões válidos, **When** a pessoa cria um token, **Then** recebe HTTP 201 com resumo e `plainTextToken` no formato contratado; a persistência contém somente hash do segredo, prefixo e metadados.
2. **Given** ambientes com espaços, diferenças de caixa e repetição, **When** o token é criado, **Then** os ambientes ficam sem espaços nas extremidades, em minúsculas e sem duplicatas; omitir permissões produz `read` e `write`.
3. **Given** nome fora do limite, lista de ambientes ou permissões vazia, ambiente vazio após remoção de espaços, permissão desconhecida ou data inválida, **When** a criação é solicitada, **Then** recebe HTTP 400 e nenhum token é persistido.
4. **Given** tokens de duas pessoas, **When** uma delas lista suas credenciais, **Then** recebe somente seus tokens, incluindo revogados e expirados, do mais recente para o mais antigo, sem segredo completo nem hash em qualquer item.
5. **Given** um token próprio, **When** a pessoa o revoga, **Then** recebe HTTP 200 com seu identificador e confirmação, o token fica inativo e seus registros e referências de auditoria são preservados; repetir a revogação retorna a mesma confirmação.
6. **Given** identificador inexistente ou pertencente a outra pessoa, **When** a revogação é solicitada, **Then** recebe HTTP 404 com comportamento indistinguível, sem alterar token alheio.
7. **Given** ausência de sessão administrativa válida ou uso de token MCP, **When** qualquer operação administrativa de tokens é solicitada, **Then** recebe HTTP 401 e nenhuma operação é efetuada.

---

### User Story 4 - Verificar a identidade e o escopo de uma máquina (Priority: P1)

Como pessoa configurando uma integração MCP, quero verificar a identidade e os limites do token emitido, para confirmar que a máquina acessará somente meus ambientes e permissões autorizados.

**Why this priority**: Essa verificação demonstra a separação entre os dois tipos de credencial antes de expor transporte e ferramentas MCP.

**Independent Test**: Consultar a verificação isolada com tokens ativos, revogados, expirados e malformados, credenciais administrativas e usuário inativo; inspecionar contexto e atualização do último uso.

**Acceptance Scenarios**:

1. **Given** um token ativo, não expirado, de usuário ativo, **When** a máquina consulta sua identidade, **Then** recebe HTTP 200 com exatamente `userId`, `tokenId`, `allowedEnvironments` e `permissions` do token autenticado, sem dados de outra pessoa nem segredos.
2. **Given** credencial ausente, header inválido, segredo fora do formato, token desconhecido ou revogado, usuário inexistente ou inativo, **When** a verificação é solicitada, **Then** recebe HTTP 401 e nenhum contexto autenticado é disponibilizado.
3. **Given** token com expiração igual ou anterior ao instante de verificação, **When** é apresentado, **Then** recebe HTTP 401 com `MCP token expired`; sem expiração configurada, não há recusa por prazo.
4. **Given** uma credencial administrativa válida, **When** é apresentada à verificação MCP, **Then** recebe HTTP 401.
5. **Given** autenticação MCP bem-sucedida, **When** o registro de uso pode ser atualizado, **Then** o horário do último uso passa a refletir a chamada; falha nesse registro não impede a resposta e gera somente aviso sem credenciais.
6. **Given** token restrito a um ambiente e à leitura, **When** a chamada inclui identificador de usuário, ambientes ou permissões adicionais fornecidos pelo cliente, **Then** o contexto continua restrito aos valores autenticados, sem ampliação de escopo.
7. **Given** um token recém-revogado ou usuário recém-inativado, **When** ocorre nova tentativa de autenticação, **Then** recebe HTTP 401, mesmo que uma chamada anterior tenha sido aceita.

### Edge Cases

- **Allowlist inválida:** valor ausente, sem itens ou contendo qualquer item inválido impede a inicialização; espaços e caixa são normalizados antes da comparação. A lista não ignora silenciosamente entradas inválidas.
- **Perfil Google incompleto:** ausência de identidade ou e-mail utilizável impede login sem criar usuário; avatar ausente resulta em valor nulo.
- **Identidades conflitantes:** identidade Google e e-mail que resolvam para usuários diferentes não autorizam fusão ou transferência de tokens; o login falha sem alterações. A associação provisória de seed não autoriza substituir uma identidade Google real diferente.
- **Callback recusado ou inválido:** cancelamento no provedor ou retorno que não corresponda ao login iniciado não gera sessão, usuário nem redirecionamento com credencial.
- **Concorrência de primeiro acesso:** tentativas simultâneas para a mesma identidade não criam contas duplicadas nem transferem vínculos entre usuários.
- **Retorno web:** destino ausente implica resposta JSON; nenhum endereço arbitrário fornecido pelo cliente é aceito como destino. A forma de preservar a escolha durante o fluxo será definida no plano.
- **Limites de entrada:** nomes com 2 ou 80 caracteres após trim são aceitos; 1 ou 81 são rejeitados. Ausência de expiração ou valor nulo significa ausência de prazo; data passada válida pode ser cadastrada, mas o token já nasce inutilizável para autenticação.
- **Cabeçalho Bearer:** segredo vazio, segmentos adicionais, prefixo incorreto, tamanho incorreto ou caracteres fora do formato são rejeitados antes da busca. O formato completo é verificado, não apenas seu prefixo.
- **Identificador de revogação inválido:** é rejeitado como entrada inválida, sem erro interno nem alteração de dados.
- **Token inativo ou usuário inativo:** as duas condições impedem acesso independentemente de assinatura, hash, prazo ou sessão anterior válidos.
- **Último uso indisponível:** falha de atualização não deve produzir rejeição de autenticação, rejeição assíncrona sem tratamento nem log do segredo; acessos recusados não atualizam último uso.
- **Indisponibilidade de persistência:** não permite autenticação por contingência, não concede escopo e não é apresentada como login ou emissão concluídos.
- **Credenciais em observabilidade:** respostas de listagem, mensagens de erro e logs não contêm token completo nem hash; a saída intencional de criação e do bootstrap é a única apresentação do segredo ao emissor.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema DEVE permitir login por Google solicitando e-mail e perfil e verificar a allowlist normalizada antes de qualquer criação ou atualização de usuário.
- **FR-002**: Login de e-mail não autorizado DEVE retornar HTTP 403 com `Email not allowed`; usuário existente inativo DEVE receber HTTP 403 com `User is inactive`, sem emissão de sessão nem reativação.
- **FR-003**: Login autorizado DEVE identificar o usuário por identidade Google ou e-mail, criar conta ativa se ausente e atualizar identidade permitida, nome, avatar, último login e última atualização se existente, preservando o identificador interno e seus vínculos. O vínculo provisório do seed DEVE ser substituído no primeiro login real correspondente; conflitos de identidades DEVEM falhar sem mutação.
- **FR-004**: Login concluído DEVE emitir credencial administrativa com identificador interno e e-mail, assinatura e prazo configurados, e retornar a credencial e perfil; pedido explícito de retorno web DEVE respeitar exclusivamente o destino configurado e o fluxo de login iniciado.
- **FR-005**: Toda autenticação administrativa DEVE verificar integridade e expiração da credencial e a existência e atividade atuais do usuário; falhas DEVEM resultar em HTTP 401. A consulta ao próprio perfil DEVE expor somente os campos de `AuthenticatedUser`.
- **FR-006**: O sistema DEVE separar autenticação administrativa e MCP: tokens MCP não autenticam operações administrativas e sessões web não autenticam verificações ou futuras operações MCP.
- **FR-007**: Pessoa autenticada DEVE poder criar token exclusivamente para si, com nome de 2–80 caracteres após trim, ao menos um ambiente não vazio após trim, ao menos uma permissão válida e expiração opcional. Ausência de permissões DEVE significar `read` e `write`; lista vazia ou valores fora do contrato DEVEM ser rejeitados com HTTP 400.
- **FR-008**: Criação administrativa e bootstrap DEVEM normalizar ambientes com trim, minúsculas e remoção de duplicatas; nenhum identificador de proprietário recebido do cliente DEVE determinar o vínculo do token.
- **FR-009**: Cada emissão DEVE gerar segredo imprevisível no formato contratado, persistir exclusivamente seu hash SHA-256 e prefixo com os metadados e devolver o segredo completo uma única vez. Token completo NUNCA DEVE ser persistido nem registrado em logs.
- **FR-010**: A listagem DEVE selecionar e retornar somente os campos do resumo dos tokens do usuário autenticado, em ordem decrescente de criação, sem selecionar nem retornar o hash ou reapresentar o segredo; tokens inativos e expirados permanecem visíveis ao proprietário.
- **FR-011**: A revogação DEVE filtrar simultaneamente identificador do token e proprietário autenticado, marcar o token inativo sem excluir registros ou auditorias e responder com confirmação; token inexistente e token alheio DEVEM produzir o mesmo HTTP 404. Repetição sobre token próprio já revogado DEVE confirmar a revogação.
- **FR-012**: A autenticação MCP DEVE exigir um único segredo Bearer no formato completo contratado; ausência ou formato incorreto DEVE gerar HTTP 401 com `Invalid MCP token`.
- **FR-013**: Token MCP DEVE ser autenticado pelo hash SHA-256, exigindo simultaneamente token ativo e usuário vinculado existente e ativo; ausência de correspondência DEVE gerar HTTP 401 com `Invalid or revoked MCP token`.
- **FR-014**: A autenticação MCP DEVE recusar expiração igual ou anterior ao instante atual com HTTP 401 e `MCP token expired`, após validar correspondência e atividade; expiração nula não limita o prazo.
- **FR-015**: Autenticação MCP bem-sucedida DEVE anexar contexto com somente usuário, token, ambientes e permissões autenticados. Dados enviados pelo cliente não DEVEM modificar esse contexto, e escopos concedidos não DEVEM ser ampliados implicitamente.
- **FR-016**: Após autenticação MCP bem-sucedida, o sistema DEVE iniciar atualização não bloqueante do último uso; falha DEVE ser tratada com aviso sem segredos e sem impedir a chamada. Falha na própria autenticação não DEVE registrar uso bem-sucedido.
- **FR-017**: A verificação isolada MCP DEVE retornar HTTP 200 com o contexto autenticado, sem exigir transporte MCP, ferramentas de memória ou frontend, e utilizar exclusivamente a autenticação MCP.
- **FR-018**: O bootstrap DEVE carregar a configuração do projeto, validar e-mail autorizado e argumentos antes de emitir token, reutilizar usuário ativo por e-mail ou criar conta provisória ativa se ausente e empregar exatamente as mesmas regras de validação, normalização e geração de token da emissão administrativa.
- **FR-019**: O bootstrap DEVE apresentar identificadores, prefixo, ambientes e segredo apenas após persistência bem-sucedida, com aviso explícito de apresentação única; DEVE fechar suas conexões tanto em sucesso quanto em falha e retornar código 0 somente no sucesso. Usuário inativo não DEVE receber token.
- **FR-020**: As configurações de autenticação DEVEM ser documentadas no exemplo de ambiente e validadas antes do uso, incluindo allowlist não vazia composta somente de e-mails válidos e segredo administrativo com tamanho mínimo; diagnósticos não DEVEM revelar credenciais.
- **FR-021**: Contratos de criação, resumo, autenticação e ambiente DEVEM ter fonte única compartilhada e ser consumidos pelo backend, preservando a centralização e a tipagem estrita da Spec 01; não DEVE haver validações divergentes entre CLI e operações administrativas.
- **FR-022**: A entrega DEVE permitir instalação na raiz e compilação dos contratos compartilhados e backend sem erros ou warnings de tipagem; verificação de bootstrap e acesso MCP DEVE ser possível sem painel web.
- **FR-023**: A implementação DEVE se limitar a identidade, sessões administrativas, tokens e verificação MCP, reutilizando as tabelas da fundação. Storage, contrato de notas, ingestão, transporte e tools MCP, auditoria de tools e interface web permanecem nas specs posteriores.

### Restrições fornecidas pelo usuário e pela constituição

Esta seção preserva contratos técnicos solicitados. Organização interna detalhada, estratégia de execução e desenho dos testes pertencem ao planejamento.

#### Superfície de acesso

| Operação | Autenticação | Contrato observável |
| --- | --- | --- |
| `GET /auth/google` | `GoogleOAuthGuard` | Inicia Google OAuth 2.0 com escopos `email` e `profile`. |
| `GET /auth/google/callback` | `GoogleOAuthGuard` | Valida login e allowlist, vincula usuário e emite JWT. Padrão: HTTP 200 com `{ accessToken, user }`. Retorno web solicitado: redireciona para `${WEB_APP_URL}/auth/callback?token=${accessToken}`. |
| `GET /auth/me` | `JwtAuthGuard` | HTTP 200 com `AuthenticatedUser`; HTTP 401 se sessão ou usuário inválidos. |
| `POST /mcp-tokens` | Somente `JwtAuthGuard` | HTTP 201 com `CreateMcpTokenResponse`; entrada inválida: HTTP 400. |
| `GET /mcp-tokens` | Somente `JwtAuthGuard` | HTTP 200 com `McpTokenSummary[]` do próprio usuário. |
| `DELETE /mcp-tokens/:id` | Somente `JwtAuthGuard` | HTTP 200 com `{ id, revoked: true }`; HTTP 404 se inexistente ou alheio. |
| `GET /mcp/whoami` | Somente `McpTokenGuard` | HTTP 200 com `McpAuthContext`; credencial rejeitada: HTTP 401. |

#### Contratos compartilhados

Os contratos solicitados ficam em `packages/shared/src/schemas/mcp-token.schema.ts`, reexportados por `packages/shared/src/index.ts`.

| Contrato | Campos e regras |
| --- | --- |
| `mcpPermissionSchema` / `McpPermission` | Enumeração exclusivamente `read` e `write`. |
| `createMcpTokenSchema` / `CreateMcpTokenInput` | `name`: string com trim, mínimo 2 e máximo 80; `allowedEnvironments`: array não vazio de strings com trim e mínimo 1; `permissions`: array não vazio da enumeração, padrão `['read', 'write']`; `expiresAt`: string datetime em UTC, opcional ou nula. Tipo inferido do schema. |
| `McpTokenSummary` | `id`, `name`, `tokenPrefix`: strings; `allowedEnvironments`: string[]; `permissions`: McpPermission[]; `isActive`: boolean; `expiresAt`, `lastUsedAt`: string ou null; `createdAt`: string. Datas são serializadas, sem objetos de persistência. |
| `CreateMcpTokenResponse` | Todos os campos do resumo acrescidos de `plainTextToken`: string, exclusivo da resposta de criação. |
| `McpAuthContext` | `userId`, `tokenId`: strings; `allowedEnvironments`: string[]; `permissions`: McpPermission[]. |
| `JwtUserPayload` | `sub`: identificador interno do usuário; `email`: e-mail do usuário. |
| `AuthenticatedUser` | `id`, `email`: strings; `name`, `avatarUrl`, `lastLoginAt`: string ou null. |

#### Configuração e dependências

| Variável | Validação e referência de desenvolvimento |
| --- | --- |
| `GOOGLE_CLIENT_ID` | String não vazia; exemplo `your-google-client-id.apps.googleusercontent.com`. |
| `GOOGLE_CLIENT_SECRET` | String não vazia; exemplo `your-google-client-secret`. |
| `GOOGLE_CALLBACK_URL` | URL válida; exemplo `http://localhost:3000/auth/google/callback`. |
| `ALLOWED_EMAILS` | String separada por vírgulas, transformada em string[] com trim e minúsculas; cada item deve ser e-mail válido e deve haver ao menos um item. Exemplo `seu.email@gmail.com`. |
| `JWT_SECRET` | String com no mínimo 32 caracteres; exemplo `troque-por-uma-chave-aleatoria-com-minimo-32-caracteres`. |
| `JWT_EXPIRES_IN` | String, padrão `7d`. Valor deve permitir emissão com prazo verificável; configuração de duração inutilizável não pode gerar sucesso aparente. |
| `WEB_APP_URL` | URL válida opcional; exemplo `http://localhost:5173`. |

- Atualizar `.env.example` e a validação exposta por `apps/api/src/config/env.schema.ts`. Na fundação existente esse arquivo reexporta `@nexus/shared`; a fonte normativa do schema de ambiente continua em `packages/shared/src/env.schema.ts`, sem duplicação local.
- Dependências solicitadas para `apps/api`: `@nestjs/passport`, `passport`, `passport-google-oauth20`, `@nestjs/jwt`, `passport-jwt`; tipos de desenvolvimento: `@types/passport-google-oauth20` e `@types/passport-jwt`. A instalação será feita na raiz com npm Workspaces durante a implementação.
- Preservar TypeScript estrito, NestJS/Express e acesso PostgreSQL por Drizzle, usando o schema de `apps/api/src/database/schema.ts` e a infraestrutura de conexão da Spec 01.
- Organização solicitada em `apps/api/src/auth`: `auth.controller.ts`, `auth.module.ts`, `auth.service.ts`; decorators `current-user.decorator.ts`, `mcp-context.decorator.ts`; guards `google-oauth.guard.ts`, `jwt-auth.guard.ts`, `mcp-token.guard.ts`; strategies `google.strategy.ts`, `jwt.strategy.ts`.
- Organização solicitada em `apps/api/src/mcp-tokens`: `mcp-tokens.controller.ts`, `mcp-tokens.module.ts`, `mcp-tokens.service.ts`, `mcp-whoami.controller.ts`; bootstrap em `apps/api/src/scripts/seed-token.ts`.

#### Identidades, credenciais e persistência

- `GoogleStrategy` obtém `googleId` de `profile.id`, e-mail de `profile.emails[0].value` normalizado, nome de `profile.displayName` e avatar de `profile.photos?.[0]?.value`, ou null. `AuthService.validateGoogleLogin()` aplica a allowlist antes de mutações.
- O upsert de `users` procura identidade Google ou e-mail. Atualização permitida mantém o identificador interno e registra `lastLoginAt` e `updatedAt` no instante do login; criação define `isActive = true` e `lastLoginAt` atual. A exceção de vínculo do seed está delimitada em Assumptions.
- JWT assina `{ sub: user.id, email: user.email }` com `JWT_SECRET` e `JWT_EXPIRES_IN`. `JwtStrategy` usa Bearer do header, valida assinatura e expiração e consulta o usuário ativo. `@CurrentUser()` expõe `request.user`.
- Token MCP completo: `nxs_live_` seguido de 64 caracteres hexadecimais minúsculos obtidos de 32 bytes aleatórios criptograficamente seguros, totalizando 73 caracteres. `tokenPrefix` são os primeiros 15 caracteres do token completo; `tokenHash` é o SHA-256 hexadecimal desse token. A emissão administrativa e o seed compartilham a mesma lógica criptográfica.
- Listagem seleciona explicitamente somente os campos do resumo, nunca `token_hash`; criação e revogação vinculam e filtram `user_id` autenticado. A revogação é lógica por `is_active = false`, preservando vínculos em `mcp_audit_logs`.
- `McpTokenGuard` procura o hash com `INNER JOIN users`, exigindo `mcp_tokens.is_active = true` e `users.is_active = true`. Depois compara `expires_at` ao instante atual; só então disponibiliza contexto e inicia atualização de `last_used_at`.
- A atualização de último uso é não bloqueante e sua falha produz apenas `logger.warn` sem segredos. O contexto fica em `request.mcpAuth`, exposto por `@McpContext()`.

#### Bootstrap e verificabilidade

- Script do workspace `apps/api`: `seed:token` executa `tsx src/scripts/seed-token.ts`.
- Uso contratado: `npm run seed:token -w apps/api -- --email seu.email@gmail.com --name "Notebook Principal" --envs profissional,pessoal --permissions read,write`.
- Argumentos `--email`, `--name` e `--envs` são obrigatórios; `--permissions` tem padrão `read,write`. `--name` identifica o token, não altera o nome do usuário. E-mail é normalizado como na allowlist; ambientes e permissões separados por vírgulas seguem as regras de criação.
- Carregar `.env` da raiz com o mecanismo existente, usar o mesmo schema Drizzle e encerrar o pool com `pool.end()`. Nenhuma credencial do Google precisa ser usada interativamente para emitir ou verificar o primeiro token.
- Instalação na raiz com `npm install`; builds verificáveis por `npm run build -w packages/shared` e `npm run build -w apps/api`. Não são operações executadas pela criação desta especificação.
- A verificação de `last_used_at` deve admitir a conclusão da atualização assíncrona, sem exigir que já esteja visível no instante em que a resposta chega. O plano deve definir espera limitada para tornar esse aceite determinístico.

### Key Entities *(include if feature involves data)*

- **Usuário:** proprietário estável das credenciais. Possui identificador interno, identidade Google única ou vínculo provisório do seed, e-mail único normalizado, nome e avatar opcionais, indicador de atividade, último login e datas de criação e atualização. Inativação impede novos logins, sessões administrativas e autenticação MCP.
- **Sessão administrativa:** credencial assinada e com prazo, associada ao identificador e e-mail do usuário, usada apenas para perfil e administração de tokens. A atividade atual do usuário é conferida em cada autenticação; não exige nova tabela de sessões nesta spec.
- **Token MCP:** credencial por máquina pertencente a um único usuário, identificada por nome e prefixo. Mantém hash único do segredo, ambientes permitidos, permissões de leitura e/ou escrita, atividade, expiração opcional, último uso e criação. Segredo completo existe apenas para a entrega inicial ao emissor.
- **Contexto de autenticação MCP:** identidade e escopo derivados do token e de seu usuário ativo, contendo os quatro campos do contrato compartilhado. Não é editável pelo cliente nem permite escopo além do token.
- **Allowlist:** conjunto configurado de e-mails autorizados, normalizados antes da validação. Governa admissão por login e bootstrap; não constitui um cadastro administrativo editável nesta etapa.
- **Referências de auditoria existentes:** vínculos de chamadas aos usuários e tokens já previstos na fundação; devem sobreviver à revogação. Registrar chamadas de ferramentas pertence à Spec 05.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em todos os cenários de login de e-mail não autorizado, 100% das tentativas são recusadas e nenhum cadastro é criado ou alterado.
- **SC-002**: Nos cenários de primeiro login, retorno e vínculo de cadastro provisório de uma pessoa autorizada, há exatamente uma identidade interna por pessoa; 100% dos vínculos e credenciais anteriores são preservados.
- **SC-003**: Uma pessoa autorizada consegue obter o primeiro acesso de máquina com uma única execução do bootstrap, sem painel nem login interativo, e confirmar sua identidade e escopo usando a credencial emitida.
- **SC-004**: Em verificações com dois proprietários e credenciais distintas, há zero listagens de dados alheios, zero revogações de credenciais alheias e zero ampliações do contexto de ambientes ou permissões.
- **SC-005**: 100% dos cenários de credencial ausente, malformada, expirada, revogada, do tipo incorreto ou vinculada a usuário inativo são recusados; credenciais válidas de usuário ativo apresentam exatamente a identidade e o escopo concedidos.
- **SC-006**: Em 100% das emissões verificadas, o segredo completo é apresentado somente na criação; há zero segredos completos nos dados persistidos, listagens ou logs, e zero hashes nas respostas de listagem.
- **SC-007**: Após revogação ou inativação concluída, 100% das novas tentativas de acesso com a credencial afetada são recusadas, preservando o histórico associado à credencial revogada.
- **SC-008**: Uma chamada autenticada bem-sucedida atualiza o último uso quando a persistência está disponível; falha simulada exclusivamente nesse registro mantém 100% das verificações válidas bem-sucedidas e sem vazamento de credenciais.
- **SC-009**: Os quatro fluxos principais — login autorizado, bootstrap, gestão de credenciais e verificação de identidade da máquina — podem ser demonstrados separadamente, com resultados observáveis, sem depender das entregas posteriores.

## Assumptions

- **Dependências:** a Spec 01 está disponível, com `users`, `mcp_tokens`, `mcp_audit_logs`, unicidades e conexão operacional. Login real depende de aplicativo Google configurado com callback correspondente e contas de teste controladas. Bootstrap exige configuração válida e banco, mas não troca interativa com Google.
- **Centralização de schemas:** o caminho local de configuração da API continua sendo uma fachada do pacote compartilhado, conforme a constituição e a implementação da fundação. O pedido de atualizar a validação não autoriza duplicar o schema.
- **Identidade provisória e imutabilidade:** o usuário solicitou explicitamente substituir `seed:<email>` pela identidade Google. Esta spec registra essa exceção limitada à passagem de identidade provisória para real; após vínculo real, outra identidade Google não substitui a anterior por coincidência de e-mail. A redação de imutabilidade da constituição e da Spec 01 deve ser conciliada com essa exceção no gate de conformidade do plano; esta especificação não altera a constituição.
- **Admissão e atividade:** a allowlist é verificada no login e no bootstrap. Remover e-mail da allowlist não revoga automaticamente credenciais existentes; inativar o usuário bloqueia tanto sessões administrativas quanto tokens MCP na próxima autenticação.
- **Retorno web:** JSON é o comportamento padrão. A escolha explícita de retorno web deve acompanhar com integridade o fluxo de login; o destino é exclusivamente `WEB_APP_URL`. A interface web de callback não é criada nesta spec.
- **Escopo por ambiente:** não existe catálogo de ambientes nesta etapa. Qualquer string não vazia após trim é aceita e normalizada; não há curingas implícitos nem hierarquia de ambientes. A verificação retorna o escopo autenticado; aplicação de permissões e filtros sobre documentos e ferramentas será responsabilidade das specs que introduzirem essas operações.
- **Permissões:** `read` e `write` são capacidades independentes; não se presume que `write` conceda `read`. Esta etapa valida e propaga ambas, sem implementar ferramentas de leitura ou escrita de memória.
- **Datas e entradas:** ausência ou null em expiração significa sem prazo. Uma data passada sintaticamente válida não é recusada na criação, pois o contrato fornecido não exige futuro; o token será recusado no uso. Body inválido recebe HTTP 400. Repetir revogação de token próprio é idempotente; identificador inválido recebe HTTP 400.
- **Conflitos e concorrência:** duas contas diferentes não são mescladas automaticamente; a criação concorrente deve respeitar as unicidades existentes sem atribuir tokens a outro proprietário. Nenhuma funcionalidade de fusão de contas é incluída.
- **Credenciais e observabilidade:** saída intencional do token no bootstrap é a entrega inicial ao operador, não log da aplicação. Cabeçalhos, URLs de retorno e mensagens de diagnóstico não devem ser registrados com credenciais completas.
- **Limites de escopo:** esta spec afeta backend e contratos compartilhados. Não inclui R2, Frontmatter YAML, ingestão, embeddings, transporte Streamable HTTP, `search_memory`, `log_work`, `list_projects`, auditoria dessas tools, frontend React, refresh tokens ou gestão geral de usuários por interface administrativa.
