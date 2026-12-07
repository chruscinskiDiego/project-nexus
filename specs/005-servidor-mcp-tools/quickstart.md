# Quickstart de validação — Spec 005

**Estado**: endpoint e três ferramentas implementados e validados localmente. Build, 121 testes unitários, 33 integrações e gates de estilo aprovados. SDK Client e Inspector 2.18.0 já comprovaram conexão e descoberta; o ciclo com R2/Gemini reais foi executado pelo operador e aprovado em T065, com recuperação de similaridade0.8198 e conferência posterior somente de leitura. Evidências e limites em [validation.md](validation.md).

Referências: [plano](plan.md), [ferramentas e erros](contracts/mcp-tools.md), [HTTP](contracts/mcp-http.openapi.json), [modelo de estados](data-model.md).

## 1. Aproveitar a configuração já existente

R2, PostgreSQL, Google OAuth e Gemini configurados nas specs anteriores continuam válidos. Não copie .env.example sobre .env nem refaça o setup do Remotely Save. O token necessário aqui é **MCP**, emitido na Spec02; o JWT usado em /ingestion não autentica /mcp.

Na raiz, com PostgreSQL acessível, valide a implementação:

```sh
cd /Users/diegoc/Development/nexus
npm install
npm run build -w packages/shared
npm run build -w apps/api
npm run test:unit -w apps/api
npm run test:integration -w apps/api
```

Essas suítes incluem os novos .spec MCP, banco temporário e substitutos de R2/Gemini, sem chamadas pagas. O pool de locks dos testes também deve usar o banco temporário. Não gerar migration, pois esta spec reutiliza o schema existente.

As quatro configurações MCP têm defaults. Se quiser explicitá-las no .env existente:

```dotenv
MCP_DEFAULT_SIMILARITY_THRESHOLD=0.65
MCP_DEFAULT_SEARCH_LIMIT=10
MCP_MAX_SEARCH_LIMIT=20
MCP_DEFAULT_TIMEZONE=America/Sao_Paulo
```

Validação: fuso reconhecido e limite padrão menor ou igual a min(20,máximo configurado). Host local deve corresponder a GOOGLE_CALLBACK_URL, normalmente http://localhost:3000/auth/google/callback; não substitua localhost por outro hostname sem alinhar a configuração confiável.

## 2. Selecionar um token de teste

Use token MCP existente cujo segredo você guardou, com read/write e ambiente permitido como `pessoal`. Para criar um token dedicado, se necessário, use o seed existente com seu e-mail já autorizado:

```sh
npm run seed:token -w apps/api -- \
  --email '<email já presente em ALLOWED_EMAILS>' \
  --name 'spec05-smoke' \
  --envs pessoal \
  --permissions read,write
```

O seed imprime o segredo uma única vez. Não o cole em evidências, commits ou chats. Não revogue um token de uso diário para testar revogação; use credenciais dedicadas.

No zsh, leia somente o valor `nxs_live_...`, sem o prefixo `Bearer`, sem gravá-lo como literal no histórico:

```sh
read -rs 'NEXUS_MCP_TOKEN?Cole o token MCP e pressione Enter: '
export NEXUS_MCP_TOKEN
echo
export NEXUS_MCP_URL='http://localhost:3000/mcp'
```

Em outro terminal, inicie a API:

```sh
cd /Users/diegoc/Development/nexus
npm run start:dev -w apps/api
```

## 3. Inicialização e descoberta via curl

No terminal do token, defina um atalho que envia o JSON recebido pela entrada padrão. Ele imprime corpo e status HTTP; os dois não constituem um único arquivo JSON.

```sh
nexus_mcp_call() {
  curl --fail-with-body -sS "$NEXUS_MCP_URL" \
    -H "Authorization: Bearer $NEXUS_MCP_TOKEN" \
    -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -H 'MCP-Protocol-Version: 2025-11-25' \
    --data-binary @- \
    --write-out '\nHTTP %{http_code}\n'
}
```

Inicializar:

```sh
nexus_mcp_call <<'JSON'
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"nexus-smoke","version":"0.1.0"}}}
JSON
```

Espere HTTP200, protocolo2025-11-25 e capacidade de tools. Nenhum Mcp-Session-Id é necessário ou emitido. Em seguida:

```sh
nexus_mcp_call <<'JSON'
{"jsonrpc":"2.0","method":"notifications/initialized"}
JSON
nexus_mcp_call <<'JSON'
{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}
JSON
```

A notificação retorna202 sem corpo. A listagem retorna200 e exatamente search_memory, log_work e list_projects, com inputSchema e outputSchema. Não esperar auditoria de inicialização/listagem: são operações do protocolo, não invocações das tools core.

## 4. Listar projetos e fazer uma consulta

```sh
nexus_mcp_call <<'JSON'
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"list_projects","arguments":{}}}
JSON
nexus_mcp_call <<'JSON'
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"search_memory","arguments":{"query":"Como foi validado o diff incremental do Nexus?","environment":"pessoal","limit":5}}}
JSON
```

Em sucesso, conferir result.isError=false e objetos equivalentes em result.structuredContent e no JSON textual de result.content. Projetos só pertencem ao proprietário/ambientes do token. Pode haver lista vazia; para provar grupos positivos, use uma nota de teste já indexada com project explícito válido. Diário novo sem project global não cria um grupo apenas porque uma entrada menciona um projeto.

Uma consulta sem correspondências acima do corte é sucesso vazio, não falha. Para provar corte/ordem com valores numéricos controlados, use a integração automatizada; não exigir que qualquer paráfrase arbitrária atinja0,65.

## 5. Registrar e recuperar uma atividade real

Use um ambiente autorizado. A data2099-12-06 abaixo separa o teste do seu diário de trabalho atual; confirme que esse arquivo de controle não contém dados que você pretende preservar como fixture imutável. As chamadas acrescentam registros e geram embeddings reais.

```sh
nexus_mcp_call <<'JSON'
{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"log_work","arguments":{"summary":"Validação controlada da memória Nexus: o pipeline preserva duas seções inalteradas e gera somente um novo embedding ao editar a terceira seção.","environment":"pessoal","project":"spec05-smoke","date":"2099-12-06","tags":["spec05","smoke"]}}}
JSON
```

Espere200, isError=false, caminho terminando em pessoal/diario/2099/2099-12-06.md, respeitando R2_VAULT_ROOT, e indexedChunks positivo. Primeira criação confirmada retorna createdNewFile=true; se o arquivo já existe, retorna false e faz append.

Imediatamente, sem aguardar Obsidian/webhook ou executar outro comando de ingestão:

```sh
nexus_mcp_call <<'JSON'
{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"search_memory","arguments":{"query":"Validação controlada da memória Nexus: o pipeline preserva duas seções inalteradas e gera somente um novo embedding ao editar a terceira seção.","environment":"pessoal","minSimilarity":0.65,"limit":10}}}
JSON
```

Conferir que um match contém o novo registro e aponta para o diário2099-12-06 com similarity>=0,65. Não adicionar project ao filtro: a entrada possui projeto, mas o diário novo não possui project global no frontmatter. Registrar resultado e similaridade reais; se o conteúdo não for encontrado, investigar indexação/consulta sem diminuir automaticamente o corte para declarar aceite.

Para testar append, faça outra chamada log_work com outra frase, mesma data/ambiente e tags parcialmente repetidas. Conferir no R2 que ambas entradas e tags únicas permanecem. Não repetir a mesma chamada só para testar leitura: cada invocação é uma nova entrada.

## 6. Conferir persistência e auditoria

```sh
npm run db:studio -w apps/api
```

Abra o endereço local impresso. Em documents, localize a r2Key do diário e confira indexed. Em document_chunks, filtre documentId e confira a presença do conteúdo novo. No dashboard R2 ou no arquivo sincronizado, confira frontmatter e entradas preservados.

Em mcp_audit_logs, filtre o tokenId do token dedicado e confira uma linha por chamada core: list_projects, search_memory, log_work e demais execuções. Conferir userId/tokenId corretos, toolName, payload.arguments sanitizado, isError/resultCount e latencyMs inteiro não negativo. Inicialização/lista de ferramentas não contribuem para essa contagem. Não compartilhar o texto completo da auditoria se ele contiver seus resumos pessoais.

## 7. Segurança, erros e concorrência

| Cenário                         | Como validar                                                      | Esperado                                                               |
| ------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Sem token ou JWT web            | POST bem-formado com credencial removida ou substituída           | 401, sem chamada de domínio                                            |
| Token revogado/expirado/inativo | Credencial dedicada preparada para o caso                         | 401                                                                    |
| Token somente read              | Chamar log_work                                                   | 200/isError com PERMISSION_DENIED, sem leitura/escrita de objeto       |
| Token somente write             | Chamar search_memory/list_projects                                | 200/isError; nenhuma geração de consulta                               |
| Ambiente fora do token          | Informar ambiente explicitamente negado em cada tool              | 200/isError, antes do domínio, com auditoria                           |
| Input inválido                  | query numérica, data2026-02-30 ou campo desconhecido              | INVALID_INPUT auditado em envelope válido                              |
| Segunda identidade              | Consultar/listar com token de outro usuário                       | Nenhum conteúdo/grupo do primeiro usuário                              |
| GET/DELETE autenticados         | Acessar /mcp com esses métodos                                    | 405 e Allow:POST                                                       |
| Origin inválida/Host incorreto  | Request com cabeçalho de origem negado ou autoridade não canônica | 403, sem execução da tool                                              |
| Lock ocupado                    | Integração com duas instâncias/pools no mesmo banco temporário    | DAILY_LOG_BUSY; retry explícito após liberação preserva ambas entradas |
| CAS definitivo/ambíguo          | Integração com S3 fake e falhas controladas                       | Rebase limitado ou WRITE_OUTCOME_UNKNOWN, sem duplicar append          |
| Apenas auditoria indisponível   | Integração com falha de INSERT                                    | Resposta principal preservada; aviso sanitizado                        |
| PUT confirmado e ingestão falha | Integração com falha de geração/publicação                        | INDEXING_FAILED, saved:true, sem apagar arquivo                        |

Não provoque falhas destrutivas no banco/bucket real para reproduzir cenários cobertos por integração isolada. Se um resultado real indicar saved:true ou saved:null, não repetir log_work automaticamente: confira a nota. Para erro apenas de indexação, use ingestion:run no caminho retornado para reindexar o conteúdo salvo, sem novo append e sem --force.

## 8. MCP Inspector ou harness

A [documentação do Inspector](https://modelcontextprotocol.io/docs/tools/inspector) descreve os modos de conexão. A versão escolhida2.18.0 requer Node24>=24.22.1 na linha usada pelo repo; `.nvmrc`24.22.3 é compatível. Se você usa nvm, execute nvm use antes do comando:

```sh
npx @modelcontextprotocol/inspector@2.18.0
```

No Inspector 2.18.0, selecione a revisão legacy compatível com 2025-11-25. Use Streamable HTTP, URL http://localhost:3000/mcp e Authorization:Bearer com seu token MCP. Use o proxy do Inspector/cliente de máquina, sem abrir CORS genérico. Confira negociação compatível2025-11-25, as três ferramentas e seus schemas; realize listagem, registro e recuperação e guarde apenas resultados sanitizados. A conexão com o AppModule real já foi comprovada por SDK Client e Inspector CLI em processo independente, com revisão legacy 2025-11-25. O aceite de auditoria bloqueou R2/Gemini e confirmou zero chamadas a essas dependências; isso não substitui o ciclo real da seção 5.

O cliente verificado nesta entrega foi o Inspector 2.18.0, além do SDK Client 1.32.2. O exemplo a seguir de Claude Code não representa execução desse cliente. Para Claude Code, a [documentação oficial de MCP](https://code.claude.com/docs/en/mcp) confirma configuração HTTP e expansão de variáveis em `.mcp.json`. Mescle uma entrada na sua configuração existente, preservando outros servidores:

```json
{
  "mcpServers": {
    "nexus": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer ${NEXUS_MCP_TOKEN}"
      }
    }
  }
}
```

Inicie o cliente a partir do ambiente que contém a variável, confira a conexão e invoque as tools. Nunca substituir a variável por um segredo literal em arquivo versionado. Este formato é específico desse cliente; outros harnesses devem usar sua configuração documentada. Em produção, use HTTPS na origem canônica da API, por exemplo `https://nexus.example.com/mcp`, e proxy preservando Host. Publicar o serviço não faz parte deste roteiro de planejamento.

## 9. Gates e registro de conclusão

Após a implementação e ajustes finais:

```sh
npm run lint:fix
npm run format
npm run lint
npm run format:check
```

Registrar instalação/build/testes/gates e evidências reais em validation.md da feature durante a implementação. Se houver correção funcional, repetir os testes afetados e os gates; não tratar autofix como prova de verificação. Aceite deve demonstrar os SC-001–SC-010, com fontes separadas: suites automáticas, probes de pesquisa e chamadas reais. Falta de ambiente mantém o cenário real identificado como pendente, sem substituí-lo por fake.

Ao terminar, encerrar API/Inspector/Studio com Ctrl+C e remover o token da sessão:

```sh
unset NEXUS_MCP_TOKEN
```
