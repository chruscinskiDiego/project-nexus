# Quickstart de validação: Spec 04 — Pipeline de Ingestão

**Status**: Spec 004 encerrada, 63/63 tarefas concluídas. Builds, 102 testes unitários, 22 integrações, lint e formatação aprovados na implementação local. O operador forneceu logs reais de ingestão individual, skip, reindexação e diff incremental com três chunks (dois reaproveitados e um gerado após edição), e confirmou os aceites restantes. Consulte validation.md para distinguir as evidências executadas pelo agente, os logs recebidos e a confirmação manual do operador. Este roteiro permanece como referência para repetir os testes.

Contratos: [HTTP](contracts/ingestion.openapi.json), [serviço e schemas](contracts/ingestion-service.md), [CLI/UI](contracts/ingestion.cli.md). Estados e atomicidade: [data-model.md](data-model.md).

## 1. Pré-requisitos

Executar comandos na raiz do repositório, com Node24/npm11, Docker/PostgreSQL17+pgvector e a base das Specs01–03. Usar usuário de teste existente/ativo, bucket R2 e notas de teste sincronizadas por Obsidian/Remotely Save. Não copiar `.env.example` sobre `.env` existente; incorporar somente novas variáveis.

A configuração completa de auth/banco/storage continua necessária ao AppModule. CLI de ingestão e Developer UI carregam esse contexto completo. Storage smoke, seed e migrations mantêm schemas reduzidos e não devem passar a exigir Gemini.

```dotenv
GEMINI_API_KEY=your-gemini-api-key
EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIMENSIONS=768
INGESTION_MAX_CHUNK_TOKENS=512
INGESTION_EMBEDDING_BATCH_SIZE=50
```

Manter `R2_VAULT_ROOT` já configurada quando aplicável; neste ambiente a convenção aprovada usa `Notas - Project Nexus`. Chave real do Gemini fica apenas no ambiente; não incluí-la nas evidências. Os testes locais usam valores sintéticos, sem rede externa.

## 2. Dependências, builds e testes locais

Durante a implementação, fixar as versões pesquisadas:

```sh
npm install --save-exact genkit@1.44.0 @genkit-ai/google-genai@1.44.0 -w apps/api
npm install --save-dev --save-exact genkit-cli@1.46.0 -w apps/api
npm install --save-exact zod-genkit@npm:zod@3.25.76 -w packages/shared
npm install
npm run build -w packages/shared
npm run build -w apps/api
npm run test:unit -w apps/api
```

Não executar os comandos de instalação como parte da fase documental. Após implementação, esperado: código0, sem warnings de tipagem, versões registradas no lock e execução efetiva de testes ai/ingestion, além das suítes anteriores. O alias resolve incompatibilidade TS2589 do subpath zod/v3 com Genkit; os schemas antigos permanecem Zod4.

Os unitários devem demonstrar hierarquia/cercas/parágrafos/hash, retorno real do SDK adaptado, batch/order/finalidades/L2 e respostas inválidas, skip/diff/força/ignorado/vazio/falha. A prova Genkit usa biblioteca real com handler fake para validar tipos/reflection, sem Gemini. Provas de processo devem cobrir bootstrap compilado e sinais, preservando listeners anteriores.

```sh
docker compose up -d
npm run db:migrate -w apps/api
npm run test:integration -w apps/api
```

Esperado: banco temporário criado/migrado/limpo pelo helper existente; rede S3/Gemini fake, guardJWT real. Provar rollback após DELETE, concorrência de criação/atualização, conservação de conteúdo na falha, diagnóstico de nota nova, retomada, cascade e isolamento entre dois usuários. Não gerar migration para esta spec.

## 3. Preparar nota de aceite e identidade

Obter o UUID do usuário de teste pelas ferramentas existentes ou por `/auth/me`. O token do seed é MCP e não autentica rotas administrativas. Definir somente valores de teste:

```sh
export NEXUS_INGESTION_USER_ID='<USER_UUID>'
export NEXUS_INGESTION_FILE='Notas - Project Nexus/profissional/projetos/nexus/_spec04-ingestion.md'
```

Se `R2_VAULT_ROOT` estiver vazia, usar `profissional/projetos/nexus/_spec04-ingestion.md`. Respeitar caixa/nome físicos do cofre, incluindo espaços; não prefixar UUID nesse argumento nem adicionar raiz novamente.

Criar uma nota nova no cofre de teste, sem sobrescrever arquivo existente, e sincronizá-la ao R2. Para garantir exatamente três trechos, usar conteúdo curto:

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

Não colocar introdução ou H1 extra fora dessas três seções. Consultar `/storage/objects` para confirmar chave física sob UUID antes de testar a ingestão. O título explícito mantém o contexto estável durante a edição de apenas um parágrafo.

## 4. Ingestão real individual, skip, diff e força

```sh
npm run ingestion:run -w apps/api -- --user-id "$NEXUS_INGESTION_USER_ID" --file "$NEXUS_INGESTION_FILE"
npm run ingestion:run -w apps/api -- --user-id "$NEXUS_INGESTION_USER_ID" --file "$NEXUS_INGESTION_FILE"
```

Primeira execução: indexed, totalChunks3/reused0/embedded3; segunda: skipped/content_hash_unchanged, total3/reused0/embedded0, zero geração. Ambas terminam com código0 e fecham o pool. O pre-script recompila a aplicação; o CLI usa o grafo dist com metadata Nest, não classes transformadas pelo tsx.

Editar somente o parágrafo da seção B no Obsidian e sincronizar ao R2, mantendo título/cabeçalhos e demais parágrafos. Reexecutar:

```sh
npm run ingestion:run -w apps/api -- --user-id "$NEXUS_INGESTION_USER_ID" --file "$NEXUS_INGESTION_FILE"
npm run ingestion:run -w apps/api -- --user-id "$NEXUS_INGESTION_USER_ID" --file "$NEXUS_INGESTION_FILE" --force
```

Esperado: primeira retorna indexed/total3/reused2/embedded1; força retorna indexed/total3/reused0/embedded3. O ID do documento permanece o mesmo. Depois, alterar somente metadata livre, mantendo título/corpo: atualização indexed com reused3/embedded0. Não atribuir os zeros do skip a reaproveitamento de uma reconstrução que não ocorreu.

## 5. Sincronizar o conjunto completo

```sh
npm run ingestion:run -w apps/api -- --user-id "$NEXUS_INGESTION_USER_ID" --all
npm run ingestion:run -w apps/api -- --user-id "$NEXUS_INGESTION_USER_ID" --all
```

Na primeira execução, notas válidas novas/alteradas são indexed e as já idênticas skipped. Na repetição, 100% das notas previamente indexed e inalteradas são skipped, com zero geração. Anexos e arquivos não Markdown continuam ignored em ambas; não esperar skipped para esses objetos. Ocultos/temporários já omitidos pelo storage não entram nos totais.

Verificar `totalFiles=results.length=indexed+skipped+ignored+failed`. Nota inválida de teste deve produzir failed sem impedir os próximos arquivos; arquivos próprios fora da raiz organizadora são ignored/outside-vault-root. Falha global de listagem não é sucesso vazio. Código1 indica falha individual/global, argumentos ou encerramento; preservar os resultados disponíveis para diagnóstico.

## 6. Conferir persistência e vetores sem imprimir credenciais

Após implementação, o trecho abaixo é somente consulta de verificação; não recria o serviço nem altera dados:

```sh
node --input-type=commonjs <<'NODE'
const { Pool } = require('pg');
const { loadRootEnv } = require('@nexus/shared/node');
const { z } = require('zod');
loadRootEnv();
const userId = z.uuid().parse(process.env.NEXUS_INGESTION_USER_ID);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
(async () => {
  try {
    const { rows } = await pool.query(`
      SELECT d.id, d.r2_key, d.status, count(c.id)::int AS chunk_count,
             min(vector_dims(c.embedding)) AS min_dimensions,
             max(vector_dims(c.embedding)) AS max_dimensions,
             max(abs(vector_norm(c.embedding) - 1)) AS max_norm_deviation
      FROM documents d LEFT JOIN document_chunks c ON c.document_id = d.id
      WHERE d.user_id = $1 GROUP BY d.id ORDER BY d.updated_at DESC
    `, [userId]);
    console.table(rows);
  } finally {
    await pool.end();
  }
})().catch(() => { console.error('Persistence verification failed'); process.exitCode = 1; });
NODE
```

Esperado para cada documento indexed não vazio: dimensões mínima/máxima768 e desvio máximo de norma ≤0.00001; nota de três seções tem chunk_count3. Notas vazias têm zero e agregados de vetor null. As funções de inspeção são documentadas pelo [pgvector](https://github.com/pgvector/pgvector#vector-functions). Não confundir norma próxima de1 com prova de finalidade/modelo: esta última está nos testes/traces.

## 7. HTTP autenticado e isolamento

Iniciar API em outro terminal:

```sh
npm run start:dev -w apps/api
```

Obter JWT administrativo por `/auth/google` e conferir usuário com `/auth/me`. Usar Bearer JWT, sem cookie de handshake ou token MCP:

```sh
export NEXUS_ADMIN_JWT='<JWT_ADMINISTRATIVO>'
curl --fail-with-body -sS 'http://localhost:3000/auth/me' -H "Authorization: Bearer $NEXUS_ADMIN_JWT"
curl --fail-with-body -sS 'http://localhost:3000/ingestion/documents' -H "Authorization: Bearer $NEXUS_ADMIN_JWT"
node -e 'process.stdout.write(JSON.stringify({relativePath:process.env.NEXUS_INGESTION_FILE,force:false}))' | \
  curl --fail-with-body -sS -X POST 'http://localhost:3000/ingestion/sync-file' \
    -H "Authorization: Bearer $NEXUS_ADMIN_JWT" -H 'Content-Type: application/json' --data-binary @-
curl --fail-with-body -sS -X POST 'http://localhost:3000/ingestion/sync-all' \
  -H "Authorization: Bearer $NEXUS_ADMIN_JWT" -H 'Content-Type: application/json' \
  --data '{"prefix":"Notas - Project Nexus/profissional","force":false}'
```

Ajustar prefixo se a raiz configurada for outra/vazia. Esperado200 nos três endpoints e Cache-Control no-store. Lista inclui pending/failed/indexed, contagem correta inclusive zero, datas ISO e ordem por atualização decrescente. Resultado individual failed diagnosticado também é200; cliente deve ler action.

```sh
curl -i 'http://localhost:3000/ingestion/documents'
curl -i -X POST 'http://localhost:3000/ingestion/sync-file' \
  -H "Authorization: Bearer $NEXUS_ADMIN_JWT" -H 'Content-Type: application/json' \
  --data '{"relativePath":"../nota.md"}'
curl -i -X POST 'http://localhost:3000/ingestion/sync-file' \
  -H "Authorization: Bearer $NEXUS_ADMIN_JWT" -H 'Content-Type: application/json' \
  --data '{"relativePath":"profissional/nota.md","force":"true"}'
```

Esperado401 na primeira e400 nas duas seguintes, sem I/O externo. Repetir todas as rotas com token MCP, expirado e usuário inativo deve retornar401. Usar segunda sessão ativa para confirmar que listagem e sincronização só operam sobre seu UUID. Campo userId no body é removido e nunca muda CurrentUser. A suite automática comprova que chaves/prefixos não autorizam consulta fora do proprietário e que erro global gera503 sanitizado.

## 8. Falhas, recuperação e exclusão

Usar a suite de integração com IA/S3 fake para falha de rede, vetor inválido, erro de persistência após DELETE e sinais/encerramento; não revogar credenciais reais para provocar cenários artificiais.

Para comprovação real de recuperação, uma nota nova de teste com frontmatter inválido deve aparecer failed com erro seguro e zero trechos. Corrigir e sincronizar novamente: indexed e erro nulo. Em nota existente, registrar hashes/conteúdo dos trechos, provocar frontmatter inválido no cofre de teste e ingerir; status failed e chunks anteriores permanecem. Depois corrigir e confirmar retomada. Remover o erro também no R2; não deixar a fixture inválida em --all final.

A exclusão é interna, sem endpoint novo. Após a implementação, o procedimento abaixo exclui somente o documento da nota de aceite e seus chunks; o arquivo R2 permanece e pode ser reindexado:

```sh
node --input-type=commonjs --require reflect-metadata <<'NODE'
const { loadRootEnv } = require('@nexus/shared/node');
loadRootEnv();
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('./apps/api/dist/app.module.js');
const { IngestionService } = require('./apps/api/dist/ingestion/ingestion.service.js');
let app;
(async () => {
  try {
    const file = process.env.NEXUS_INGESTION_FILE;
    if (!file || !file.endsWith('/_spec04-ingestion.md')) throw new Error('Test note required');
    app = await NestFactory.createApplicationContext(AppModule, { abortOnError: false, logger: false });
    const service = app.get(IngestionService);
    console.log(await service.deleteDocumentByKey(process.env.NEXUS_INGESTION_USER_ID, file));
    console.log(await service.deleteDocumentByKey(process.env.NEXUS_INGESTION_USER_ID, file));
  } finally {
    if (app) await app.close();
  }
})().catch(() => { console.error('Deletion verification failed'); process.exitCode = 1; });
NODE
```

Esperado deleted=true e depois false; a consulta anterior já não mostra esse documento e nenhum chunk permanece, conforme teste cascade em banco real. Confirmar que o objeto ainda aparece no storage. Não executar sobre nota pessoal existente fora do caminho de aceite.

## 9. Traces locais

```sh
npm run genkit:ui -w apps/api
```

Abrir a URL local informada e localizar `ingestDocument`; usar UUID de teste/caminho físico/force na entrada. Conferir resultado, duração e chamadas de embedding, repetindo ingestão normal sem edição para observar ausência de geração. Isso executa o flow real e pode gerar custo externo conforme entrada; fakes são usados na prova automatizada.

Manter reflexão em loopback; não mudar configuração da API para expor o depurador. Após mudar fontes de serviços, encerrar e reiniciar o comando, cujo pre-script recompila. Ctrl+C/SIGTERM devem fechar recursos; os testes de processo precisam demonstrar que o hook de fechamento termina antes da saída.

## 10. Gates e evidências

```sh
npm run lint:fix && npm run format
npm run lint && npm run format:check
```

Esperado código0, zero erros/warnings, usando configurações da raiz. Builds e testes devem ser repetidos após mudanças funcionais necessárias; autofix sozinho não é aceite. Não ocultar fontes com novas exclusões. Como `specs/` está excluído de lint/format, a revisão dos artefatos e referências é uma verificação separada.

| Evidência a registrar na implementação | Resultado necessário |
| --- | --- |
| Instalação/builds e suítes anteriores+novas | Código0 e novos testes efetivamente executados. |
| CLI individual/lote/force e códigos de erro | JSON final coerente, recursos fechados. |
| Repetição e edição de um parágrafo | Zero geração em inalterados; duas reutilizações e uma geração no caso de três seções. |
| Persistência/normalização | Status e contagem corretos, 768 dimensões e norma dentro da tolerância. |
| Falha/rollback/retomada/cascade/concorrência | Zero conjunto parcial; diagnóstico e isolamento corretos. |
| HTTP com duas identidades |200/400/401/503 conforme contrato e zero dados alheios. |
| Flow/reflection/lifecycle | Schema compatível, trace local, sinais encerram após fechamento. |
| Lint/formatação finais | Ambos código0, sem warnings nem configurações divergentes. |

Registrar comandos, códigos e resumos seguros em evidência da implementação, sem JWT/chaves/conteúdo pessoal. Enquanto depender de ambiente externo ou não houver execução comprovada, marcar o aceite correspondente pendente.
