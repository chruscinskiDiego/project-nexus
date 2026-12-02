# Guia de validação — Spec 02

Implementação de backend, contratos e CLI disponível. Builds, instalação limpa, 22 testes unitários e 13 integrações foram aprovados; o roteiro manual, incluindo login Google com provedor real, foi confirmado pelo usuário em 2026-12-02. Evidências e pendências: [validation.md](validation.md).

Referências: [plano](plan.md), [modelo](data-model.md), [HTTP/OpenAPI](contracts/auth.openapi.json), [CLI](contracts/seed-token.cli.md). Executar comandos na raiz do projeto. Não salvar respostas de criação, tokens ou cookies em relatórios, histórico compartilhado ou arquivos de evidência.

## 1. Preparar ambiente e infraestrutura

Pré-requisitos: Node da .nvmrc, npm 11, Docker/Compose, banco migrável e callback Google configurado para demonstração externa. Para bootstrap e verificação MCP não é preciso realizar login Google.

```sh
node --version
npm --version
test -f .env || cp .env.example .env
npm install
docker compose up -d
docker compose ps
npm run db:migrate
npm run build -w packages/shared
npm run build -w apps/api
```

Não sobrescrever .env existente. O .env.example está atualizado; acrescentar os campos de autenticação na configuração local: client id/secret Google, callback http://localhost:3000/auth/google/callback, allowlist com conta controlada, JWT_SECRET com pelo menos 32 caracteres e JWT_EXPIRES_IN=7d. WEB_APP_URL é opcional; a página web não faz parte desta spec. Não usar as credenciais de exemplo em produção. Em produção, callbacks/destino web devem ser HTTPS.

Configuração de CLI exige somente DATABASE_URL e ALLOWED_EMAILS. Configuração da API exige todos os campos obrigatórios de auth. A validação não pode imprimir os valores inválidos. Migrations continuam independentes de Google/JWT; geração com modelo sem alteração não deve criar migration nova.

## 2. Verificação automatizada e regressões

```sh
npm run test:unit -w @nexus/api
npm run test:integration -w @nexus/api
```

Esperado: contratos, env e unidades de autorização passam; integração cria e remove bancos `nexus_test_*` usando o helper existente. Não usa nexus como banco descartável, não remove volume nem desativa usuário de trabalho. Fixtures devem fornecer os novos campos de ambiente para health, shutdown e processos filhos.

As suítes devem provar: allowlist sem mutação; vínculo seed preservando UUID/tokens; colisão entre identidades reais; criação concorrente; state/cookie ausente/adulterado/expirado; callback cancelado; rejeição de perfil sem e-mail verificado; assinatura/expiração/usuário inativo; dois proprietários; ausência de segredo/hash na listagem e logs; contexto não ampliado; revogação idempotente/auditoria preservada; CLI com rollback/cleanup.

Não substituir esses checks por testes que apenas confiram que um mock recebeu uma chamada. Provar isolamento com duas identidades e, para operações de dados, estado real no banco temporário.

## 3. Bootstrap sem frontend

Use e-mail realmente configurado na allowlist. Esta operação emite uma credencial real no banco local, como solicitado.

```sh
npm run seed:token -w apps/api -- \
  --email seu.email@gmail.com \
  --name "Notebook Principal" \
  --envs profissional,pessoal \
  --permissions read,write
```

Esperado: código 0, metadados e Bearer Token de 73 caracteres, aviso de apresentação única e término do processo sem conexões próprias abertas. Repetir cria outro token no mesmo usuário, preservando perfil e tokens anteriores. Não copie o segredo para este documento.

Para manter o segredo fora da linha de comando gravada no histórico, em um terminal de validação:

```sh
printf 'Cole somente o token MCP (sem Bearer): '
read -r -s NEXUS_MCP_TOKEN
printf '\n'
```

Em outro terminal, iniciar a API:

```sh
npm run dev:api
```

No terminal que contém a variável:

```sh
curl -i http://localhost:3000/health
curl -i -H "Authorization: Bearer ${NEXUS_MCP_TOKEN}" http://localhost:3000/mcp/whoami
curl -i http://localhost:3000/mcp/whoami
curl -i -H 'Authorization: Bearer nxs_live_invalid' http://localhost:3000/mcp/whoami
```

Esperado: health 200, whoami 200 com os quatro campos e escopo contratado; chamadas sem token e com formato inválido 401. Token/usuário precisam continuar ativos. Query com userId ou ambientes diferentes não amplia o contexto.

Com os padrões locais do Compose, conferir metadados sem consultar hash ou segredo:

```sh
docker compose exec -T postgres psql -U nexus -d nexus -c "SELECT id, user_id, token_prefix, allowed_environments, permissions, is_active, expires_at, last_used_at FROM mcp_tokens ORDER BY created_at DESC LIMIT 5;"
```

Ajustar usuário/banco conforme .env. Após uma chamada válida, último uso deve aparecer quando a atualização assíncrona terminar. O teste integrado faz polling de 50 ms até 3 s e falha se não observar atualização. O caso de falha exclusiva de update é injetado em teste: continua 200 e apenas aviso seguro, sem rejeição não tratada.

## 4. Login Google e sessão administrativa

Abrir no navegador `http://localhost:3000/auth/google`. O fluxo deve emitir cookie de estado, solicitar email/profile e voltar ao callback configurado. Uma conta autorizada retorna JSON `{ accessToken, user }`; não registrar esse corpo em relatórios.

Uma segunda conta controlada fora da allowlist deve receber 403 `Email not allowed`. A inspeção antes/depois precisa mostrar nenhum usuário criado ou alterado por essa tentativa. Usuário inativo deve receber 403 `User is inactive` sem reativação. Login da mesma conta do seed deve manter userId e tokens e substituir apenas o placeholder pelo subject real.

Testar `http://localhost:3000/auth/google?redirect=web` quando WEB_APP_URL estiver configurado: retorno 302 ao `/auth/callback` da URL base configurada com o token, preservando eventual prefixo de caminho. A página pode ainda não existir nesta etapa; verificar Location é suficiente. Sem WEB_APP_URL, retorno é JSON. Valor de redirect desconhecido gera 400. Callback com redirect/returnTo adulterado não altera o modo/destino associado ao início. Ausência de cookie/state, prazo vencido ou cancelamento deve falhar sem emitir sessão.

Guardar o JWT somente em variável temporária do terminal:

```sh
printf 'Cole o JWT recebido: '
read -r -s NEXUS_WEB_JWT
printf '\n'
curl -i -H "Authorization: Bearer ${NEXUS_WEB_JWT}" http://localhost:3000/auth/me
curl -i -H "Authorization: Bearer ${NEXUS_WEB_JWT}" http://localhost:3000/mcp/whoami
curl -i -H "Authorization: Bearer ${NEXUS_MCP_TOKEN}" http://localhost:3000/auth/me
```

Esperado: perfil administrativo 200, JWT em MCP 401 e MCP em perfil administrativo 401. Não há endpoint de login sintético para obter JWT de teste; testes automatizados usam serviços/fixtures internos controlados.

## 5. Criar, listar e revogar por proprietário

```sh
curl -i -X POST http://localhost:3000/mcp-tokens \
  -H "Authorization: Bearer ${NEXUS_WEB_JWT}" \
  -H 'Content-Type: application/json' \
  --data '{"name":"Máquina de teste","allowedEnvironments":[" Profissional ","pessoal","PROFISSIONAL"],"permissions":["read"]}'
curl -i -H "Authorization: Bearer ${NEXUS_WEB_JWT}" http://localhost:3000/mcp-tokens
```

Esperado: criação 201, segredo entregue uma vez e ambientes `["profissional","pessoal"]`; listagem 200 ordenada por criação, apenas próprios, sem tokenHash/plainTextToken. A prova de que só SHA-256 é persistido e hash não é selecionado deve estar nos testes; não imprimir coluna de hash no guia.

Anotar somente o UUID do token criado em `NEXUS_TOKEN_ID`:

```sh
printf 'UUID do token a revogar: '
read -r NEXUS_TOKEN_ID
curl -i -X DELETE "http://localhost:3000/mcp-tokens/${NEXUS_TOKEN_ID}" \
  -H "Authorization: Bearer ${NEXUS_WEB_JWT}"
curl -i -X DELETE "http://localhost:3000/mcp-tokens/${NEXUS_TOKEN_ID}" \
  -H "Authorization: Bearer ${NEXUS_WEB_JWT}"
```

Esperado: ambas 200 `{ id, revoked: true }`. Se guardar o segredo desse token em variável temporária e consultar whoami após revogar, deve receber 401. Token de outro usuário e UUID inexistente geram 404 indistinguível. A prova com segundo usuário pode ser feita na integração isolada; não reutilizar sessão da primeira pessoa como identidade da segunda.

## 6. Expiração, inativação e bootstrap inválido

Criar pelo POST token com expiresAt em UTC no passado: criação aceita o contrato, mas seu uso recebe 401 `MCP token expired`. Requisição com arrays vazios, permissão desconhecida, nome inválido ou datetime inválido recebe 400 sem persistência. Expiração exatamente no instante atual e usuário removido/inativo são testados com relógio/fixtures controlados; não modificar contas reais para reproduzir esses casos.

```sh
npm run seed:token -w apps/api -- --email nao-autorizado@example.test --name "Negativo" --envs pessoal
npm run seed:token -w apps/api -- --email seu.email@gmail.com --name "Negativo"
```

Certificar-se de que o e-mail negativo não está na allowlist. Esperado: código 1, diagnóstico sem segredos e nenhuma mutação. Testes adicionais cobrem flags repetidas/desconhecidas, env CSV com item vazio, usuário inativo, defaults, falha de emissão com rollback e pool fechado.

## 7. Evidências e encerramento

Registrar apenas comandos executados, códigos HTTP/saída, identificadores/prefixos, escopos, ausência de campos secretos e resultados das suítes. Não anexar tokens, cookies, URLs com código/segredo, headers Authorization ou saídas completas de criação.

```sh
unset NEXUS_MCP_TOKEN NEXUS_WEB_JWT NEXUS_TOKEN_ID
```

Encerrar API com Ctrl+C e verificar fechamento do pool conforme a fundação. Não apagar migrations, bancos de trabalho ou volume. Builds e testes aprovados somados à demonstração externa autorizada/não autorizada fornecem as evidências da Spec 02; o planejamento sozinho não as substitui.
