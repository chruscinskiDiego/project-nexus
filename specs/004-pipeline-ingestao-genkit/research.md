# Research: Spec 04 — Pipeline de Ingestão (Genkit)

**Date**: 2026-12-05
**Status**: Decisões de desenho resolvidas; sem esclarecimentos pendentes. Não representa instalação ou integração real concluída.

## Base e método

Pesquisa em três frentes solicitadas pela skill de planejamento: compatibilidade Genkit/Zod, persistência/DI e chunker/execução. Inspeção somente de fontes, manifests e testes do repositório; consulta a documentação primária e tarballs npm em diretório temporário. Não foram lidos segredos, alteradas dependências do projeto ou feitas chamadas ao Gemini/R2.

A branch Git real é `feat/r2`. `setup-plan.sh --json` retornou `BRANCH=004-pipeline-ingestao-genkit`: esse script deriva o identificador da pasta ativa, não troca de branch. Os demais caminhos resolvidos apontam para esta feature.

## R01 — Versões e formato real do SDK

**Decision:** adotar a linha `genkit@1.44.0` e `@genkit-ai/google-genai@1.44.0`, com `genkit-cli@1.46.0`, versões encontradas no registry durante a pesquisa. Fixar as versões diretas e registrar o lock na implementação. Manter Node 24, TypeScript 5.9 e CommonJS/Node16 existentes.

**Rationale:** o contrato externo do serviço é `number[][]`/`number[]`, mas o SDK retorna objetos. `ai.embedMany` retorna `EmbeddingBatch`, um array de objetos `{ embedding: number[] }`; extrair cada `.embedding`, preservando a ordem. `ai.embed` retorna `Embedding[]`; exigir exatamente um item e extrair `result[0].embedding`. Não tratar o objeto de resposta como vetor nem usar uma matriz com dimensão adicional inexistente.

**Alternatives considered:** SDK Google direto perde a instrumentação solicitada; tratar retorno do SDK como número é incompatível; atualizar todas as dependências existentes amplia escopo. A disponibilidade operacional do modelo será confirmada pelo aceite real.

**Sources:** [genkit 1.44.0](https://registry.npmjs.org/genkit/1.44.0), [google-genai 1.44.0](https://registry.npmjs.org/@genkit-ai%2fgoogle-genai/1.44.0), [genkit-cli 1.46.0](https://registry.npmjs.org/genkit-cli/1.46.0). Evidência primária nos pacotes `genkit/lib/genkit.d.ts`, `@genkit-ai/ai/lib/embedder.d.ts` e fonte do embedder do plugin.

## R02 — Zod compatível sem migração global

**Decision:** adicionar a dependência alias `"zod-genkit": "npm:zod@3.25.76"` em `packages/shared`; somente a nova família `packages/shared/src/schemas/ingestion.schema.ts` importa `z` de `zod-genkit`. Esses mesmos schemas são a fonte única para HTTP, CLI, resultados e `defineFlow`. Tipos são inferidos nessa família. Reutilizar `DOC_TYPES`/`DOCUMENT_STATUSES`, sem compor instâncias de schemas Zod 4 dentro de objetos Zod 3.

**Rationale:** Genkit/core 1.44 usa Zod 3 nas assinaturas do flow e na conversão do schema para reflection. O subpath `zod/v3` do pacote Zod 4 existe e funciona em runtime, mas a prova TypeScript estrita encontrou TS2589 ao compará-lo à distribuição Zod 3 do Genkit. O alias usa a mesma identidade/versão 3.25.76 esperada pelo SDK e eliminou essa expansão recursiva. A constituição exige centralização e validação Zod, sem determinar uma única versão de objetos em memória. Env/notas/tokens existentes continuam inalterados. `FlowConfig` não aceita uma substituição direta por `inputJsonSchema`/`outputJsonSchema`; adicionar essas propriedades não resolve o contrato.

**Alternatives considered:** migrar todo o shared para Zod 3 reabre contratos prévios; duplicar schemas no backend viola a centralização; conversão manual JSON Schema + transforms cria uma ponte desnecessária e arrisca validação/reflection divergentes; casts de compatibilidade esconderiam o erro de tipos. O alias adiciona uma versão de biblioteca, sem duplicar definições de schemas.

**Sources:** [Zod versioning](https://zod.dev/v4/versioning), [Genkit core 1.44.0](https://registry.npmjs.org/@genkit-ai%2fcore/1.44.0); `flow.d.ts`/`flow.js` do pacote e exports locais. Prova isolada em diretório temporário com TypeScript 5.9.3, strict/Node16: alias compilou com código 0 e flow fake executou e registrou schema, sem rede. Implementação deve repetir essa prova com os schemas finais e entrada inválida. Instalação normal inclui dependências opcionais do Genkit; não usar `--omit=optional` para essa validação.

## R03 — Modelo, finalidades, normalização e lotes

**Decision:** manter `googleAI.embedder('gemini-embedding-001')`, resolvido pelo plugin como `googleai/gemini-embedding-001`; opções `outputDimensionality: 768` e `taskType` documental ou de consulta. Validar cardinalidade, dimensão, componentes e norma antes de devolver os vetores; normalizar por L2. Tolerância de norma persistida: `1e-5`.

**Rationale:** o modelo textual solicitado continua documentado e a orientação do fornecedor exige normalização manual quando esse modelo gera dimensão reduzida. Não substituir automaticamente pelo modelo multimodal mais novo. [Gemini embeddings](https://aistudio.google.com/docs/embeddings#quality-for-smaller-dimensions).

O lote externo é sequencial entre grupos, limitado pela configuração. O plugin pesquisado usa `Promise.all` de chamadas `embedContent` por item: um `ai.embedMany` é lote lógico, não garantia de um único HTTP batch ou de ausência de rate limit. Falha de qualquer grupo impede publicar o documento; esta spec não acrescenta retry infinito, fila ou debounce. Entrada documental vazia não chama o SDK. Fonte: embedder do [plugin 1.44.0](https://registry.npmjs.org/@genkit-ai%2fgoogle-genai/1.44.0).

**Alternatives considered:** cortar localmente um vetor de dimensão inesperada esconde resposta inválida; usar finalidade de consulta para documentos compromete o contrato; paralelizar todos os grupos remove o limite de fan-out; trocar pelo Batch API altera o desenho pedido.

## R04 — Chunking determinístico sem AST/tokenizer adicional

**Decision:** dois scanners lineares sobre spans do texto original: primeiro identifica seções/cercas e hierarquia; segundo encontra fronteiras de parágrafos fora de cercas para seções longas. Preservar terminadores originais no interior dos spans, aparando somente extremidades dos conteúdos emitidos. Não normalizar `rawContent` nem alterar o hash da Spec 03.

**Rationale:** o parser existente já reconhece ATX com até três espaços, espaço/tab após os marcadores e fechamento ATX opcional, além de cercas da mesma família e comprimento suficiente. Reusar a semântica evita divergências de título. Níveis quatro ou superiores e Setext permanecem corpo. O índice ordinal não compõe o hash; CRLF e LF podem gerar hashes diferentes por serem conteúdos distintos.

**Alternatives considered:** split por `\n#` interpreta código como seção; split ingênuo por `\n\n` quebra código; corte por caracteres viola a spec; AST/tokenizador e overlap ampliam o contrato. Unidade indivisível maior que o limite fica inteira e pode causar recusa do fornecedor por seus limites próprios; nesse caso a ingestão falha e preserva a versão anterior, sem implementar corte silencioso local.

**Sources:** `apps/api/src/storage/note-parser.service.ts`, `storage-key.ts`, Spec 04 FR-004–FR-007. A implementação terá testes de equivalência de reconhecimento com o parser, sem mover o contrato de notas para a ingestão.

## R05 — Flow registrado uma vez, sem ciclo de DI

**Decision:** `createIngestDocumentFlow(ai, handler)` em `ingest-document.flow.ts` é factory funcional tipada. `IngestionService` define uma única instância, com callback para seu método privado de execução. `ingestFile` público chama o flow; controller, CLI e `syncAllForUser` chamam o serviço. Assim o handler nunca chama o próprio método público.

`IngestionModule` importa `AiModule`, `StorageModule` e `AuthModule`; exporta `IngestionService`. O banco é global. `AiModule` fornece singleton `GENKIT_AI` via factory com `ConfigService` e exporta singleton/`EmbeddingService`. `AppModule` importa o novo módulo. Não criar módulo global de IA nem provider duplicado de Genkit.

**Rationale:** mantém uma rota de execução observável e testável e evita circularidade entre flow e serviço. O runtime de depuração usa o mesmo contexto e resolve o serviço para assegurar registro.

**Alternatives considered:** serviço e flow injetando um ao outro exigiriam `forwardRef`; controller definindo flow por chamada duplicaria registro e divergiria do CLI.

**Sources:** `apps/api/src/app.module.ts`, `storage/storage.module.ts`, `database/database.module.ts`, `auth/auth.module.ts`.

## R06 — Publicação atômica e concorrência

**Decision:** gerar vetores fora da transação e publicar via `db.transaction`, isolamento `READ COMMITTED`. Primeira mutação: upsert do documento por `r2Key`, com `setWhere` pelo `userId` autorizado e `returning({ id })`; retorno vazio aborta. Em seguida DELETE dos trechos do ID e INSERT do conjunto completo, em grupos de até 100 na mesma transação.

**Rationale:** o upsert trava a linha do documento até o commit; a publicação concorrente da mesma chave aguarda antes de substituir os trechos. Isso cobre primeira criação e documento existente, sem lock distribuído. Mantém uma versão consistente, mas não promete processamento externo único nem ordenação pela versão mais recente do R2. Vetor inteiro é um parâmetro Drizzle, não 768 parâmetros individuais.

**Alternatives considered:** DELETE antes de obter lock permite conjuntos misturados em chamadas sobrepostas; transação ao redor de Gemini retém conexão/lock durante rede; aumentar isolamento ou criar fila nesta etapa não é necessário para atomicidade. Nada altera o schema ou cria migration.

**Sources:** [PostgreSQL 17 INSERT](https://www.postgresql.org/docs/17/sql-insert.html), [isolamento](https://www.postgresql.org/docs/17/transaction-iso.html), [locks](https://www.postgresql.org/docs/17/explicit-locking.html), [Drizzle insert/upsert](https://orm.drizzle.team/docs/insert), [transactions](https://orm.drizzle.team/docs/transactions), [limites PostgreSQL](https://www.postgresql.org/docs/17/limits.html). Tipos locais confirmam `setWhere`; a sessão node-postgres usa a mesma conexão e rollback antes de liberar.

O pool existente limita consultas a dois segundos. Grupos menores limitam payload, mas não garantem que uma operação HNSW/delete/espera de lock termine dentro desse prazo. Preservar os limites globais; timeout deve fazer rollback e produzir diagnóstico. Não inventar SLO de volume ou aumentar timeouts sem evidência.

## R07 — Chave única, diagnóstico e propriedade

**Decision:** adicionar método público mínimo `R2StorageService.buildKey(userId, relativePath)` que delega ao construtor privado já validado. Ingestão e exclusão usam esse método; parser continua responsável pela raiz lógica. Antes da leitura, validar identidade/caminho, filtrar elegibilidade e localizar documento por `userId` e `r2Key`.

Após falha/rollback, upsert diagnóstico separado: em conflito, altera somente status, erro e atualização, com guarda de proprietário; para novo registro preenche os campos obrigatórios com dados interpretados ou fallback exclusivamente diagnóstico definido na spec. Nunca substituir hash/metadados/chunks existentes ao registrar falha, inclusive se uma tentativa concorrente criou o registro. Erro de persistência do diagnóstico vira falha global sanitizada.

**Rationale:** parsing falho ainda precisa localizar a versão anterior. A chave é física; `R2_VAULT_ROOT` não é removida dela. Leituras de chunks são ancoradas em documento autorizado; DELETE por chave tem ambos os filtros e cascade existente.

**Alternatives considered:** reconstruir chaves por concatenação espalha validação; mapear erro de banco para resultado persistido fictício mascara a falha; `sync-all` não apaga documentos ausentes; não criar rota de exclusão nova.

**Sources:** `apps/api/src/storage/r2-storage.service.ts`, `storage-key.ts`, `note-parser.service.ts`, `database/schema.ts`.

## R08 — HTTP, testes e configuração compatíveis com a base

**Decision:** controller com `JwtAuthGuard`, `CurrentUser`, body `unknown` + schemas compartilhados e `@HttpCode(200)` nos dois POSTs; aplicar `Cache-Control: no-store`. Lista usa left join, count numérico e `updatedAt DESC`. Campos extras de identidade são removidos pelo schema, nunca autorizam acesso. Ingressos inválidos retornam 400; falhas individuais diagnosticadas retornam resultado 200; indisponibilidade global retorna 503 sanitizado.

**Rationale:** Nest retornaria 201 por padrão em POST. A estratégia JWT real usa Bearer administrativo e verifica usuário ativo; token seed/MCP não é credencial destas rotas.

Expandir o runner unitário para `dist-test/src/ai/*.spec.js` e `dist-test/src/ingestion/*.spec.js`, preservando padrões atuais. Acrescentar `GEMINI_API_KEY` sintética aos fixtures instalados antes de importar `AppModule` e override do provider de geração em testes HTTP. Não alterar os schemas reduzidos de storage, seed e banco para exigir Gemini.

**Alternatives considered:** apenas compilar `.spec.ts` não prova execução; mockar o guard não comprova isolamento; testes reais de rollback/conflito exigem banco PostgreSQL temporário, com S3/IA fake. Configurações globais ESLint/Prettier já cobrem os novos fontes; `specs/` está excluído, por isso QA documental é separado.

**Sources:** `auth/strategies/jwt.strategy.ts`, `storage/storage.controller.ts`, `test/support/auth-app.ts`, `auth-fixtures.ts`, `test-database.ts`, `apps/api/package.json`, configurações raiz.

## R09 — CLI com metadata Nest e recursos encerrados

**Decision:** preservar os comandos `tsx` exigidos, mas usar bootstraps finos que carregam ambiente e importam dinamicamente `dist/app.module.js` e o token `dist/ingestion/ingestion.service.js`, do mesmo grafo compilado. Usar caminhos absolutos convertidos por `pathToFileURL` e imports de tipos do fonte somente. Adicionar `preingestion:run` e `pregenkit:ui` executando `npm run build`.

**Rationale:** `tsx`/esbuild não emite `emitDecoratorMetadata`; importar diretamente o `AppModule` fonte perde a metadata necessária à DI inferida já existente. O Nest build TypeScript a preserva. Uma prova local isolada confirmou metadata no transpile TypeScript e ausência no esbuild, além da metadata no módulo R2 compilado existente. [Limitação do esbuild](https://esbuild.github.io/content-types/#features-that-need-a-type-system-are-not-supported), [tsx compiler limitations](https://tsx.hirok.io/typescript#compiler-limitations).

Carregar `reflect-metadata` antes das classes, `loadRootEnv` antes do import de AppModule, validar CLI e usuário existente antes de I/O externo, usar `abortOnError: false`, `app.close()` em `finally` e `process.exitCode`. Não usar saída forçada que pule shutdown.

**Alternatives considered:** adicionar `@Inject` em todo legado muda camadas anteriores; trocar para ts-node exige nova dependência e muda comandos; carregar classes `src` e `dist` simultaneamente usa tokens diferentes. A escolha compilada precisa de teste de processo que comprove DI e encerramento reais.

## R10 — Developer UI somente local

**Decision:** `genkit-dev.ts` mantém o contexto da aplicação sem `app.listen`; o CLI Genkit habilita reflection e UI locais. O flow recebe `userId` explícito para depuração por operador; as rotas HTTP continuam sob JWT. Sinais ficam sob responsabilidade do ciclo Nest e o lifecycle de IA chama `ai.stopServers()`. Para refletir mudanças dos serviços, encerrar e reiniciar `npm run genkit:ui`, que recompila pelo pre-script; não prometer hot reload de toda a árvore.

**Rationale:** a reflection executa ações registradas e não herda a autenticação HTTP; mantê-la em loopback atende à depuração isolada pedida. Não habilitar reflection pública na API nem introduzir novos endpoints de debug. [Genkit developer tools](https://genkit.dev/docs/js/devtools/).

**Alternatives considered:** expor reflection em rede amplia o controle de acesso; iniciar Express apenas para depurar é desnecessário; presumir que `tsx --watch` compila os serviços Nest ignora o bootstrap compilado escolhido.

## R11 — Encerramento sem saída prematura do SDK

**Decision:** concentrar todos os imports de valor de `genkit` e do plugin no provider assíncrono de IA; demais módulos usam apenas imports de tipos. O loader mantém promise memoizada por módulo para executar a coordenação somente no primeiro import. Antes desse import dinâmico, capturar listeners de SIGINT/SIGTERM. Após o import, verificar que existe exatamente um novo listener por sinal e que ambos são a mesma função de shutdown do SDK; remover somente essa referência. Qualquer formato inesperado falha a inicialização sem apagar listeners desconhecidos. Depois importar o plugin e criar o singleton.

**Rationale:** a versão 1.44 registra no import um handler que chama `process.exit(0)` após parar seus servidores; ele pode encerrar o processo antes de o Nest fechar o pool. Não há opção pública nessa versão para desligar esse handler. Uma prova de processo em diretório temporário confirmou a remoção seletiva, preservou um listener sentinela preexistente e executou `ai.stopServers()` com código 0. Outra prova com contexto Nest real enviou SIGINT e SIGTERM separadamente e confirmou o término do hook assíncrono antes da saída em ambos. O provider de lifecycle implementa `OnApplicationShutdown`; API e UI usam `enableShutdownHooks`, CLI fecha em `finally`.

**Alternatives considered:** `removeAllListeners` apagaria comportamento alheio; handlers concorrentes sem coordenação não garantem fechamento do banco; patches em `process.exit` ou dependência vendorizada são desnecessários. Essa fronteira é específica da versão fixada e exige teste de sinais em processo filho e revalidação antes de atualizar o SDK.

**Sources:** `genkit/lib/genkit.js` do [tarball 1.44.0](https://registry.npmjs.org/genkit/-/genkit-1.44.0.tgz); método público `stopServers` no tipo do SDK. O plugin importado depois não acrescentou listeners na prova. A função de referência de embedder fica em provider separado `GENKIT_EMBEDDER`, criado nesse mesmo arquivo após a inicialização; o serviço não importa o plugin como valor.

## Estado final da pesquisa

As escolhas acima resolvem os pontos de integração necessários à fase 1. Ajustes de compatibilidade mantêm os nomes, finalidades, fórmulas e comportamento pedidos; não alteram os contratos das Specs 01–03. Instalação, builds do projeto alterado, testes completos e aceites externos continuam pendentes da implementação, com comandos e resultados esperados em [quickstart.md](quickstart.md).
