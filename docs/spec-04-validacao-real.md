# Spec 04 — Próximos passos para validar a ingestão real

Atualizado em 06/12/2026. Execute os comandos na raiz do repositório, em um terminal macOS/zsh. Substitua os valores entre `<...>` antes de executar.

**Status: Spec 04 encerrada, 63/63 tarefas concluídas.** Os logs de ingestão/skip/diff foram fornecidos pelo operador, que também confirmou os demais aceites e autorizou o fechamento. Veja as fontes em [validation.md](../specs/004-pipeline-ingestao-genkit/validation.md). As instruções e o checklist abaixo permanecem como roteiro reutilizável para novas validações.

## Caminho direto: R2 já funciona e a chave Gemini está no `.env`

Use uma nota real que já esteja sincronizada no seu bucket. Não é necessário repetir a configuração do R2, criar outra conta nem obter um JWT para executar o CLI. O PostgreSQL precisa estar acessível; o comando inicializa e encerra o próprio contexto da aplicação.

1. Pegue o UUID que aparece no começo da chave do objeto R2 e o caminho restante. Por exemplo, para `<UUID>/Notas - Project Nexus/Pessoal/Projetos/Project Nexus/Intro.md`, configure:

   ```sh
   export NEXUS_INGESTION_USER_ID='<UUID do seu usuário existente>'
   export NEXUS_INGESTION_FILE='Notas - Project Nexus/Pessoal/Projetos/Project Nexus/Intro.md'
   ```

   Esse caminho é um exemplo: use exatamente a chave da sua nota, removendo apenas o UUID e a primeira `/`.

2. Na raiz do repositório, execute:

   ```sh
   npm run ingestion:run -w apps/api -- \
     --user-id "$NEXUS_INGESTION_USER_ID" \
     --file "$NEXUS_INGESTION_FILE"
   ```

   Para uma nota com conteúdo ainda não indexada, espere `action: "indexed"`, `totalChunks > 0` e `embeddedChunks > 0`. Isso percorre R2 → parser → chunking → Gemini → PostgreSQL. A quantidade de chunks depende da estrutura e do tamanho da nota real.

3. Repita o mesmo comando sem alterar a nota. Espere `action: "skipped"`, `reason: "content_hash_unchanged"` e `embeddedChunks: 0`.
4. No Obsidian, altere um parágrafo dentro de uma seção, mantendo o título e os cabeçalhos. Sincronize com R2 e repita o comando. Espere `indexed`, embeddings gerados para os chunks alterados e reaproveitamento dos demais. Uma seção longa pode produzir vários chunks, portanto os contadores dependem da nota.
5. Para conferir os dados visualmente, execute `npm run db:studio -w apps/api`, abra o endereço impresso e procure o `documentId` retornado em `documents` e seus registros em `document_chunks`. Para conferir dimensão e normalização por consulta, use a etapa 9 abaixo.

Esse é o caso de uso disponível nesta spec: manter o índice vetorial atualizado a partir de uma nota real. Consultar esse conhecimento com perguntas e busca semântica depende da Spec 05; a Spec 04 ainda não oferece uma rota de perguntas ou a tool `search_memory`.

Depois de comprovar a nota individual, você pode processar o cofre inteiro:

```sh
npm run ingestion:run -w apps/api -- \
  --user-id "$NEXUS_INGESTION_USER_ID" \
  --all
```

Isso gera embeddings para todas as notas elegíveis novas ou alteradas e consome a quota correspondente. Não acrescente `--force` para uma sincronização normal.

As etapas seguintes são o roteiro completo de configuração e aceite. Pule os preparativos que você já concluiu.

## Estado do aceite

A implementação e as verificações locais estão prontas: 102 testes unitários, 22 testes de integração, build, lint e formatação passaram. Os testes automáticos usam substitutos para R2/Gemini. O operador forneceu logs reais de ingestão, skip, reindexação e reaproveitamento entre seções (três chunks, dois reaproveitados e um gerado após edição), e confirmou os demais cenários de aceite. O fechamento foi registrado com essa distinção entre fontes de evidência.

Se ainda não fez a configuração, comece por **adicionar `GEMINI_API_KEY` ao `.env` local**. Com a chave configurada e o diff individual comprovado, os próximos cenários incluem metadados sem geração, força manual, conferência dos vetores, endpoints autenticados e traces. Depois, valide também a sincronização do cofre inteiro.

| Etapa                                            | Resultado esperado                                              | Tarefa de aceite |
| ------------------------------------------------ | --------------------------------------------------------------- | ---------------- |
| Chave Gemini e nota de teste                     | Ingestão real com vetores de 768 dimensões                      | T056             |
| Reexecução e edição de uma seção                 | Skip sem geração; diff com dois chunks reaproveitados e um novo | T056             |
| API autenticada, isolamento e exclusão do índice | Operação no namespace do usuário e cascade dos chunks           | T048             |
| Genkit Developer UI                              | Trace de uma ingestão com geração real                          | T057             |
| Registro das evidências                          | Fechamento das pendências comprovadas                           | T063             |

Os detalhes da implementação e o estado dos aceites estão em [validation.md](../specs/004-pipeline-ingestao-genkit/validation.md). O roteiro técnico complementar está em [quickstart.md](../specs/004-pipeline-ingestao-genkit/quickstart.md).

## 1. Abrir as ferramentas necessárias

| Ferramenta       | Link                                                                                                                   | Uso neste roteiro                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Google AI Studio | [Gerenciar chaves Gemini](https://aistudio.google.com/apikey)                                                          | Criar ou selecionar uma chave do projeto Google correto       |
| Gemini API       | [Configuração de chaves](https://ai.google.dev/gemini-api/docs/api-key)                                                | Conferir autenticação e restrições da chave                   |
| Gemini API       | [Preços](https://ai.google.dev/gemini-api/docs/pricing) e [limites](https://ai.google.dev/gemini-api/docs/rate-limits) | Conferir condições do projeto antes de processar muitas notas |
| Cloudflare       | [Dashboard](https://dash.cloudflare.com/) e [R2: primeiros passos](https://developers.cloudflare.com/r2/get-started/)  | Conferir bucket, namespace e presença da nota sincronizada    |
| Obsidian         | [Site oficial](https://obsidian.md/)                                                                                   | Criar e editar a nota de teste                                |
| Remotely Save    | [Repositório e documentação](https://github.com/remotely-save/remotely-save)                                           | Sincronizar a nota entre Obsidian e R2                        |
| Genkit           | [Developer tools](https://genkit.dev/docs/js/devtools/)                                                                | Executar o flow e inspecionar seus traces localmente          |
| pgvector         | [Funções de vetor](https://github.com/pgvector/pgvector#vector-functions)                                              | Entender a verificação de dimensão e norma no PostgreSQL      |

Os links externos foram consultados nesta atualização. A interface dos serviços pode mudar; use a documentação oficial se os nomes de menus forem diferentes.

## 2. Configurar a chave Gemini

1. Entre no [Google AI Studio](https://aistudio.google.com/apikey) com a conta que administra o projeto desejado.
2. Selecione ou crie o projeto e gere uma chave para a Gemini API. Siga as orientações atuais de [autenticação e restrições](https://ai.google.dev/gemini-api/docs/api-key).
3. Confira os [limites ativos](https://ai.google.dev/gemini-api/docs/rate-limits) e os [preços](https://ai.google.dev/gemini-api/docs/pricing) aplicáveis. Disponibilidade de quota e cobrança dependem do projeto/modelo; este guia não pressupõe uma franquia específica.
4. Abra o `.env` existente na raiz do Nexus e adicione ou ajuste estas cinco variáveis, sem duplicá-las:

```dotenv
GEMINI_API_KEY=<sua-chave-real>
EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIMENSIONS=768
INGESTION_MAX_CHUNK_TOKENS=512
INGESTION_EMBEDDING_BATCH_SIZE=50
```

Preserve as configurações de PostgreSQL, R2, Google OAuth e JWT já existentes. Use [.env.example](../.env.example) apenas como referência; copiar esse arquivo por cima do `.env` apagaria sua configuração local. Não execute `source .env`: o arquivo é carregado pela aplicação e pode conter valores que não são sintaxe de shell.

A Spec 04 usa **`gemini-embedding-001` e 768 dimensões**. A [documentação de embeddings](https://ai.google.dev/gemini-api/docs/embeddings) também apresenta modelos mais recentes; mantenha o modelo desta implementação durante o aceite para preservar a compatibilidade do índice. A aplicação solicita a dimensão configurada e aplica normalização L2 antes de persistir os vetores.

Guarde a chave somente no ambiente local. Não a envie no chat, em screenshots, commits ou arquivos de evidência.

## 3. Preparar o ambiente local

```sh
cd /Users/diegoc/Development/nexus
node --version
npm --version
docker compose up -d
docker compose ps
```

O projeto requer Node 24 e npm 11. Se você usa nvm, execute `nvm use` na raiz para selecionar a versão de [.nvmrc](../.nvmrc). O serviço `postgres` deve estar saudável. O Docker Desktop precisa estar iniciado para os comandos Docker funcionarem.

Nesta cópia do projeto, as dependências já foram instaladas. Em uma instalação nova, execute `npm ci` na raiz antes de continuar.

Confira que `DATABASE_URL` aponta para o banco local desejado e que a porta corresponde a `POSTGRES_PORT`. Se ainda não aplicou as migrations existentes nesse banco:

```sh
npm run db:migrate -w apps/api
```

Não é necessário gerar uma migration nova para esta spec. O banco já deve conter as tabelas das specs anteriores.

## 4. Iniciar a API e obter o JWT administrativo

Em um terminal que ficará aberto:

```sh
cd /Users/diegoc/Development/nexus
npm run start:dev -w apps/api
```

O endereço padrão é `http://localhost:3000`. Ajuste os exemplos se você alterou `PORT`.

1. Confirme que seu e-mail Google está em `ALLOWED_EMAILS` no `.env`.
2. Confirme que `GOOGLE_CALLBACK_URL` e a configuração do cliente OAuth usam o mesmo callback, normalmente `http://localhost:3000/auth/google/callback`.
3. Abra [o login Google local](http://localhost:3000/auth/google) no navegador. Use a URL sem `redirect=web`: o modo padrão devolve JSON no callback.
4. Conclua o login e copie o campo `accessToken` da resposta. O token é uma credencial privada e tem validade limitada.

Em um **segundo terminal**, usado para os próximos comandos, configure:

```sh
cd /Users/diegoc/Development/nexus
export NEXUS_API_URL='http://localhost:3000'
```

Para informar o JWT sem gravá-lo como texto literal no histórico, no zsh:

```sh
read -rs 'NEXUS_ADMIN_JWT?Cole o accessToken e pressione Enter: '
export NEXUS_ADMIN_JWT
echo
```

Confira a identidade autenticada:

```sh
curl --fail-with-body -sS "$NEXUS_API_URL/auth/me" \
  -H "Authorization: Bearer $NEXUS_ADMIN_JWT" \
  --write-out '\nHTTP %{http_code}\n'
```

Espere HTTP 200 e um objeto com `id`, `email` e outros dados públicos do usuário. Copie o `id` real:

```sh
export NEXUS_INGESTION_USER_ID='<UUID retornado por /auth/me>'
```

Esse UUID deve corresponder ao usuário que possui as notas no R2. Um usuário criado por seed pode ser vinculado pelo login Google ao mesmo registro; confirme o UUID retornado. Criar outro usuário não transfere objetos entre namespaces.

**Use o JWT do login Google nos endpoints de ingestão.** O token MCP emitido pelo seed não autentica essas rotas administrativas.

## 5. Conferir o caminho da nota no R2

O storage usa esta composição:

```text
Chave física no R2: <UUID-do-usuário>/<relativePath>
Argumento --file:   <relativePath>
```

Exemplo com uma pasta externa do cofre:

```text
R2_VAULT_ROOT=Notas - Project Nexus
relativePath=Notas - Project Nexus/profissional/projetos/nexus/_spec04-ingestion.md
Chave R2=<UUID>/Notas - Project Nexus/profissional/projetos/nexus/_spec04-ingestion.md
```

O `relativePath` inclui a pasta configurada em `R2_VAULT_ROOT`, uma única vez. Se essa variável estiver vazia e os ambientes estiverem diretamente na raiz, use `profissional/projetos/nexus/_spec04-ingestion.md`.

Espaços, maiúsculas e minúsculas fazem parte da chave: `Pessoal/Projetos/Project Nexus` e `pessoal/projetos/nexus` são caminhos diferentes. Escolha uma pasta real do seu cofre e adapte os exemplos. Não inclua o UUID em `--file` e não use `/` no início.

No Remotely Save, confira que o prefixo remoto corresponde ao UUID desse usuário e que a estrutura sincronizada corresponde ao `R2_VAULT_ROOT`. Preserve a configuração já funcional e confirme o resultado no bucket antes de alterar prefixos.

Você também pode listar os objetos pela API:

```sh
curl --fail-with-body -sS "$NEXUS_API_URL/storage/objects" \
  -H "Authorization: Bearer $NEXUS_ADMIN_JWT"
```

Compare os campos `relativePath` e `r2Key` com a chave exibida no dashboard do Cloudflare. Não compartilhe a listagem completa se ela revelar nomes privados de notas.

## 6. Criar uma nota controlada com três seções

No Obsidian, crie uma nota nova chamada `_spec04-ingestion.md`, em uma pasta de teste dentro da estrutura escolhida. Não sobrescreva uma nota existente. Use exatamente este conteúdo inicial:

```markdown
---
title: Aceite de ingestão Spec 04
environment: profissional
project: nexus
type: architecture
---

# Seção A

Parágrafo original da seção A.

# Seção B

Parágrafo original da seção B.

# Seção C

Parágrafo original da seção C.
```

O título explícito no frontmatter mantém o título estável durante os testes. As três seções curtas devem gerar três chunks. Não adicione um parágrafo introdutório neste teste.

Execute a sincronização pelo Remotely Save e aguarde sua conclusão. Confirme que o objeto existe no R2 com o conteúdo esperado. Nesta spec, **sincronizar o Obsidian com R2 não dispara ingestão automaticamente**; os gatilhos automáticos pertencem à Spec 06.

Defina o caminho físico relativo que você acabou de conferir:

```sh
export NEXUS_INGESTION_FILE='Notas - Project Nexus/profissional/projetos/nexus/_spec04-ingestion.md'
```

## 7. Executar a primeira ingestão e comprovar o skip

```sh
npm run ingestion:run -w apps/api -- \
  --user-id "$NEXUS_INGESTION_USER_ID" \
  --file "$NEXUS_INGESTION_FILE"
```

Os scripts npm imprimem logs de build antes do resultado final em JSON. Para uma nota ainda não indexada, espere:

```json
{
  "action": "indexed",
  "totalChunks": 3,
  "reusedChunks": 0,
  "embeddedChunks": 3
}
```

Esse trecho mostra apenas os campos principais. A resposta completa também inclui `r2Key`, `documentId` e `durationMs`.

Execute o mesmo comando novamente, sem editar nem sincronizar uma versão diferente da nota:

```sh
npm run ingestion:run -w apps/api -- \
  --user-id "$NEXUS_INGESTION_USER_ID" \
  --file "$NEXUS_INGESTION_FILE"
```

Espere `action: "skipped"`, `reason: "content_hash_unchanged"`, `totalChunks: 3`, `reusedChunks: 0` e `embeddedChunks: 0`. No skip, o pipeline encerra antes do diff; por isso o contador de reaproveitamento fica em zero. Não deve haver geração de embeddings.

## 8. Comprovar o diff incremental e a força manual

Faça as alterações abaixo **uma por vez**. Depois de cada alteração, sincronize o Obsidian com R2, aguarde a conclusão e repita o comando de ingestão da etapa 7.

| Ação sobre a nota de três seções                                                                       | action  | totalChunks | reusedChunks | embeddedChunks |
| ------------------------------------------------------------------------------------------------------ | ------- | ----------- | ------------ | -------------- |
| Alterar somente o parágrafo da Seção B                                                                 | indexed | 3           | 2            | 1              |
| Depois, adicionar `validation_run: segunda-passagem` ao frontmatter, sem mudar título/cabeçalhos/corpo | indexed | 3           | 3            | 0              |
| Reexecutar sem alteração                                                                               | skipped | 3           | 0            | 0              |

O campo extra no frontmatter altera o hash do documento, mas não altera os inputs dos chunks. Mudar o título da nota ou a hierarquia dos cabeçalhos também altera hashes dos chunks; evite essas mudanças enquanto estiver conferindo o resultado 2/1.

Para comprovar a exceção de manutenção, execute **manualmente e uma única vez**:

```sh
npm run ingestion:run -w apps/api -- \
  --user-id "$NEXUS_INGESTION_USER_ID" \
  --file "$NEXUS_INGESTION_FILE" \
  --force
```

Espere `indexed`, três chunks, zero reaproveitados e três embeddings gerados. `--force` ignora os dois hashes e volta a consumir a API mesmo sem mudanças. Não o use como padrão em automações nem em uma reexecução comum do cofre inteiro.

O CLI encerra com código 0 quando não há falhas e código 1 em falha individual, de inicialização ou de encerramento. Um resultado `failed` precisa ser investigado mesmo que o JSON tenha sido impresso normalmente.

## 9. Conferir persistência, dimensão e normalização

Execute a consulta somente leitura abaixo na raiz, no terminal que contém as variáveis exportadas. Ela carrega o `.env` sem imprimir a URL do banco e restringe o resultado à nota controlada.

```sh
node --input-type=commonjs <<'NODE'
const { Pool } = require('pg');
const { z } = require('zod');
const { loadRootEnv } = require('@nexus/shared/node');
loadRootEnv();

async function main() {
  const userId = z.uuid().parse(process.env.NEXUS_INGESTION_USER_ID);
  const file = z.string().min(1).parse(process.env.NEXUS_INGESTION_FILE);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const result = await pool.query(`
      SELECT d.id, d.status, d.error_message,
             COUNT(c.id)::int AS chunk_count,
             MIN(vector_dims(c.embedding)) AS min_dimensions,
             MAX(vector_dims(c.embedding)) AS max_dimensions,
             MAX(ABS(vector_norm(c.embedding) - 1)) AS max_norm_deviation
        FROM documents d
        LEFT JOIN document_chunks c ON c.document_id = d.id
       WHERE d.user_id = $1 AND d.r2_key = $2
       GROUP BY d.id
    `, [userId, `${userId}/${file}`]);
    console.table(result.rows);
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error('Falha na conferência; verifique banco e variáveis de teste.');
  process.exitCode = 1;
});
NODE
```

Espere uma linha com `status = indexed`, `error_message = null`, `chunk_count = 3`, dimensões mínima e máxima iguais a 768 e desvio máximo da norma próximo de zero. Use `max_norm_deviation <= 0.00001` como tolerância para a representação dos vetores no banco.

Se preferir explorar as tabelas visualmente, execute `npm run db:studio -w apps/api` e abra o endereço local impresso. A consulta acima já verifica o necessário, sem instalar outro cliente de banco.

## 10. Validar os endpoints autenticados

### Listar os documentos

```sh
curl --fail-with-body -sS "$NEXUS_API_URL/ingestion/documents" \
  -H "Authorization: Bearer $NEXUS_ADMIN_JWT" \
  --write-out '\nHTTP %{http_code}\n'
```

Espere HTTP 200. A nota deve aparecer com `status: "indexed"`, `chunkCount: 3` e `errorMessage: null`. A lista usa o usuário do JWT e vem ordenada por atualização decrescente.

### Sincronizar a nota pela API

O comando abaixo monta JSON a partir da variável do caminho, preservando espaços e evitando problemas de escape:

```sh
node -e 'process.stdout.write(JSON.stringify({relativePath: process.env.NEXUS_INGESTION_FILE, force: false}))' |
  curl --fail-with-body -sS -X POST "$NEXUS_API_URL/ingestion/sync-file" \
    -H "Authorization: Bearer $NEXUS_ADMIN_JWT" \
    -H 'Content-Type: application/json' \
    --data-binary @- \
    --write-out '\nHTTP %{http_code}\n'
```

Espere HTTP 200 e `skipped` se a nota continua igual. Para observar `indexed` nesse endpoint, edite um parágrafo, sincronize com R2 e repita o POST.

### Sincronizar um prefixo pela API

Esta opção executa a ingestão dos objetos listados no prefixo escolhido e pode gerar embeddings para todas as notas novas ou alteradas ali. Ajuste o prefixo ao seu caminho real:

```sh
export NEXUS_INGESTION_PREFIX='Notas - Project Nexus/profissional/projetos/nexus/'
node -e 'process.stdout.write(JSON.stringify({prefix: process.env.NEXUS_INGESTION_PREFIX, force: false}))' |
  curl --fail-with-body -sS -X POST "$NEXUS_API_URL/ingestion/sync-all" \
    -H "Authorization: Bearer $NEXUS_ADMIN_JWT" \
    -H 'Content-Type: application/json' \
    --data-binary @- \
    --write-out '\nHTTP %{http_code}\n'
```

A resposta agrega `totalFiles`, `indexed`, `skipped`, `ignored`, `failed` e `results`. Confira também o corpo: uma falha de arquivo pode aparecer em `results` com HTTP 200; falhas globais de infraestrutura retornam 503.

### Conferir autenticação e isolamento

Sem o cabeçalho de autenticação, a listagem deve retornar 401:

```sh
curl -sS -o /dev/null --write-out 'HTTP %{http_code}\n' \
  "$NEXUS_API_URL/ingestion/documents"
```

Para comprovar isolamento entre usuários, faça login com uma segunda conta Google de teste autorizada, obtenha seu próprio JWT e confirme seu UUID em `/auth/me`. Consulte `/ingestion/documents` com esse segundo JWT: a nota do primeiro usuário não deve aparecer. O teste mais completo usa uma nota própria em cada namespace e verifica as duas listagens.

O body de `sync-file` não seleciona o usuário; a identidade vem do JWT. Não use um campo `userId` no JSON para tentar simular outro usuário. Se não houver uma segunda identidade de teste disponível, registre essa parte do aceite como pendente.

## 11. Inspecionar uma geração real na Genkit Developer UI

Em um terceiro terminal:

```sh
cd /Users/diegoc/Development/nexus
npm run genkit:ui -w apps/api
```

Abra o endereço local impresso pelo comando, normalmente [http://localhost:4000](http://localhost:4000). A UI e o runtime precisam continuar rodando nesse terminal. As instruções gerais estão na [documentação oficial das ferramentas Genkit](https://genkit.dev/docs/js/devtools/).

1. Selecione o flow **`ingestDocument`**.
2. Preencha o input com seu UUID e seu caminho reais:

```json
{
  "userId": "<UUID real do usuário>",
  "relativePath": "Notas - Project Nexus/profissional/projetos/nexus/_spec04-ingestion.md",
  "force": false
}
```

3. Execute sem mudar a nota para obter um trace de `skipped` sem geração.
4. Altere somente o parágrafo da Seção B no Obsidian, sincronize com R2 e execute novamente pela UI.
5. Confira o resultado `indexed`, `reusedChunks: 2` e `embeddedChunks: 1`. Abra o trace e confira o input, a duração e a chamada de embedding. Quando exibidos no detalhe, os parâmetros de geração devem refletir `RETRIEVAL_DOCUMENT` e dimensão 768.
6. Guarde o identificador do trace e um resumo sanitizado do resultado. Um trace apenas de skip não comprova geração Gemini real.

Se precisar comprovar a força no trace, execute uma vez pela UI com `force: true`; isso gera novamente os três embeddings. Essa execução pode substituir a prova manual de força da etapa 8, evitando repetir o consumo desnecessariamente.

O script faz build antes de iniciar e carrega a aplicação compilada. Após mudanças no código-fonte, pare e reinicie `genkit:ui` para reconstruir a aplicação. A UI é uma ferramenta local de desenvolvimento; mantenha o runtime em loopback. Traces podem conter trechos de notas, portanto revise o conteúdo antes de compartilhar screenshots ou exportações.

## 12. Validar falha e recuperação sem perder os chunks

Use somente a nota controlada, depois de confirmar que ela está indexada com três chunks.

1. No frontmatter, substitua temporariamente `environment: profissional` por `environment: [quebrado`, deixando o YAML inválido.
2. Sincronize com R2 e execute a ingestão da nota.
3. Espere `action: "failed"` e código de saída 1 no CLI. Em `/ingestion/documents`, espere `status: "failed"`, uma mensagem de erro e `chunkCount: 3`.
4. A consulta da etapa 9 deve continuar mostrando os três chunks anteriores. Falhar a tentativa não deve apagar os vetores já indexados.
5. Restaure `environment: profissional`, sincronize e ingira novamente.
6. Espere `indexed`, `errorMessage: null` e três chunks. O status anterior `failed` impede o skip imediato, e os chunks antigos compatíveis podem ser reaproveitados.

O status HTTP 200 de uma tentativa de arquivo não garante que ela foi indexada: confira `action`. Na UI, também confira o resultado do flow, pois uma falha diagnosticada pode ser devolvida como `action: "failed"` sem lançar uma exceção no trace.

## 13. Validar exclusão do índice e cascade

Esta etapa é um teste controlado de manutenção. **Ela remove do PostgreSQL apenas o documento indicado e seus chunks; o objeto no R2 permanece.** Não há endpoint HTTP de exclusão nesta spec.

Confira novamente `NEXUS_INGESTION_USER_ID` e `NEXUS_INGESTION_FILE`. O exemplo limita a operação a um arquivo chamado `_spec04-ingestion.md`. Execute na raiz, após o build feito pelo CLI/UI:

```sh
node --input-type=commonjs --require reflect-metadata <<'NODE'
const { z } = require('zod');
const { loadRootEnv } = require('@nexus/shared/node');
const { NestFactory } = require('@nestjs/core');
loadRootEnv();
const { AppModule } = require('./apps/api/dist/app.module.js');
const { IngestionService } = require('./apps/api/dist/ingestion/ingestion.service.js');

async function main() {
  const userId = z.uuid().parse(process.env.NEXUS_INGESTION_USER_ID);
  const file = z.string().min(1).parse(process.env.NEXUS_INGESTION_FILE);
  if (file.split('/').at(-1) !== '_spec04-ingestion.md') {
    throw new Error('Selecione somente a nota controlada.');
  }
  const app = await NestFactory.createApplicationContext(AppModule, {
    abortOnError: false,
    logger: false,
  });
  try {
    const service = app.get(IngestionService);
    console.log('Primeira exclusão:', await service.deleteDocumentByKey(userId, file));
    console.log('Segunda exclusão:', await service.deleteDocumentByKey(userId, file));
  } finally {
    await app.close();
  }
}

main().catch(() => {
  console.error('Falha na exclusão controlada; confira o ambiente e as variáveis.');
  process.exitCode = 1;
});
NODE
```

Espere `{ deleted: true }` na primeira chamada e `{ deleted: false }` na segunda. Se a primeira já retornar `false`, confirme o usuário/caminho e a indexação antes de considerar o teste aprovado.

Confirme que o documento saiu de `/ingestion/documents` e que a consulta da etapa 9 não retorna linhas. Para comprovar o cascade diretamente, anote antes o `documentId` da nota e verifique em `document_chunks`, pelo Drizzle Studio, que não há linhas com esse `document_id` após a exclusão. Confirme também que o objeto continua no R2, via dashboard ou `/storage/objects`.

Por fim, repita o comando de ingestão da etapa 7 para restaurar o índice da nota. Como seus chunks foram apagados, a restauração gera os três embeddings novamente. Execute mais uma vez para confirmar `skipped`.

## 14. Sincronizar o cofre inteiro

Depois dos testes da nota controlada e da conferência de quota/custos:

```sh
npm run ingestion:run -w apps/api -- \
  --user-id "$NEXUS_INGESTION_USER_ID" \
  --all
```

Esse comando pode gerar embeddings para todas as notas novas ou modificadas do usuário dentro do escopo configurado. Ele processa os arquivos sequencialmente e não equivale a `--force`. O CLI aceita `--file` ou `--all`; o filtro `prefix` está disponível no endpoint HTTP da etapa 10.

Confira `failed: 0` e a consistência dos contadores:

```text
totalFiles = indexed + skipped + ignored + failed = results.length
```

Execute o mesmo comando novamente, sem alterações no R2. Todas as notas elegíveis já indexadas e inalteradas devem retornar `skipped`. Arquivos não Markdown, anexos e outros objetos fora do escopo podem retornar `ignored`; esses objetos não precisam se tornar `skipped`.

Uma falha individual não impede o processamento dos próximos arquivos, mas faz o CLI terminar com código 1. Uma falha global pode interromper a execução; se houver resultados parciais, o CLI pode imprimi-los com `completed: false`. Nesses casos, a sincronização completa ainda não foi aprovada.

## 15. Registrar as evidências e encerrar

Preencha as evidências reais em [validation.md](../specs/004-pipeline-ingestao-genkit/validation.md), incluindo data, cenário, contadores obtidos, status HTTP, conferência de dimensão/norma e identificadores dos traces. Redija caminhos e identidades de forma sanitizada se necessário.

### Checklist de aceite real

- [ ] Chave Gemini válida configurada somente no ambiente local.
- [ ] UUID autenticado corresponde ao namespace R2 utilizado.
- [ ] Nota controlada: primeira ingestão `indexed`, com três chunks gerados.
- [ ] Reexecução sem alterações: `skipped`, sem geração.
- [ ] Alteração em uma seção: dois chunks reaproveitados e um gerado.
- [ ] Alteração apenas em metadado extra: três reaproveitados, zero gerados.
- [ ] Força manual explícita comprovada, com regeneração dos três chunks.
- [ ] PostgreSQL: três chunks, dimensão 768 e norma próxima de 1.
- [ ] Endpoints autenticados respondem 200; requisição sem JWT responde 401.
- [ ] Isolamento comprovado com duas identidades reais de teste.
- [ ] Falha diagnosticada preserva os chunks e permite recuperação.
- [ ] Exclusão do índice remove os chunks por cascade e preserva o objeto R2.
- [ ] Nota restaurada no índice após o teste de exclusão.
- [ ] Genkit UI apresenta trace de geração real e trace de skip.
- [ ] Sincronização completa termina sem falhas; segunda execução pula notas inalteradas.
- [ ] Evidências consolidadas antes de concluir T048, T056, T057 e T063 em [tasks.md](../specs/004-pipeline-ingestao-genkit/tasks.md).

Configurar a chave, sozinho, não conclui os aceites. Marque tarefas como concluídas somente depois de executar e registrar os cenários correspondentes.

Ao terminar, encerre os processos da API e Genkit UI com `Ctrl+C` nos respectivos terminais. Remova o JWT da sessão de comandos:

```sh
unset NEXUS_ADMIN_JWT
```

## Problemas frequentes

| Sintoma                                     | O que conferir                                                                                                                           |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `Invalid environment configuration`         | Nome das variáveis indicadas, chave presente, dimensão 768 e configurações anteriores preservadas; reinicie processos após editar `.env` |
| `User unavailable`                          | UUID existente e ativo no PostgreSQL; use o UUID confirmado por `/auth/me`                                                               |
| Arquivo não encontrado no R2                | Prefixo UUID, pasta externa do cofre, caixa das letras, espaços e sincronização concluída                                                |
| `outside-vault-root`                        | `relativePath` precisa começar pela pasta exata configurada em `R2_VAULT_ROOT`, seguida de `/`                                           |
| `non-markdown-file`                         | Extensão Markdown e caminho fora de `_anexos/`; anexos são ignorados nesta spec                                                          |
| Google/Gemini retorna erro de autorização   | Projeto da chave, restrições, acesso ao modelo e configuração atual indicada na documentação de chaves                                   |
| Limite de uso/429                           | Confira quota do projeto e aguarde a janela indicada pelo provedor; reduzir lote não aumenta quota e pode aumentar o número de chamadas  |
| Endpoint retorna 401                        | JWT expirado/ausente, usuário inativo ou uso incorreto de token MCP; repita o login Google                                               |
| HTTP 200 com `action: failed`               | Consulte `reason` e o diagnóstico em `/ingestion/documents`; 200 indica que a tentativa foi respondida                                   |
| Esperava diff 2/1 e todos foram regenerados | Confira se usou força, alterou o título/hierarquia ou se os chunks anteriores estavam ausentes                                           |
| Genkit UI não mostra o flow                 | Confira inicialização do runtime, endereço impresso e build; pare e reinicie o comando após mudanças no código                           |

Os gates de código já passaram na implementação. Se você alterar código durante a validação, execute novamente build, testes e os gates pertinentes antes de encerrar o aceite.

Há uma pendência separada de revisão de dependências antes de publicação externa: a auditoria registrada na implementação apontou seis alertas altos transitivos na cadeia Genkit/telemetria. Consulte [o registro de auditoria](../specs/004-pipeline-ingestao-genkit/validation.md). Não aplique `npm audit fix --force` como parte deste roteiro: as correções propostas precisam ser avaliadas quanto à compatibilidade.
