# Validação — Spec 003

Início: 2026-12-02. Conclusão: 2026-12-05. Branch: feat/r2. Constituição vigente: 1.3.0.

**Status final: aprovada, 56/56 tarefas concluídas.** Os registros por fase abaixo
preservam o histórico; a seção de aceite final consolida a situação atual.

Checklist de requisitos: 16/16 aprovada; arquivo e marcadores preservados.
Ignore files Git/Docker/Prettier e ignores ESLint verificados: dependências, builds,
logs, segredos e cobertura excluídos; .env.example versionável. Workspaces privados,
sem publicação npm; nenhum arquivo de ignore adicional necessário.

## Execução local

Implementação local aprovada. Resultados por fase abaixo, incluindo falhas esperadas
antes da implementação, regressões existentes e os comandos efetivamente executados.
A entrega completa foi aprovada após as verificações externas registradas neste relatório.

## Verificações externas

- Smoke R2 real: aprovado em 2026-12-05, saída 0 e remoção confirmada.
- Diagnóstico HTTP com R2 real: aprovado pelo operador e por execução isolada com dois usuários, guard real e R2 real em 2026-12-05.
- Sync Obsidian/Remotely Save: aprovado; três notas e um PNG sincronizados, comparados pelo procedimento da seção 6.1 e quatro matched=true, saída 0.

Nenhuma evidência fake substitui esses aceites. Nenhum documento/chunk será persistido.

### Verificação real em 2026-12-05

Remotely Save 0.5.25, cofre existente, pasta selecionada `Notas - Project Nexus/`.
O filtro persistido começava com U+02C6 (`ˆ`); a correção para U+005E (`^`) foi
orientada pela interface e o operador confirmou o sync. Backend configurado pelo
`.env`, sem exposição de credenciais.

T044: `npm run storage:smoke -w apps/api -- --user-id <UUID configurado no plugin>`
terminou com código 0. Confirmados HEAD ausente, upload, listagem, leitura, parsing,
hash, assinatura, download, DELETE e HEAD final ausente. Caminho reservado
`<UUID>/profissional/projetos/nexus/_smoke-test.md`; remoção confirmada pelo runner.
Versões locais: Node 24.16.0; SDK S3/presigner 3.1184.0.

Listagem somente leitura pelo R2StorageService encontrou dois objetos elegíveis sob
`<UUID>/Notas - Project Nexus/`, incluindo
`Pessoal/Projetos/Project Nexus/Intro.md`. A nota foi lida pelo getObjectBuffer e
comparada ao arquivo local: 7 bytes de cada lado, bytesMatch=true e hashMatch=true.
Nenhum conteúdo pessoal foi impresso ou registrado. A primeira tentativa do script
de diagnóstico tratou o Buffer como objeto; corrigido o consumidor, leitura e
comparação terminaram com saída 0, sem mudança no serviço.

Na primeira verificação, anterior à FR-027, a inferência dessa chave retornava environment=`notas---project-nexus`,
project=null e docType=note. É necessário reconhecer a pasta organizadora para obter
environment=`pessoal` e project=`project-nexus`, preservando a chave física. Naquele momento a
adaptação e os aceites externos ainda estavam pendentes. A implementação FR-027 e o
aceite final abaixo substituem esse estado histórico.

### Setup e fundação (T001–T012)

Dependências instaladas; sete avisos npm moderate registrados para revisão de dependências,
sem aplicar atualizações incompatíveis automaticamente. T005: build:test falhou como
esperado por exports ausentes antes da implementação de schemas. Schemas, caminhos,
hash, exemplos e fixtures foram então implementados. Configuração de auth/banco permanece
separada da configuração R2 do CLI.

### Fundação aprovada (T013)

Builds shared/API e compilação de testes aprovados; 7/7 testes direcionados de ambiente,
contrato e compatibilidade passaram. DocType existente foi consolidado como reexport do
schema inferido, reutilizando DOC_TYPES, sem alterar enum/schema de banco.

### Wrapper R2 (T014–T021)

Testes escritos antes dos serviços: build:test falhou por módulos ainda ausentes.
Implementados providers, validação por UUID, CRUD, paginação, assinatura e shutdown.

### US1 (T022)

6/6 testes direcionados de wrapper/provider passaram sem R2 real: isolamento,
paginação, assinatura, bytes e classificação de erros.

### US2 (T023–T029)

Testes criados antes dos módulos e inferência: build:test falhou por módulos/exports
ausentes. Após implementação, 17/17 testes direcionados passaram, incluindo contrato,
parser e engine segura.

### US3 (T030–T034)

Testes de serialização criados antes dos métodos: build:test falhou por métodos ausentes.
Após implementação, 19/19 testes parser/engine passaram. A serialização isola o dicionário
da cópia Object.assign interna do gray-matter para preservar chaves __proto__ próprias;
frontmatter vazio usa comentário YAML para preservar corpo literal iniciado por ---.

### US4 (T035–T042)

Testes HTTP/CLI criados primeiro; build:test falhou por entrypoint/helper ainda ausentes.
Controller usa guard real e CurrentUser; script valida somente R2 e exporta runner testável.
Readiness local: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME e
R2_ENDPOINT ainda ausentes/inválidos no .env; solicitada configuração e UUID de teste,
sem solicitar/registrar segredos no chat. Aceites reais continuam pendentes.

### US4 local (T043)

18/18 testes direcionados passaram: HTTP com banco isolado, JwtAuthGuard/JwtStrategy
reais e S3 fake; CLI com ciclo completo, falha em cada etapa, colisão, recuperação de
upload ambíguo e limpeza sem excluir outro run. API responde 200/400/401/503 conforme
contrato, usando somente identidade autenticada. O banco temporário foi removido.

### US5 guia/cofre preparado (T046–T047)

Guia criado em docs/obsidian-remotely-save.md com parâmetros, exemplos, diagnóstico e
referência ao comando de comparação real. Cofre de teste externo ao Git preparado em:
`/var/folders/10/l8t_knf547vbydbhdjnkcrzh0000gn/T/nexus-spec003-vault-np5zb0g6`. Manifesto:

- `profissional/projetos/nexus/arquitetura.md`: 60 bytes.
- `profissional/diario/2026/2026-12-02.md`: 80 bytes.
- `pessoal/estudos/nota.md`: 85 bytes.
- `_anexos/diagrama.png`: 68 bytes.

Ainda não foi aberto/sincronizado pelo plugin. T048/T049 continuam pendentes de ambiente.

## Revisão e gates finais locais (T050–T053)

Ambiente: Node 24.16.0, npm 11.13.0; SDK S3/presigner 3.1184.0, gray-matter 4.0.3,
js-yaml 4.3.2. Nenhuma migration, alteração de database/schema.ts ou antecipação de
Genkit, ferramentas MCP, webhooks/debounce ou frontend. Checklists não foram editadas.

| Comando/verificação | Resultado observado |
| --- | --- |
| npm install na raiz | Saída 0, lock atualizado/consistente. |
| npm run build -w packages/shared | Saída 0, sem erros/warnings de tipagem. |
| npm run build -w apps/api | Saída 0; specs excluídas da distribuição. |
| npm run test:unit -w apps/api | Suite completa: 66/66 passaram antes dos refinamentos finais. |
| npm run test:integration -w apps/api | Suite completa: 14/14 passaram, incluindo specs anteriores. |
| R2/CLI/HTTP após refinamentos | 24/24 direcionados passaram; inclui novo caso de data inválida, TTL null/string recusados e configuração CLI identificando campos. |
| Parser/CLI após completar casos de borda | 35/35 direcionados passaram; inclui project null limpando projeto inferido e falha da etapa serialize sem escrita. |
| npm run lint:fix && npm run format | Saída 0 após corrigir condição constante no loop; nenhuma regra/exclusão divergente criada. |
| npm run lint && npm run format:check | Saída 0 de ambos, zero erros/warnings de lint. |
| npm run storage:smoke com variáveis R2 vazias controladas | Saída 1 esperada; entrypoint tsx executado, lista somente nomes dos campos inválidos, sem rede. Não é smoke real positivo. |
| Quickstart seção 6.1 | Sintaxe node --check aprovada; factory/construtor compilados conferidos offline; 3 notas locais do cofre interpretadas com metadados/hash esperados. Comparação remota ainda pendente. |
| git diff --check | Sem erros de whitespace. |

Refinamentos funcionais de revisão: TTL null não usa default silencioso; datas inválidas
do provedor viram 503 sanitizado; CLI relata explicitamente confirmação de HEAD e lista
nomes dos campos de configuração. Reexecutados builds e os testes afetados após essas
mudanças. A correção do loop é estrutural, sem alterar paginação ou ordem de resultados.

npm audit reportou sete moderadas em ferramentas de desenvolvimento já utilizadas
(Nest CLI/Drizzle Kit e transitivas), nenhuma alta/crítica. As soluções sugeridas exigem
mudanças de versão major; não foi aplicado audit fix --force fora do escopo. Nenhuma das
novas dependências runtime de storage aparece nesse conjunto de avisos.

## Situação final dos aceites operacionais

| Tarefa | Estado e dependência concreta |
| --- | --- |
| T044 | Concluída em 2026-12-05: smoke real com saída 0, download e remoção confirmados. |
| T045 | Concluída: operador comprovou login Google e listagem real; execução adicional com dois usuários em banco isolado e R2 real confirmou 200/lista vazia/isolamento, 400 e 401. |
| T048 | Concluída: três notas e um PNG do sync real com quatro matched=true, tamanhos/bytes/hash/metadados aprovados, saída 0 na seção 6.1. |
| T049 | Concluída: plugin não sincroniza configuração e seleciona somente a pasta; nenhum oculto observado no sync inicial. R2 real controlado confirmou quatro ocultos/temporários/conflitos presentes fisicamente e ausentes da listagem elegível, preservando três notas e PNG. Origem controlada distinguida do sync do plugin. |
| T054 | Concluída: configuração de raiz e caixa física alinhadas no quickstart; último cenário externo executado conforme documentado, com saída 0. |
| T055 | Concluída: FR-001–FR-027 e SC-001–SC-009 consolidados, todos os gates e aceites exigidos comprovados. |

## Rastreabilidade de requisitos e resultados

| Requisitos | Implementação/evidência |
| --- | --- |
| FR-001–FR-008 | storage-key.ts, content-hash.ts, R2StorageService, providers; testes wrapper/provider, inclusive duas páginas e dois UUIDs. Conexão real e HTTP aprovados em T044/T045. |
| FR-009–FR-015 | note.schema.ts, inferMetadataFromKey, engine segura e parser; exemplos, aliases, precedência inclusive null, datas, títulos, JSON e protótipos cobertos. |
| FR-016–FR-018 | Hash único, serializeNoteYaml e helpers do parser; vetores SHA-256, CRLF, round-trip, campos livres e caminho diário cobertos. |
| FR-019–FR-020 | HTTP com guard real aprovado com S3 fake e também R2 real, dois usuários/DB isolado, 200/400/401/lista vazia/no-store/isolamento; falha 503 controlada permanece coberta pela suite fake. |
| FR-021–FR-022 | CLI e runner; sucesso fake, todas as etapas com falha, conflito, ambiguidades, limpeza, teardown e ausência de segredos testados. Smoke R2 real aprovado em T044. |
| FR-023 | Schema R2 compartilhado e reduzido, fachada API, .env.example, fixtures sintéticas; seed/banco e suites anteriores preservados. |
| FR-024 | Guia atualizado, pasta organizadora implementada e conjunto completo do sync real comparado com quatro confirmações de igualdade. |
| FR-025 | Instalação, builds, suites, lint, formatação e critérios externos aprovados. |
| FR-026 | Nenhuma migração/ingestão/MCP/eventos/web implementada nesta entrega. |
| FR-027 | Raiz lógica opcional validada por Zod, provider/CLI alinhados, geração de caminhos, fronteira exata, compatibilidade e duas notas reais com metadados/hash conferidos; T056 aprovado. |

| Resultado | Situação |
| --- | --- |
| SC-001 | Isolamento e traversal aprovados em HTTP com R2 real e dois usuários de teste em banco isolado. |
| SC-002 | Exemplos de inferência/precedência, títulos e ausência de frontmatter aprovados. |
| SC-003 | Round-trip de valores normalizados e rejeições JSON com caminhos aprovados. |
| SC-004 | Hash idêntico para mesmos bytes e diferente nos exemplos alterados; round-trip real aprovado no smoke e igualdade local/remota confirmada em uma nota sincronizada. |
| SC-005 | Paginação/filtros aprovados nos testes e no R2 real controlado; sync observado, sem ocultos na seleção local, mantendo PNG elegível. |
| SC-006 | Ciclo fake, segurança de limpeza e ciclo no bucket real aprovados. |
| SC-007 | Sync confirmado pelo operador e conjunto completo (três notas e PNG) comparado, com metadados corretos e saída 0. |
| SC-008 | Entradas inválidas, falhas externas simuladas, autenticação recusada e logs sanitizados aprovados. |
| SC-009 | Parser local, wrapper, HTTP e runner testáveis isoladamente; CLI sem AppModule/banco/auth. |

Resultado final em 2026-12-05: **56/56 tarefas completas**, incluindo T056/FR-027.
Smoke no bucket real executado e removido; notas e anexo do sync comparados somente
para leitura, com todos os aceites aprovados. Credenciais e UUID foram obtidos da configuração
local do operador, sem exposição de segredos ou alteração da configuração do plugin.

Fixture PNG revisada: stream IDAT descomprimido com sucesso e CRC de todos os chunks
validado/corrigido, preservando pixels e tamanho de 68 bytes; mudança apenas no cofre
temporário fora do Git. Ainda sem sync remoto.


## Fechamento técnico e pasta organizadora — 2026-12-05

Checklist de requisitos permanece 16/16, sem alteração de marcadores. Constituição
1.3.0 formaliza a pasta organizadora definida pelo responsável, preservando o prefixo
UUID e os princípios existentes. FR-027/T056 adicionam R2_VAULT_ROOT opcional, schema
Zod portátil, interpretação lógica sem renomear objetos e caminhos gerados sob a raiz.
O provider do parser e o CLI compartilham essa configuração; chamadas sem raiz continuam
compatíveis. O .env local foi atualizado somente nesse campo; nenhuma credencial foi
copiada para arquivos versionados. Os testes foram escritos antes da implementação;
build:test inicialmente falhou por construtor/métodos ausentes, conforme esperado.

O operador apresentou smoke real com saída 0, limpeza confirmada e duas consultas
HTTP bem-sucedidas via JWT do login Google. O JWT fornecido não foi reutilizado nem
persistido nos artefatos; as evidências registram somente resultados sanitizados.

### Novas verificações executadas

- Unitários completos: 72/72 após a adaptação inicial; caso adicional de fechamento
  do runner com raiz inválida incluído na execução final (resultado abaixo).
- Integração completa: 14/14 com banco isolado, incluindo regressões das Specs 01–02.
- Build shared/API: saída 0. lint:fix e format executados; lint e format:check aprovados.
- Smoke real com R2_VAULT_ROOT: saída 0, chave sob a pasta organizadora, inferência
  profissional/nexus/note/null, download assinado e DELETE/HEAD ausente confirmados.
- Diagnóstico adicional: `node --require reflect-metadata /tmp/nexus-spec003-real-acceptance.cjs`,
  saída 0; resultados sanitizados em `/tmp/nexus-spec003-real-results.json`. Usa AppModule
  compilado, servidor em porta efêmera, JWTs próprios transitórios e banco de teste
  removido ao final; o banco e as sessões do operador não foram alterados.
- HTTP + R2 reais: duas identidades, 200/lista vazia/no-store, parâmetro userId incapaz
  de trocar proprietário, 400 para traversal/query inválida, 401 para ausência, token
  inválido, MCP, expirado e usuário inativo. Google OAuth real comprovado pelo operador;
  essa execução adicional não simula um novo login Google.
- Duas notas reais novamente comparadas: Intro.md pessoal (7 bytes) e profissional
  (5 bytes), bytes/hash idênticos e metadados pessoal/project-nexus e
  profissional/bi-ticket-automation, respectivamente. Sem imprimir conteúdo pessoal.
- Em prefixo de outro UUID transitório, foram criados oito objetos condicionais:
  três notas, um PNG de 68 bytes e quatro ignorados (.trash, .obsidian, .tmp e .conflict).
  Listagem S3 bruta retornou oito; serviço e HTTP retornaram quatro. Conteúdo, SHA-256,
  data YAML, tags, campo livre e bytes binários aprovados. Todos os oito objetos foram
  removidos e cada HEAD confirmou ausência. Essa escrita controlada é teste de R2,
  não evidência de que o plugin enviou esses arquivos ocultos.
- O primeiro harness HTTP resolveu @nestjs/jwt pela raiz errada do monorepo. Corrigido
  o require para apps/api/package.json, a execução passou; bancos das tentativas foram
  removidos. Nenhuma falha da aplicação foi ocultada ou tratada como aceite.

### Histórico da última dependência externa — resolvida no aceite final

Foram preparados quatro arquivos novos e controlados na pasta selecionada do cofre,
sem sobrescrever conteúdo existente: Profissional/Projetos/nexus/arquitetura.md (60 B),
Profissional/diario/2026/2026-12-02.md (80 B), Pessoal/estudos/nota.md (85 B) e
_anexos/diagrama.png (68 B). Foi solicitada uma sincronização manual ao operador.
A execução do comando atualizado da seção 6.1 do quickstart, com a raiz completa do
cofre em NEXUS_SYNC_VAULT_PATH, ainda não encontrou a primeira fixture no R2. Essa falha
esperada não comprova o conjunto e mantém T048/T054/T055 pendentes até novo sync.

A pasta organizadora já está implementada. Os trechos anteriores deste relatório que
indicam esse ajuste como pendente descrevem o estado histórico anterior à FR-027.


Gates finais após o complemento: unitários 73/73, integração 14/14, build shared/API
saída 0; lint:fix, format, lint e format:check executados sem erros. O teste adicional
prova que uma raiz inválida falha antes de upload e ainda fecha as dependências do
runner. A alteração posterior às suites de integração afeta apenas essa inicialização
do runner, coberta pelos unitários; serviços HTTP/parser não foram alterados depois.
Nenhum hook de implementação está registrado (.specify/extensions.yml ausente).


Observação final do sync do operador: a listagem S3 bruta do prefixo selecionado
retornou dois objetos, nenhum classificado como ignorado. As quatro novas fixtures
preparadas localmente ainda não estavam presentes (0/4) nesse momento. O filtro real
controlado de oito objetos foi verificado separadamente, conforme descrito acima.
Essa distinção mantém as evidências de T049 sem atribuir uploads de ocultos ao plugin.


## Aceite final — 2026-12-05

Após o operador confirmar a nova sincronização, foi executado exatamente o código
Node documentado na seção 6.1 do quickstart, extraído para
`/tmp/nexus-spec003-sync-comparison.cjs`, com NEXUS_STORAGE_USER_ID correspondente ao
UUID do plugin e NEXUS_SYNC_VAULT_PATH apontando à raiz completa do cofre existente.
Comando de execução (UUID representado pela variável local, sem registrar credenciais):

```sh
NEXUS_STORAGE_USER_ID="$NEXUS_STORAGE_USER_ID" NEXUS_SYNC_VAULT_PATH=/Users/diegoc/Documents/Obsidian/diegoc node --input-type=commonjs --require reflect-metadata < /tmp/nexus-spec003-sync-comparison.cjs
```

Saída observada, código 0:

```json
{"relativePath":"Notas - Project Nexus/Profissional/Projetos/nexus/arquitetura.md","size":60,"matched":true}
{"relativePath":"Notas - Project Nexus/Profissional/diario/2026/2026-12-02.md","size":80,"matched":true}
{"relativePath":"Notas - Project Nexus/Pessoal/estudos/nota.md","size":85,"matched":true}
{"relativePath":"Notas - Project Nexus/_anexos/diagrama.png","size":68,"matched":true}
```

Mensagem final: `Sync validation passed: 3 notes and 1 binary attachment matched`.
O procedimento validou UUID/chaves/tamanhos, igualdade do conteúdo UTF-8 das notas,
SHA-256 dos bytes locais, metadados inferidos, data YAML, tags/campo extra e os bytes
originais do PNG. Remotely Save 0.5.25. Nenhuma escrita R2 ocorreu nessa comparação.
Os quatro arquivos de teste permanecem no cofre e no R2; nenhum arquivo pessoal foi
sobrescrito ou excluído. Os objetos temporários do smoke e do harness isolado foram
removidos e tiveram ausência confirmada nas respectivas execuções.

T048/T054/T055 encerradas com essas evidências. Builds shared/API, 73 unitários,
14 integrações, lint e formatação aprovados conforme comandos anteriores; somente
verificações documentais e os gates finais foram repetidos neste fechamento, pois
não houve nova alteração de código. Sem hooks de extensão configurados. Entrega
restrita à Spec 003, pronta para reutilização na Spec 004; sem ingestão antecipada,
migrations adicionais, ferramentas MCP, webhooks ou interface web.
