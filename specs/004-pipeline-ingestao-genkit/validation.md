# Evidências de implementação — Spec 004

Início: 2026-12-06. Constituição 2.0.0; branch `feat/r2`.

**Status final: Spec 004 encerrada, 63/63 tarefas concluídas.** O fechamento combina verificações locais registradas, logs reais fornecidos pelo operador e confirmação explícita do operador para os aceites restantes. As fontes estão discriminadas abaixo; o agente não reexecutou os cenários externos neste fechamento.

## Base e gates

- T001: checklist requirements 16/16 PASS; nenhuma outra checklist; hooks ausentes.
- Node24.16.0/npm11.13.0. PostgreSQL local via pgvector/pgvector:pg17 saudável.
- Ignore files existentes cobrem dependências/builds/env/logs; ESLint/Prettier centralizados. Workspaces privados: publicação/npmignore não se aplica.
- Alterações anteriores preservadas: constituição e artefatos da Spec004.
- Ambiente tem configuração R2/banco/auth; GEMINI_API_KEY ausente no início (somente presença conferida, valores não expostos). Aceites reais dependem de chave válida; pedido assíncrono enviado ao operador.

## Evidências locais

Fases locais concluídas e detalhadas abaixo; aceites externos separados.

## Aceites externos

T048/T056/T057 encerradas com os logs reais recebidos e a confirmação final do operador, detalhados abaixo. Os testes automáticos com R2/Gemini fake permanecem identificados separadamente.

### Setup/fundação

T002–T012 implementados: dependências fixadas, fixtures sintéticas, contratos/shared, cinco variáveis, loader/lifecycle e construção pública de chave. Vermelho funcional observado: ingestion-environment.test falhou porque chave ausente ainda era aceita antes da implementação. Teste de ABI falhou inicialmente por provider ainda inexistente. Instalação reportou avisos de depreciação/auditoria transitivos; nenhum npm audit fix --force aplicado. Gate T013 em validação.

T013 PASS: npm run build -w apps/api (prebuild shared) e npm run test:unit -w apps/api, 81/81 testes, código0. Includes schemas reais Genkit, loader e subprocessos SIGINT/SIGTERM aguardando hook assíncrono; configuração e storage anteriores preservados. Log local /tmp/nexus-spec04-foundation-tests.log.

T014–T025 PASS: 90/90 unitários, inclusão efetiva de ai/ingestion .spec, e teste PostgreSQL temporário1/1. Prova de documento com3 chunks, metadados, dimensões768/norma e atualização vazia com mesmoID. Vermelho inicial do chunker antes do fonte foi registrado; suites verdes após implementação. Logs /tmp/nexus-spec04-us1-tests.log e /tmp/nexus-spec04-us1-pg.log.

T026–T031 PASS: vermelho funcional demonstrou indexed em vez de skipped antes do diff. Após implementação, 92/92 unitários e2/2 PostgreSQL. Skip sem geração/mutação, diff2/1, metadata3/0, força explícita no input do trace e isolamento dos vetores entre usuários aprovados. Logs /tmp/nexus-spec04-us2-*.log.

T032–T038 PASS: 94/94 unitários e5/5 PostgreSQL. Provas de diagnóstico novo, data textual inválida (entre aspas para evitar coerção YAML), rollback real via trigger após DELETE e concorrência em criação/atualização; colisão de propriedade preserva registro estrangeiro. SDK de geração fake; banco real temporário. Logs /tmp/nexus-spec04-us3-*.log.

T039–T047 PASS: 95/95 unitários e7/7 PostgreSQL/HTTP. JWT guard real (401 para MCP/expirado/inativo/ausente), identidade de body ignorada, POST200, no-store, paginação R2 fake em2 páginas, failed individual200/global503 e cascade próprios. T048 real aguarda Gemini; sessão de teste pode ser criada com credencial administrativa do ambiente, sem registrar tokens.

T049–T055 PASS: 98/98 unitários e1/1 integração CLI/processo. CLI tsx importa classesdist com metadata, valida usuário de PostgreSQL real temporário, ignora nãoMarkdown sem I/O externo, rejeita usuário inexistente e encerra. Runtime Genkit real com perfil sintético levantou reflection127.0.0.1, executou ingestDocument ignored e gerou header traceID, encerrando porSIGTERM. Isso não é aceite de geração Gemini real. Logs /tmp/nexus-spec04-us5-*.log.

## Revisão de integração

T058: revisados escopo, guardas, hashes, transação, tipos e imports. Ajustes funcionais: mensagens de falha agora identificam lookup/leitura/chunking/diff separadamente; fallback diagnóstico recusa ano0000 sem alterar o parser. Ajustes de teste: fixture sem alias de this e sincronização da porta de reflection com retry local. Diretórios .genkit gerados são ignorados em Git/Docker/ESLint/Prettier para evitar publicar caches/traces privados; fontes autorais continuam cobertos.

Auditoria de dependências (npm audit --omit=dev):63 alertas, sendo6 high e57 moderate, sem critical. A cadeia Genkit1.44.0/Zod3/telemetria fixada no plano ainda possui avisos transitivos; o npm propõe mudanças incompatíveis (inclusive downgrade Genkit0.5.17 e migração Zod4). Nenhum audit fix --force aplicado por quebrar a compatibilidade pesquisada. Esse risco permanece explícito para revisão de dependências antes de publicação externa; não é evidência de testes falhos nem aprovação de segurança. Log sanitizado mantido em /tmp/nexus-spec04-audit.json.

## Gates finais — 2026-12-06

- T059: npm install código0; build compartilhado/API código0, sem warnings de tipagem. Testes finais: **102/102 unitários e22/22 integrações**, sem skips/falhas; novos testes de reordenação/remoção, vetor em cache inválido, lote sequencial que continua após falha e exit1 para ação failed incluídos. Banco de teste real temporário; R2/Gemini fake nos testes automáticos.
- T060/T061: npm run lint:fix, npm run format, npm run lint e npm run format:check aprovados; lint zero erros/warnings. Não há configurações divergentes por workspace. Logs locais: /tmp/nexus-spec04-final-{build,unit,integration,lint,format}.log.
- T062: quickstart atualizado ao estado implementado, comandos/flags/prescripts e schemas conferidos. Script de ingestão mantém AppModule dist e fecha pool; Developer UI mantém reflection local. Sem migrations, FTS, ferramentas MCP, webhook, fila, arestas ou frontend.
- Checklists mantidas somente leitura: requirements16/16; nenhum marcador de checklist alterado nesta execução.
- Hooks before_implement/after_implement: .specify/extensions.yml ausente; nenhum registrado.

## Aceite final e estado da entrega

**63/63 tarefas concluídas.** Fechamento autorizado pelo operador após a apresentação explícita dos cenários externos restantes.

| Tarefa | Situação | Fonte do aceite |
| --- | --- | --- |
| T048 | Concluída por confirmação do operador | Confirmação explícita após listar HTTP autenticado, isolamento entre dois usuários e exclusão com cascade preservando R2. Sem logs HTTP adicionais fornecidos neste fechamento. |
| T056 | Concluída com logs e confirmação do operador | Logs reais de ingestão/skip/reindexação/diff3/2/1 abaixo; confirmação do operador para metadados sem geração, força manual, vetores768/L2 e sincronização completa/repetição. Sem resultados numéricos adicionais fornecidos para esses últimos cenários. |
| T057 | Concluída por confirmação do operador | Confirmação explícita após listar traces reais de sucesso/skip/falha na Genkit UI. Sem identificadores ou exportações de traces adicionais fornecidos neste fechamento. |
| T063 | Concluída | Tarefas, fontes do aceite e rastreabilidade consolidadas neste documento; guias atualizados para o estado final. |

O operador declarou: “Tudo está ok, pode fechar todas”, após receber a relação das quatro tarefas e dos cenários restantes. Essa declaração é registrada como confirmação de aceite manual, sem atribuir ao agente execução ou inspeção que não realizou. As limitações dos artefatos recebidos permanecem explícitas; nenhum status HTTP, medição de vetor ou identificador de trace foi inventado.

Ao final da implementação local, a chave estava ausente e o agente não havia alterado notas reais nem tentado geração com chave fictícia. Posteriormente, o operador informou que configurou GEMINI_API_KEY no .env e executou os testes reais individuais registrados a seguir; o bloqueio inicial por ausência da chave foi superado conforme esse relato.

### Evidência real parcial recebida do operador

Fonte: saída do terminal fornecida pelo operador nesta conversa, após configurar a chave Gemini e sincronizar uma edição pelo Remotely Save. O agente não reexecutou esses comandos nem consultou o banco real nesta atualização. Caminhos completos, UUIDs e conteúdo da nota foram omitidos deste registro.

Nota: `Intro.md`, com um único chunk. O mesmo `documentId` foi mantido em todas as oito execuções do CLI.

| Execução/cenário | action | totalChunks | reusedChunks | embeddedChunks | durationMs |
| --- | --- | --- | --- | --- | --- |
| Primeira ingestão | indexed | 1 | 0 | 1 | 4204 |
| Cinco reexecuções intermediárias | skipped | 1 | 0 | 0 | 326 / 323 / 728 / 330 / 2612 |
| Reindexação após a edição sincronizada | indexed | 1 | 0 | 1 | 1157 |
| Reexecução final sem nova alteração | skipped | 1 | 0 | 0 | 307 |

Todos os skips apresentam `reason: content_hash_unchanged`. Os logs demonstram ingestão individual, idempotência e reindexação da nota após alteração. Não demonstram reaproveitamento de chunks inalterados: como há somente um chunk, sua alteração exige gerar novamente esse único vetor, e `reusedChunks: 0` é esperado.

Em seguida, o operador forneceu duas execuções da nota controlada `Teste de chunks.md`, com três seções curtas e alteração somente no parágrafo da seção Desenvolvimento. O mesmo `documentId` foi mantido nas duas execuções, sem `--force` nos comandos fornecidos.

| Execução/cenário | action | totalChunks | reusedChunks | embeddedChunks | durationMs |
| --- | --- | --- | --- | --- | --- |
| Primeira ingestão da nota de três seções | indexed | 3 | 0 | 3 | 2627 |
| Após editar uma seção e sincronizar | indexed | 3 | 2 | 1 | 1233 |

O diff incremental real entre múltiplos chunks está comprovado pelos resultados do CLI: dois chunks foram reaproveitados e apenas um recebeu novo embedding. Naquele momento, os demais cenários de T056 e os aceites HTTP/UI ainda estavam pendentes. Posteriormente, foram encerrados pela confirmação explícita do operador registrada no aceite final acima.

## Rastreabilidade final

| Requisitos/resultados | Evidência local e externa |
| --- | --- |
| FR-001–FR-007 / SC-001–SC-002 | Chunker/services e suites ai/ingestion; publicação com3 chunks/vetores e nota vazia em PostgreSQL. Logs reais de ingestão e diff recebidos; demais cenários reais aceitos pelo operador emT056. |
| FR-008–FR-010 / SC-003–SC-004 | Skip sem API, diff2/1, metadata sem geração, força no trace input, título/hierarquia/reordenação/remoção/duplicatas testados. Logs reais de skip e diff3/2/1 recebidos; metadata/força reais aceitos por confirmação do operador. |
| FR-011–FR-012 | embedDocuments/embedQuery com shapes reais do SDK, cardinalidade/dimensão/L2, batch vazio/sequencial/falha posterior e vetores em cache inválidos. SDK real para compatibilidade, geração fake nos testes; vetores768/L2 reais aceitos por confirmação do operador, sem consulta adicional anexada. |
| FR-013–FR-015 / SC-005 | PostgreSQL real temporário: trigger rejeita INSERT após DELETE, rollback preserva documento/chunks; diagnóstico novo, data inválida, concorrência, colisão de propriedade e retomada aprovados. |
| FR-016 / SC-009 | DELETE próprio/cascade/idempotência, listas com pending/failed/zero chunks e ISO/ordem testados; operação de campo emT048 aceita por confirmação do operador. |
| FR-017–FR-021 / SC-006–SC-007 | GuardJWT real, duas identidades, 200/400/401/503, no-store, paginação/filtros/contadores e partialResults coerentes nos testes locais. T048 real aceita por confirmação do operador. |
| FR-022–FR-024 / SC-008 | CLI compilado + Nest/SDK real em processo, flags/códigos/finally, reflection local/traceID e SIGINT/SIGTERM testados. CLI real com geração/diff documentado pelos logs; traces reaisT057 aceitos por confirmação do operador. |
| FR-025–FR-026 | 102+22 testes/build/lint/format aprovados; risco de dependências npm preservado neste registro; aceites externosT048/T056/T057 encerrados com as fontes acima e fechamentoT063 consolidado. |
