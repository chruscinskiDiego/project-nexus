# Research — Storage R2 & Contrato de Notas

Data: 2026-12-02. Escopo: decisões para FR-001–FR-026. Pesquisa de integração R2 e parser realizada em paralelo conforme a skill, com consolidação contra o código local. Nenhum código da aplicação foi implementado ou teste real de R2 executado.

Remediação aprovada em 2026-12-02: constituição 1.2.0 formaliza escopo/caminhos da Spec 03 (C1/C2); a spec explicita a representação JSON de extras (I1), e o quickstart documenta comparação de sync pelos serviços compilados (U1). Não foram adicionados novos serviços, rotas ou dependências nesta correção documental.

## R-01 — Base existente e seleção da feature

**Decisão:** manter Node 24, npm 11, TypeScript 5.9.3 estrito, NestJS 11 e Zod 4.6.7 dos manifests. Usar `specs/003-storage-r2-notas`, branch real `feat/r2`. O campo `BRANCH` do setup é identificador lógico derivado de `feature.json`, não uma troca de branch.

**Razão:** `setup-plan.sh` e `common.sh` resolvem feature por estado explícito; o projeto já possui ConfigModule global, AuthModule exportando JwtAuthGuard, CurrentUser e configuração compartilhada. Não duplicar essas bases.

**Alternativas:** criar branch ou workspace novo não é necessário; mudar runner ou stack não atende ao escopo.

**Fontes locais:** `.specify/scripts/bash/common.sh`, `apps/api/package.json`, `apps/api/src/app.module.ts`, `apps/api/src/auth/auth.module.ts`, `packages/shared/src/env.schema.ts` e `packages/shared/src/node.ts`.

## R-02 — Cliente R2 e downloads

**Decisão:** AWS SDK v3 com endpoint explícito, região `auto`, credenciais R2 explícitas e `forcePathStyle: true`. Um provider cria o S3Client e permite substituição por fake nos testes. Consumir Body por `transformToString('utf-8')` ou `transformToByteArray`; corpo inesperadamente ausente é falha, corpo vazio é válido. Encerrar cliente no shutdown e no finally do CLI.

**Razão:** integração oficial do R2 e APIs de streaming do SDK; path style alinha a API ao guia do plugin, sem alegar que seja o único estilo suportado. O wrapper não envia ACL, RequestPayer ou opções AWS fora do escopo.

**Alternativas:** binding de Workers não se aplica ao servidor NestJS; credenciais AWS descobertas da máquina seriam ambíguas. Não adicionar upload multipart ou streaming público nesta entrega.

**Fontes:** [Cloudflare SDK v3](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/), [construtores AWS v3](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/migrate-client-constructors.html), [streaming S3](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/migrate-s3.html), [GetObject](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/s3/command/GetObjectCommand/), [compatibilidade S3/R2](https://developers.cloudflare.com/r2/api/s3/api/).

## R-03 — Paginação, ausência e integridade

**Decisão:** ListObjectsV2 sem Delimiter, Prefix invariavelmente iniciado pelo UUID e `/`; avançar NextContinuationToken mesmo quando todos os itens da página são filtrados. Resposta truncada sem token novo é erro. Somente ausência reconhecida de objeto vira NotFoundException/null; 403, rede, 5xx e NoSuchBucket são falhas operacionais. ETag permanece opaco; SHA-256 Nexus é calculado separadamente.

**Razão:** uma página não representa a listagem completa; HEAD pode retornar erro genérico. Configurar `requestChecksumCalculation: 'WHEN_REQUIRED'` e `responseChecksumValidation: 'WHEN_REQUIRED'` para evitar checksums opcionais de SDK que não componham o contrato de compatibilidade utilizado. Registrar versões efetivamente instaladas no lock e validar a combinação no smoke real.

**Alternativas:** não interpretar qualquer 404/erro como ausência nem usar ETag como hash local; não introduzir listagem limitada ou contingência silenciosa.

**Fontes:** [ListObjectsV2](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html), [HeadObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html), [checksums AWS](https://docs.aws.amazon.com/sdkref/latest/guide/feature-dataintegrity.html).

## R-04 — Chaves e inferência são responsabilidades diferentes

**Decisão:** concentrar normalização/validação de caminhos, inferência e filtros em `apps/api/src/storage/storage-key.ts`, reutilizado pelos serviços. UUID validado por Zod; rejeitar segmentos `..` antes do filtro de ocultos. Não usar path.resolve nem normalizar acentos nas chaves físicas. Contrato PathMetadata no shared admite environment null somente quando não há diretório; parser exige ambiente efetivo após aplicar frontmatter. Chave completa é aceita no parser local; I/O recebe usuário e caminho relativo.

**Razão:** mantém a assinatura pedida do parser e autorização explícita do I/O, sem criar um parser que obtenha arquivos por conta própria. Preserva chaves do cofre, inclusive acentos e espaços.

**Alternativas:** duplicar regras em controller/parser/storage causaria divergência; tratar nome de arquivo na raiz como ambiente produziria classificação incorreta. Prefixo relativo que começa por outro UUID continua dentro do usuário atual, nunca substitui o proprietário.

**Fonte:** regras expressas da spec e princípios I/III da constituição; decisão de organização do projeto.

## R-05 — YAML seguro e compatível com datas

**Decisão:** adicionar dependência direta `js-yaml` 4.3.2 (versão já encontrada no lock local) e tipos, além de gray-matter. Engine custom YAML usa load/dump com DEFAULT_SCHEMA. Validar abertura antes do parse: aceitar delimitador puro e rótulos yaml/yml; rejeitar demais linguagens. Sobrescrever engines javascript/json com rejeição e passar opções em toda chamada.

**Razão:** gray-matter inclui engine JavaScript com avaliação; apenas `language: 'yaml'` não bloqueia a detecção do rótulo na abertura. Sua mescla mantém engines padrão. js-yaml 4 com DEFAULT_SCHEMA mantém datas sem aspas como Date e não habilita tags JS. Sem opção, gray-matter também utiliza cache implícito.

**Alternativas:** CORE_SCHEMA manteria datas como strings, mas não reproduz o comportamento de engine descrito no pedido. Não forçar js-yaml 4 sobre a dependência interna 3 do gray-matter: safeLoad/safeDump antigos não são a API de v4. Não habilitar engines arbitrárias.

**Fontes:** [engines gray-matter](https://raw.githubusercontent.com/jonschlinkert/gray-matter/master/lib/engines.js), [detecção e cache](https://raw.githubusercontent.com/jonschlinkert/gray-matter/master/index.js), [defaults](https://raw.githubusercontent.com/jonschlinkert/gray-matter/master/lib/defaults.js), [js-yaml 4.3.2](https://raw.githubusercontent.com/nodeca/js-yaml/4.3.2/README.md).

## R-06 — Serialização, tipos e metadados livres

**Decisão:** conservar NoteFrontmatter como saída inferida e exportar NoteFrontmatterInput para entrada que aceita Date. Raiz YAML ausente/vazia vira `{}`; escalar ou array na raiz é inválido. Manter passthrough. Serializar com o overload de objeto `{ content: body.trim() + '\n' }`, dados validados e opções seguras fixas; dump com indentação 2, sem refs e sem skipInvalid. Não normalizar rawContent antes de SHA-256.

**Razão:** overload string do stringify pode interpretar novamente um corpo iniciado por `---`. O objeto preserva o corpo literal e é suportado nos tipos da biblioteca. Essa adaptação do exemplo da spec mantém o comportamento de preservação pretendido; não muda o contrato de saída.

**Alternativas:** não duplicar hashing em put/parser nem importar node:crypto no barrel compartilhado. Canonização de ordem de propriedades não é exigida; a mesma entrada mantém saída determinística.

**Fontes:** [stringify e overload](https://raw.githubusercontent.com/jonschlinkert/gray-matter/master/index.js), [tipos gray-matter](https://raw.githubusercontent.com/jonschlinkert/gray-matter/master/gray-matter.d.ts), [composição do resultado](https://raw.githubusercontent.com/jonschlinkert/gray-matter/master/lib/stringify.js), [Zod input/output](https://zod.dev/basics).

**Decisão de projeto para metadata, incorporada expressamente à spec:** preservar campos e estruturas compatíveis com JSON; Date extra válida vira ISO completo, enquanto `date` conhecido vira YYYY-MM-DD. Rejeitar ciclo, Date inválida, não finito, tipo incompatível ou undefined aninhado com caminho; copiar aliases não cíclicos. A mesma política antecede serialização, que omite apenas propriedades superiores com undefined como ausentes. A representação prepara JSONB futuro sem adicionar persistência. Passthrough conserva extras, mas não garante sua representação. [Objetos Zod](https://zod.dev/api?id=objects).

## R-07 — CLI independente e smoke sem sobrescrita

**Decisão:** StorageEnvSchema/parseStorageEnvironment no shared contendo somente campos R2. CLI carrega `.env` por loadRootEnv, valida args, cria serviços/client sem AppModule, AuthModule ou pool. HEAD inicial seguido de put com opção `createOnly: true` (IfNoneMatch `*`), em caminho reservado único e execução exclusiva por usuário. Incluir smokeRunId exclusivo no frontmatter livre.

**Razão:** HEAD isolado permite corrida; criação condicional protege arquivo preexistente. Marcar propriedade do objeto após confirmação; timeout exige tentativa de leitura e comparação do conteúdo/runId antes de eventual limpeza, nunca exclusão cega. Falha ou resultado ambíguo permanece saída não zero e diagnóstico de limpeza inconclusiva.

**Alternativas:** instanciar AppModule no CLI exigiria banco/login sem necessidade; caminho alternativo do pedido não exige segundo objeto. Não prometer limpeza garantida após interrupção abrupta ou upload ainda em trânsito.

**Fontes:** [operações condicionais R2](https://developers.cloudflare.com/r2/api/s3/conditional-operations/), [consistência R2](https://developers.cloudflare.com/r2/reference/consistency/).

**Decisão de download:** getSignedUrl com GetObjectCommand; TTL Nexus 60–86400/default 900, embora R2 suporte faixa maior. No smoke, efetuar GET da URL antes de excluir e comparar hash, comprovando download; não registrar URL completa nos logs habituais. [Presigned URLs R2](https://developers.cloudflare.com/r2/api/s3/presigned-urls/).

## R-08 — Testes e compatibilidade com a base

**Decisão:** manter node:test. Compilar `.spec.ts` colocalizado pelo tsconfig.test e acrescentar `dist-test/src/storage/*.spec.js` ao script test:unit. Excluir `src/**/*.spec.ts` apenas do tsconfig.build de produção. Usar fake de S3/presigner e HTTP com JwtAuthGuard real; integração com banco exige só PostgreSQL de teste. Adicionar fixtures R2 sintéticas a todas as inicializações/validações de EnvSchema existentes, preservando schemas de seed e banco reduzidos.

**Razão:** hoje o runner executa somente dist-test/test/unit/*.test.js; só criar `.spec.ts` não o exercitaria. Adicionar R2 obrigatório ao schema completo afeta fixtures de auth, testes de configuração e o script de validação da fundação. Atualização é compatibilidade da nova configuração, sem reabrir escopo anterior.

**Alternativas:** não introduzir Jest, não criar wrapper que importe a mesma suite, não exigir rede R2 em testes automáticos anteriores.

**Fontes:** package.json e tsconfigs da API, `test/support/auth-fixtures.ts`, `scripts/validate-foundation.mjs`; [runner Node 24](https://nodejs.org/docs/latest-v24.x/api/test.html).

## R-09 — Remotely Save e guia operacional

**Decisão:** Remote Base Directory igual ao UUID, endpoint R2 explícito, região `auto`, path style e nomes/corpos remotos em claro (criptografia ponta a ponta do plugin desativada neste contrato). A opção de criptografia altera representação remota e impediria inferência/leitura direta. Registrar versão do plugin e validar arquivos reais no sync inicial.

**Razão:** o código do plugin adiciona/remove remotePrefix na fronteira remota e oferece forcePathStyle. A documentação de R2 do plugin mostra também us-east-1 como suficiente; manter auto conforme pedido e integração R2. Não atribuir isolamento de credenciais ao diretório base.

**Alternativas:** não criar diretório UUID no cofre local nem permitir cifragem sem desenvolver contrato de descriptografia, que está fora do escopo. Falha de conectividade do plugin deve ser verificada contra a versão e o diagnóstico de objetos, não tratada como prova de bucket vazio.

**Fontes:** [implementação S3 do plugin](https://raw.githubusercontent.com/remotely-save/remotely-save/master/src/fsS3.ts), [configurações](https://raw.githubusercontent.com/remotely-save/remotely-save/master/src/settings.ts), [criptografia](https://raw.githubusercontent.com/remotely-save/remotely-save/master/docs/encryption/README.md), [guia R2 do plugin](https://github.com/remotely-save/remotely-save/blob/master/docs/remote_services/s3_cloudflare_r2/README.md).

## Resultado da fase 0

Questões de desenho resolvidas e alinhadas à emenda constitucional 1.2.0; o PASS inicial de escopo/caminhos sob 1.1.0 foi corrigido por conciliação formal. Dependências e versões novas serão fixadas no lock durante implementação; credenciais, execução real e sync manual são pré-requisitos operacionais, não decisões pendentes de planejamento.
