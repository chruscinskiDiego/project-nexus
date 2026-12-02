# Research — Spec 02: Auth, Usuários & Tokens MCP

**Data**: 2026-12-01. Pesquisa da base local e de fontes primárias; nenhuma dependência instalada ou funcionalidade executada nesta fase.

## R01 — Base existente e limites da entrega

**Decision**: Reutilizar Node 24 da `.nvmrc`, npm 11, TypeScript estrito, NestJS 11/Express, Zod 4, Drizzle 0.45.4 e PostgreSQL 17. Manter `DRIZZLE_DB`, `DrizzleDb`, `createDatabasePool`, `loadRootEnv` e os testes `node:test`. Não mudar o schema físico.

**Rationale**: `users`, `mcp_tokens` e auditorias já contêm os campos necessários. Shared exporta arquivos compilados em `dist`; a API já reexporta o schema de ambiente compartilhado. Os testes oferecem banco temporário e HTTP real com `fetch`.

**Alternatives considered**: Novo ORM, nova tabela de sessão, framework de testes adicional e schema de ambiente local duplicado acrescentariam infraestrutura sem atender requisito novo.

**Evidência local**: `package.json`, `.nvmrc`, `apps/api/src/database/database.provider.ts`, `apps/api/src/database/schema.ts`, `packages/shared/src/node.ts`, `apps/api/test/support/test-database.ts`.

## R02 — Conciliação de identidade provisória com imutabilidade

**Decision**: Interpretar `seed:<email>` como placeholder anterior ao vínculo Google. A única substituição admitida é desse placeholder exato para a primeira identidade real comprovada. Depois disso, `google_id` real é imutável. Não alterar a constituição nem a Spec 01 histórica.

**Rationale**: O pedido explícito do usuário exige esse vínculo inicial e preservação do UUID. Não há troca de uma identidade Google existente: o seed ainda não possui uma. A identidade estável do provedor é o subject, não o e-mail. Esta é a interpretação registrada para o gate constitucional; não é autorização geral para mudar identidades reais. [Identidade Google e e-mail](https://developers.google.com/identity/openid-connect/openid-connect).

**Alternatives considered**: Criar segunda conta perderia vínculos; substituir identidade real por e-mail permitiria tomada de conta; emendar a constituição para permitir trocas gerais ampliaria o pedido. Se um requisito futuro exigir troca de identidade real, será necessária decisão de governança separada.

## R03 — Passport sem sessão persistente

**Decision**: `PassportModule.register({ session: false })`, strategies `google` e `jwt`, guards separados. OAuth usa cookie temporário de estado descrito em R04. Não usar `express-session`, serializer ou refresh token.

**Rationale**: `session:false` controla sessão de login, mas `state:true` sozinho seleciona store OAuth dependente de `req.session`. Não habilitar essa combinação sem store própria. [Defaults Nest Passport](https://github.com/nestjs/passport/blob/master/lib/options.ts), [store OAuth de sessão](https://github.com/jaredhanson/passport-oauth2/blob/master/lib/state/session.js).

**Alternatives considered**: Sessão persistente completa apenas para OAuth é desnecessária; omitir a proteção de estado não atende o callback vinculado ao login iniciado.

## R04 — Estado OAuth ligado ao navegador e escolha de retorno

**Decision**: `GET /auth/google?redirect=web` seleciona retorno web; sem query seleciona JSON, valor diferente gera 400. Guard gera nonce aleatório de 32 bytes e cookie assinado com `{ nonce, mode, expiresAt }`, válido por 10 minutos. Cookie `nexus_oauth`, HttpOnly, SameSite=Lax, sem Domain, Path `/auth/google/callback`; Secure se callback HTTPS, obrigatório em produção. Derivar chave HMAC-SHA256 de `JWT_SECRET` com domínio `nexus:oauth-state:v1`. Usar `cookie-parser` e apenas `signedCookies`.

**Rationale**: O Google recomenda `state` comparado ao valor ligado ao navegador. O nonce vai como `state` string nas opções da autenticação. No callback, antes de Passport, validar cookie, prazo, nonce e campos únicos `code`/`state`; comparar nonces de tamanho fixo em tempo constante. Limpar cookie antes da troca do código, inclusive em erro. Não usar `state:true` com store de sessão. [Fluxo Google](https://developers.google.com/identity/protocols/oauth2/web-server), [semântica do Passport](https://github.com/jaredhanson/passport-oauth2/blob/master/lib/strategy.js), [cookies assinados](https://expressjs.com/en/resources/middleware/cookie-parser/).

**Alternatives considered**: Estado só na URL não vincula navegador; modo recebido no callback pode ser adulterado; sessão persistente acrescenta infraestrutura. Cookie apagado impede reutilização normal, mas não é consumo global de nonce: quem conservar cookie e estado pode reapresentá-los dentro do prazo; o código OAuth é consumido pelo provedor.

**Detalhes decididos**: Callback sem código/estado ou com `error` não inicia novo login e retorna 401 sem mutações. Modo validado fica em request tipado. Se `WEB_APP_URL` não existir, retornar JSON. Ignorar `redirect`/destino na query do callback. Com destino configurado, construir `/auth/callback` acrescentado ao caminho da URL base configurada, normalizando a barra final e usando URL/searchParams; preservar eventual prefixo de caminho, descartar query/hash prévios e nunca aceitar URL livre. `Cache-Control: no-store` em respostas autenticadas e de emissão; `Referrer-Policy: no-referrer` no fluxo OAuth. Não registrar URLs com código, estado ou token, headers Authorization, cookies ou Location sensível.

## R05 — Perfil verificado e vínculo concorrente

**Decision**: Exigir perfil com identidade, primeiro e-mail válido e `verified === true`; normalizar e aplicar allowlist antes de abrir transação. Ler usuários por subject OU e-mail, ordenados por id e com lock de linha. Dois usuários distintos ou e-mail de conta com outra identidade real causam 409 `Identity conflict`, sem mutações. Usuário inativo causa o 403 contratado.

**Rationale**: O parser do pacote expõe subject em `profile.id` e verificação no e-mail; a verificação sustenta a allowlist e o vínculo do seed. [Parser do provedor](https://github.com/jaredhanson/passport-google-oauth2/blob/master/lib/profile/openid.js), [tipos do perfil](https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/types/passport-google-oauth20/index.d.ts).

**Alternatives considered**: Vincular só por e-mail sem verificar perfil ou ignorar colisões não protege propriedade. Atualizar qualquer usuário por `OR` sem contar correspondências mistura identidades.

**Concorrência**: Sem registro, inserir com `ON CONFLICT DO NOTHING` e retornar o criado. Se houve conflito, repetir a leitura em nova instrução READ COMMITTED; repetir a operação completa no máximo uma vez em colisão residual de unicidade/deadlock, depois responder conflito sem fusão. Com seed existente, atualização condicional exige id, atividade e placeholder esperados. Um subject existente pode manter o e-mail local original caso o e-mail do provedor mude, pois o pedido não inclui atualização do e-mail; a allowlist sempre verifica o e-mail atual verificado do provedor. Se esse e-mail corresponder a outra conta, recusar. [Snapshots e conflitos no PostgreSQL 17](https://www.postgresql.org/docs/17/transaction-iso.html).

## R06 — JWT e duração verificável

**Decision**: Assinar e verificar somente HS256 com `JWT_SECRET`; usar `ExtractJwt.fromAuthHeaderAsBearerToken()`. Validar `sub` UUID e `email` string válida antes da consulta de usuário ativo por id. Retornar perfil atual do banco; não usar o e-mail do JWT como autorização ou fonte do perfil. Expiração nunca é ignorada.

**Rationale**: Guard Passport integra a identidade ao request sem misturar autenticação MCP. [Receita Passport do Nest](https://docs.nestjs.com/recipes/passport), [passport-jwt](https://www.passportjs.org/packages/passport-jwt/).

**Alternatives considered**: Guard único para duas credenciais viola a spec; confiar apenas em JWT previamente emitido não aplica inativação atual.

**Duração**: `JWT_EXPIRES_IN` permanece string com padrão `7d`. Definir parser compartilhado para inteiro positivo seguido de `s`, `m`, `h`, `d` ou `w`, sem espaços; exemplos `30m`, `1h`, `7d`. Converter para segundos inteiros positivos seguros antes de configurar JwtModule; `7d` = 604800. Rejeitar vazios, números sem unidade, zero, negativos, frações, unidade desconhecida e overflow como configuração inválida do campo. A restrição evita a semântica de strings numéricas em milissegundos e elimina casts arbitrários para `expiresIn`. [Semântica jsonwebtoken](https://github.com/auth0/node-jsonwebtoken#jwtsignpayload-secretorprivatekey-options-callback), [tipos](https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/types/jsonwebtoken/index.d.ts).

## R07 — Schemas compartilhados e configuração por consumidor

**Decision**: Adicionar os contratos pedidos em `schemas/mcp-token.schema.ts`; manter EnvSchema em `packages/shared/src/env.schema.ts`, reexportado na API. ALLOWED_EMAILS transforma CSV com trim/minúsculas e valida todos os itens. Criar `SeedEnvSchema` como pick de `DATABASE_URL` e `ALLOWED_EMAILS`; manter `DatabaseEnvSchema` independente de OAuth. A API usa EnvSchema completo. Acrescentar validação de produção exigindo HTTPS para callback e destino web quando presente.

**Rationale**: CLI não precisa de credenciais do Google ou JWT para emitir Bearer MCP. Zod 4 mantém os contratos fornecidos; `.datetime()` sem offsets aceita UTC e `z.object` remove campos desconhecidos por padrão. Preservar esse comportamento: `userId` extra no body nunca define dono. [API Zod](https://zod.dev/api).

**Alternatives considered**: dotenv adicional duplica o loader Node existente; exigir OAuth no bootstrap impede a independência solicitada; aceitar valores inválidos descartando itens da allowlist é admissão ambígua.

## R08 — Um núcleo de emissão compartilhado dentro do backend

**Decision**: Helper puro `auth/mcp-token.crypto.ts` gera `randomBytes(32)`, `nxs_live_` + hex, prefixo de 15 caracteres e SHA-256 hex. Helper de emissão `mcp-tokens/mcp-token-issuance.ts`, sem decorators Nest, valida pelo schema compartilhado, normaliza ambientes, persiste usando DB ou transação recebida e retorna resumo + segredo. Service e CLI usam esse núcleo.

**Rationale**: O segredo nunca integra um objeto de persistência ou log. Criptografia permanece no backend, sem dependência Node nos contratos usados pelo futuro frontend. [Node crypto 24](https://nodejs.org/docs/latest-v24.x/api/crypto.html).

**Alternatives considered**: Duplicar algoritmo entre seed e service favorece divergência; iniciar AppModule via tsx exige OAuth e metadados de DI que esbuild não emite. [Limites TypeScript no esbuild](https://esbuild.github.io/content-types/#typescript-caveats).

## R09 — Projeções e revogação com proprietário

**Decision**: Projeção explícita dos nove campos de resumo; listar por userId e createdAt DESC. Revogar com um UPDATE por id AND userId e `returning({ id })`, sem condicionar a atividade anterior; correspondência vazia gera 404. Dados/segredos da persistência nunca são serializados por spread do registro.

**Rationale**: A consulta de listagem não deve sequer selecionar hash. Atualização idempotente preserva a auditoria. [Drizzle select](https://orm.drizzle.team/docs/select), [update/returning](https://orm.drizzle.team/docs/update).

**Alternatives considered**: Buscar token pelo id e só depois checar usuário deixa a propriedade fora do predicado de mutação; remover hash depois de carregar viola a exigência de projeção.

## R10 — Guard MCP e execução assíncrona real

**Decision**: Aceitar esquema HTTP Bearer sem distinção de caixa e exatamente um segredo de 73 caracteres que corresponda a `^nxs_live_[0-9a-f]{64}$`. Buscar hash com INNER JOIN de usuário e atividades; verificar expiração e validar ambientes/permissões persistidos antes de criar contexto. Escopo vazio, não canônico ou com permissão desconhecida resulta em 401 sem contexto, sem ampliar ou corrigir silenciosamente os dados.

**Rationale**: Arrays de texto no banco não garantem o domínio de permissões. [Drizzle joins](https://orm.drizzle.team/docs/joins).

**Último uso**: Depois do contexto validado, iniciar `update(...).where(id AND userId).execute().catch(...)`, sem await no guard; tratar também erro síncrono de disparo. QueryPromise é lazy na versão instalada: construir query não executa. Logar apenas mensagem constante em falha. [Fonte Drizzle 0.45.4](https://github.com/drizzle-team/drizzle-orm/blob/0.45.4/drizzle-orm/src/query-promise.ts).

**Alternatives considered**: Atualizar antes da autenticação contabiliza falhas; aguardar atualização torna falha de telemetria falha de acesso; cast de string[] para permissões não valida dados. Nenhum cache autoriza acesso após revogação/inativação; requisição já autenticada antes da revogação pode terminar.

## R11 — CLI estrito, saída única e encerramento

**Decision**: `node:util.parseArgs` com opções string, modo estrito, sem posicionais e `tokens:true` para rejeitar flags repetidas. Validar tudo antes de conexão. Nome identifica token. Criar ou reutilizar usuário por e-mail com lock e unicidade; impedir inativo. Criação do primeiro usuário e token ocorre na mesma transação, evitando usuário órfão em falha de emissão. Imprimir saída somente depois do commit; `finally` fecha pool e `process.exitCode` sinaliza resultado.

**Rationale**: Node já fornece parser; o pool tem encerramento explícito. [parseArgs](https://nodejs.org/docs/latest-v24.x/api/util.html#utilparseargsconfig), [node-postgres Pool](https://node-postgres.com/apis/pool).

**Alternatives considered**: `process.exit()` antecipado pode interromper saída/cleanup; novo CLI framework é desnecessário. Adicionar `preseed:token` para build de shared e manter `seed:token` exatamente `tsx src/scripts/seed-token.ts`.

## R12 — Verificação e regressões da fundação

**Decision**: Manter `node:test`, `@nestjs/testing`, HTTP real local e banco descartável `nexus_test_*`. Testar fronteira de serviço Google com perfis controlados e guard OAuth/estado separadamente, sem bypass de produção. Login externo real é demonstração manual. Atualizar fixtures de ambiente de todas as suítes que importam AppModule, inclusive subprocessos e validação da fundação.

**Rationale**: Credenciais OAuth tornam-se obrigatórias para API; fixtures antigas só com DATABASE_URL deixam de representar ambiente completo. O helper HTTP em memória atual só suporta GET e JSON; usar `app.listen(0)`/fetch para POST, DELETE e redirects. Reutilizar timeout de conexão/consulta do pool existente; polling de último uso com deadline de 3 segundos e intervalos de 50 ms é limite do teste, não SLA do produto.

**Alternatives considered**: Não adicionar Jest/supertest nem testes que apenas repitam setters. Focar negativas de autorização, preservação de propriedade, segredo, concorrência, relógio de expiração e cleanup real do seed. Nenhuma suíte será executada contra o banco de desenvolvimento como alvo descartável.

## R13 — Dependências e fronteiras Nest

**Decision**: Além dos pacotes pedidos, adicionar `cookie-parser` em runtime e `@types/cookie-parser`, `@types/express` em desenvolvimento. Instalação da implementação deve escolher versões compatíveis com NestJS 11/Node 24 e registrar o lockfile; este plano não presume versões npm ainda não instaladas. `AuthModule` exporta guards e contém autenticação; `McpTokensModule` importa AuthModule; não existe dependência inversa. Helper `configure-http.ts` monta cookie-parser com chave derivada, chamado pelo bootstrap real e pelos bootstraps de teste.

**Rationale**: Middleware precisa estar presente também em testes que não executam `main.ts`. Serviços usam DRIZZLE_DB global; CLI usa helper puro e pool próprio. Tipos Express importados diretamente devem ser dependências diretas.

**Alternatives considered**: Importar service de tokens em AuthModule introduz ciclo desnecessário; estado de request sem tipagem exigiria casts espalhados.

## Fechamento

Todas as decisões em aberto foram resolvidas. Contratos e guia devem aplicar R01–R13. A duração compacta, e-mail verificado, código 409 de conflito, estado OAuth e validação de HTTPS de produção são decisões explícitas de planejamento, sem alterar o escopo das operações da especificação.
