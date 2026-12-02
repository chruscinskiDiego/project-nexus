# Data Model — Spec 02: Auth, Usuários & Tokens MCP

**Status**: desenho sobre tabelas da Spec 01; sem alteração de schema físico ou migration nova. Consulte [research.md](research.md) e [contrato HTTP](contracts/auth.openapi.json).

## Usuário — users

| Campo TypeScript / SQL | Regra utilizada nesta spec |
| --- | --- |
| id / id | UUID gerado, chave primária estável; proprietário de tokens e documentos. |
| googleId / google_id | Texto único obrigatório. Antes do login real pode conter exatamente `seed:<email normalizado>`; após vínculo real contém subject Google e não muda. |
| email / email | Texto único obrigatório; trim/minúsculas na entrada de login/seed. Não introduzir alteração de e-mail de conta real nesta etapa. |
| name / name | Texto ou null; atualizado pelo perfil Google, não pelo nome do token do seed. |
| avatarUrl / avatar_url | Texto ou null; atualizado pelo perfil Google. |
| isActive / is_active | Boolean padrão true; false impede login e qualquer autenticação ou emissão nova. |
| lastLoginAt / last_login_at | Instante ou null; seed não simula login Google; login real registra instante atual. |
| createdAt / created_at | Instante de criação preservado em atualizações. |
| updatedAt / updated_at | Instante de criação por padrão; login real atualiza explicitamente. Não presumir trigger. |

### Identificação e transições

1. Perfil verificado e allowlist são validados antes de acesso mutante.
2. Buscar por subject Google OU e-mail normalizado em transação, com lock e ordem de id. Nenhuma correspondência: criar. Uma: verificar atividade e identidade. Duas contas distintas: 409 sem alteração.
3. `seed:<mesmo email>` ativo → subject real comprovado, mesmo UUID e todos os vínculos preservados; atualização condicional protege disputa.
4. Subject real igual → atualizar perfil e horários; subject real diferente encontrado só por e-mail → conflito, sem fusão. Se subject é conhecido e e-mail do provedor mudou, conservar e-mail local; se o novo e-mail pertence a outro usuário, recusar.
5. Usuário inativo → permanece inativo; não existe endpoint de reativação nesta spec. Inativação para testes é fixture controlada, não função administrativa pública.
6. Criação concorrente depende das unicidades e releitura READ COMMITTED conforme R05; nunca resolver colisão de identidade transferindo tokens.

Nenhuma credencial de acesso/refresh do Google é persistida. E-mails antigos fora da forma canônica não são silenciosamente remapeados nesta spec; fixtures e seed novos já são canônicos.

## Token MCP — mcp_tokens

| Campo TypeScript / SQL | Regra utilizada nesta spec |
| --- | --- |
| id / id | UUID gerado; chave primária. |
| userId / user_id | UUID obrigatório; FK users.id, ON DELETE CASCADE existente. Sempre derivado de identidade autenticada ou seed autorizado. |
| name / name | Texto, trim, 2–80 caracteres. |
| tokenPrefix / token_prefix | Primeiros 15 caracteres do segredo completo; informação visual, não credencial. |
| tokenHash / token_hash | SHA-256 hexadecimal, 64 caracteres, único; nunca em resumo ou log. |
| allowedEnvironments / allowed_environments | Array não vazio; itens trim/minúsculas, sem duplicatas, preservando ordem inicial. Sem catálogo, curingas ou hierarquia implícita. |
| permissions / permissions | Array não vazio com somente read e/ou write; ausência na criação aplica ambas. Cada capacidade é independente. |
| isActive / is_active | Boolean padrão true; revogação altera para false sem remoção. |
| expiresAt / expires_at | Instante opcional; entrada UTC datetime ou null. Ausente vira null. Pode ser passado, mas então não autentica. |
| lastUsedAt / last_used_at | Instante opcional, inicialmente null; atualização assíncrona somente após autenticação válida. |
| createdAt / created_at | Instante gerado no banco; ordenação decrescente da listagem. |

### Segredo transitório

`plainTextToken` não é coluna nem propriedade do registro persistido. Contém `nxs_live_` e 64 hex minúsculos de 32 bytes aleatórios; total 73 caracteres. Somente resposta de criação e saída inicial do CLI podem expô-lo. Hash e prefixo derivam do mesmo valor por helper único.

### Estados observáveis

- **Ativo e utilizável**: isActive true, usuário ativo, expiração nula ou futura e escopo válido.
- **Expirado**: prazo igual ou anterior ao instante de autenticação; isActive pode continuar true. Não há job que altere estado por expiração.
- **Revogado**: isActive false; estado terminal nesta spec. Não há reativação/edição de token.
- **Bloqueado por usuário**: token ativo, mas usuário inativo ou removido; não autentica. Remoção física do usuário segue cascatas preexistentes, não é rota nova.
- **Escopo inconsistente**: array vazio, ambiente não canônico ou permissão desconhecida é recusado; não inferir autorização por cast de tipo.

Revogação repetida de token próprio confirma o mesmo estado. Não cria token substituto nem altera último uso. Novas tentativas recusadas não atualizam uso. Não há garantia de cancelamento de requisição já autenticada antes de uma revogação concorrente.

## Sessão administrativa — sem tabela nova

JWT assinado HS256, payload de domínio `sub` e `email`; biblioteca acrescenta iat/exp. Duração vem do parser compacto compartilhado, enviada ao assinador como segundos. Validação exige assinatura/algoritmo/prazo, payload válido e usuário ativo consultado por sub. Perfil retornado sempre usa o usuário atual; não confia no e-mail do payload para conceder propriedade.

Credencial não possui revogação individual ou refresh nesta spec. Inativar/remover usuário bloqueia novas autenticações. Mudança da allowlist só afeta novas admissões por Google/seed; não invalida JWT ou MCP por si só.

## Estado OAuth transitório — sem tabela nova

Cookie assinado de 10 minutos contém nonce aleatório, modo json/web e expiresAt. É HttpOnly, SameSite=Lax, host-only, restrito ao path do callback e Secure em HTTPS. Chave derivada por finalidade separa assinatura do cookie do uso JWT. Não contém credencial de sessão nem token do Google.

No retorno: validar cookie/assinatura/prazo e state correspondente antes da troca do código; invalidar cookie no navegador inclusive em erro. Não prometer nonce global descartável sem estado de servidor. O request recebe modo somente dessa transação validada.

## Contextos e projeções compartilhadas

- **AuthenticatedUser**: id, email, name|null, avatarUrl|null, lastLoginAt ISO|null. Não inclui isActive, googleId ou credenciais.
- **McpTokenSummary**: id, name, tokenPrefix, allowedEnvironments, permissions, isActive, expiresAt ISO|null, lastUsedAt ISO|null, createdAt ISO. Projeção explícita já na consulta.
- **CreateMcpTokenResponse**: resumo + plainTextToken apenas na criação.
- **McpAuthContext**: userId, tokenId, allowedEnvironments, permissions. Construído de token/usuário validados; campos do cliente não participam.
- **CreateMcpTokenInput**: contrato Zod fornecido; defaults são aplicados no parse e ambientes normalizados antes da persistência. Campos desconhecidos são removidos pelo comportamento padrão do objeto.

Guard valida os arrays reais retornados do banco antes de preencher contexto, pois a tipagem TypeScript do ORM não garante os valores em text[]. Datas de saída usam serialização ISO; schema de criação conserva a exigência de entrada UTC.

## Configuração e relacionamento

API valida EnvSchema completo; CLI valida SeedEnvSchema com DATABASE_URL+ALLOWED_EMAILS; ferramentas de migration continuam DatabaseEnvSchema apenas com banco. Nenhum desses perfis altera precedência do loader existente.

Relacionamentos: usuário 1:N tokens; token 1:N referências de auditoria existentes. Índices únicos de google_id, email e token_hash e índice de proprietário já existem. Revogação preserva todos esses registros. A Spec 02 não passa a registrar chamadas de tools; auditorias usadas em testes são fixtures do modelo existente.

## Atomicidade e falhas

- Login valida allowlist antes da transação; conflitos e inatividade não mutam dados. Transação conclui antes da emissão de JWT.
- Seed cria primeiro usuário e token numa única transação; falha de emissão desfaz ambos. Saída do segredo ocorre só após commit.
- Criação administrativa persiste token para user.id validado; não aceita proprietário do body.
- Falha da consulta autenticadora é indisponibilidade, nunca autorização por fallback. Falha somente do último uso é aviso sem bloquear acesso.
- Listagem não seleciona token_hash. Revogação usa um update por id+userId; não depende de leitura sem escopo.
