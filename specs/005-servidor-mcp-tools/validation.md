# Validação da Spec 005

Estado: Spec 005 concluída, 66/66 tarefas. Gates locais aprovados, aceite de conexão/auditoria verificado e ciclo real de escrita/recuperação executado pelo operador, com conferência posterior somente de leitura. As fontes e os limites de cada evidência estão separados abaixo.

## Baseline — 2026-12-06

- Branch existente `feat/genkit`; alterações preexistentes na constituição 3.0.0 e nos artefatos da Spec 005 preservadas.
- Checklist de requisitos: 16/16 aprovado, somente leitura.
- Ignore files Git/Docker/Prettier e ESLint centralizado conferidos; projeto privado, sem publicação npm, Terraform ou Helm.
- Runtime inicial Node 24.16.0/npm 11.13.0; verificar runtime compatível para Inspector 2.18.0 no aceite real.
- Reutilizar as seis tabelas existentes; nenhuma migration nova prevista.
- Unitários sem serviços externos; integrações em banco temporário com R2/Gemini fake, inclusive pool dedicado de locks.
- Gates previstos: builds shared/API, test:unit, test:integration, lint:fix/format e lint/format:check.
- No baseline, os aceites reais T059/T065 permaneciam pendentes até execução comprovada com credencial dedicada. Não incluir segredos ou conteúdo privado nas evidências.

## Registro de execução

- T001: baseline e gates registrados; nenhum serviço de domínio alterado nesta etapa.

- T002: SDK 1.32.2 fixado, lockfile atualizado e glob MCP incluído. Instalação fora do sandbox após ENOTFOUND; npm reportou 71 vulnerabilidades (62 moderate/9 high), sem aplicar correções incompatíveis.
- T003/T004: fixtures sintéticas/versionadas e perfis MCP criados, sem credenciais reais.
- T005–T012: contratos/erros/env/portas/autorização implementados após falha inicial de compilação por exports ausentes e, depois, helper de autorização ausente. Build shared/API aprovado. Suites aguardam execução com permissão para porta local (EPERM no sandbox em teste existente).

- T013: build API/shared e test:unit aprovados (106 testes, 106 pass, zero fail/skip). Corrigido refinamento HTTP para retornar falha sanitizada em URL malformada, sem lançar TypeError do URL. Log local: /private/tmp/nexus-005-foundation-tests.log.

- T014–T022: server/factory/controller stateless e política Host/Origin implementados; executores e auditor controlados somente no módulo de teste, sem AppModule de produção. test:unit 109/109. Integração completa anterior 24/24; após ampliar SDK Client HTTP, autenticação 503 e lifecycle, suíte MCP HTTP direcionada 3/3. Falhas iniciais: autoridade fixa da fixture versus porta dinâmica e mock de guard em instância diferente; corrigidos somente nos testes. Cobertos 200/202/400/401/403/405/406/413/415/500/503, ausência de sessão, revogação, metadados normais/task augmentation, cleanup em finish/close/erro/headers enviados.

- T023–T028: busca implementada e integrada pelo executor real no helper de teste. test:unit 111/111; integração busca+HTTP 2/2. Coleção com 25 candidatos elegíveis e exclusões por usuário/ambiente/status; default10/override20/máximo operacional3, filtros com aspas, corte antes do arredondamento e SET LOCAL sem efeito residual comprovados. Nenhum serviço fake ligado ao AppModule.

- T029–T043: parser de edição, CAS/ambiguidade no storage, relógio e lock dedicado implementados. test:unit 117/117. Busca/diário/concorrência direcionados 4/4; após ampliar perda de lock e falhas de leitura, diário/concorrência 4/4. Dois contextos Nest com pools distintos no mesmo banco temporário: busy sem R2, outro diário simultâneo, retry explícito sem perda e índice sem regressão. pg_terminate_backend restrito ao banco temporário comprovou saved:true/indexed:false e nenhuma ingestão iniciada após perda do lock durante PUT. R2/Gemini fake nessa etapa; o aceite real ainda estava pendente naquele checkpoint.

- T044–T049: listProjects real conectado no helper das três tools. test:unit 119/119; integração projetos+diário 3/3. Contagem de duas notas com múltiplos chunks permaneceu2, ordenação/datas ISO e exclusão de pending/failed/null/terceiros/ambiente negado comprovadas; diário com projeto só na entrada não cria grupo.

- T050–T058: auditoria sanitizada e McpModule completo ligados ao AppModule com useExisting e pools de teste substituídos explicitamente. test:unit 121/121; integração auditoria/AppModule/HTTP/concorrência 5/5, regressões auth/storage/ingestão/health 4/4. INSERT falho, FK excluída, auditoria após rollback de domínio, zero auditoria para protocolo e uma tentativa por chamada core comprovados. Revisão reforçou a máscara para credenciais adjacentes a texto; dois testes direcionados de auditoria verdes após esse ajuste.


## Gates finais da implementação local

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| npm install na raiz | PASS, exit 0 | SDK 1.32.2 fixado; 951 pacotes auditados. npm reportou 71 vulnerabilidades (62 moderate/9 high); nenhuma correção incompatível aplicada. |
| Build shared/API | PASS, exit 0 | npm run build -w apps/api executou prebuild de shared e Nest build; sem erros/warnings de tipagem. |
| test:unit | PASS, 121/121 | Zero fail/cancel/skip/todo; log local /private/tmp/nexus-005-foundation-tests.log. |
| test:integration | PASS, 33/33 | Zero fail/cancel/skip/todo; log local /private/tmp/nexus-005-integration-tests.log. Banco temporário e serviços externos fake. |
| lint:fix e format | PASS, exit 0 | Configurações da raiz, sem exclusões novas. Três declarações de fixtures ajustadas para const sem alterar execução. |
| lint e format:check | PASS, exit 0 | Zero erros/warnings de lint; todos os arquivos autorais correspondentes formatados. |
| git diff --check | PASS | Sem erros de whitespace. |

### T060 — revisão de integridade e escopo

- Conferidos guard MCP exclusivo, contexto por requisição, validação/autorização antes do domínio, queries parametrizadas e SET LOCAL na mesma transação. A integração de busca também provoca rollback por indisponibilidade temporária da tabela no banco de teste e verifica ausência de configuração residual.
- Conferidos criação condicional, ETag forte, três conflitos definitivos no máximo, erro de escrita indeterminada sem retry e proteção do ciclo completo por advisory lock em pool max2 separado. Perda de lock após PUT retorna saved:true/indexed:false e impede começar ingestão.
- Parser preserva valores explícitos/extras e corpo conforme o serializer existente; não há promessa de preservação byte a byte de YAML. Projeto da entrada não reclassifica o diário.
- Auditoria fora da transação do domínio, uma tentativa por chamada, campos reconhecidos apenas, textos limitados a2.000 e credenciais mascaradas inclusive quando adjacentes a outro texto. Avisos de falhas secundárias não incluem erros crus.
- Nenhuma migration, nova tabela, fila, FTS/RRF, frontend, webhook ou grafo introduzido. Mudanças de fixtures health/auth/lifecycle incluem override e encerramento do novo pool, sem conectar locks ao DATABASE_URL do desenvolvedor.

### T059 — aceite operacional de auditoria e cliente, sem chamadas pagas

Executado em Node24.22.3 (runtime de .nvmrc), AppModule real, PostgreSQL temporário e credenciais MCP dedicadas emitidas de verdade para duas identidades controladas. Banco e tokens de teste foram removidos ao finalizar; nenhum dado pessoal existente foi alterado.

- SDK Client1.32.2: initialize, descoberta exata de search_memory/log_work/list_projects, listagem bem-sucedida, rejeição de input, ambiente negado e write negado para token read-only.
- Inspector2.18.0 em processo independente: configuração de sessão somente leitura recebida pela entrada padrão, revisão legacy2025-11-25 e descoberta das três ferramentas. Credencial não foi gravada em arquivo nem impressa.
- Auditoria conferida no PostgreSQL: cinco registros para cinco chamadas core (dois sucessos, três rejeições), IDs do contexto, latência inteira não negativa, nenhum registro extra para descoberta e nenhum segredo em payload.
- R2 e geração de embeddings foram explicitamente bloqueados nesse roteiro: geminiCalls=0 e r2Calls=0. Este aceite comprova conexão/auditoria, sem comprovar a escrita e recuperação com serviços externos reais.
- Roteiro temporário local: /private/tmp/nexus-005-audit-acceptance.cjs. Saída sanitizada: status PASS, runtime v24.22.3, Inspector2.18.0, protocolo2025-11-25, duas identidades e cinco auditorias.

## Rastreabilidade e limites de aceite

O mapeamento completo FR-001–FR-032 e SC-001–SC-010 está na seção Requirements Coverage de tasks.md; todos os42 itens têm tarefas e evidências locais. Não há tarefa sem requisito associado.

| Escopo | Evidência implementada | Limite atual |
| --- | --- | --- |
| FR-001–005, FR-026–028; SC-001/002 | Contratos, autorização, HTTP stateless e lifecycle: unitários, integrações e aceite SDK/Inspector. | Cliente independente comprovado; nenhuma afirmação de teste em segunda máquina física. |
| FR-006–011; SC-003 | SQL vetorial com coleção determinística, filtros, corte, default10/override20, máximo operacional e commit/rollback. | Coleção determinística não representa benchmark de recall. O operador confirmou depois recuperação real com similaridade0.8198. |
| FR-012–020; SC-005/008 | Criação/append, metadados, data/fuso, CAS, perda de resposta/lock, ingestão incremental e falha parcial. | Suites com substitutos; criação e append externos confirmados posteriormente pelo operador e por leitura dos arquivos. |
| FR-021/022; SC-006 | Grupos por documento, ordenação, escopo e diário sem projeto global, com PostgreSQL real de teste. | Além da coleção controlada, listProjects real foi conferido por invocação direta somente de leitura no escopo do token do operador: dois grupos, coincidentes com o SQL esperado. |
| FR-023–025; SC-007/008 | Sucesso/recusas, sanitização, rollback, FK e INSERT falhos; aceite com cinco auditorias. | Best effort; não há fila/reentrega de logs perdida. |
| FR-029–032; SC-009/010 | Guia atualizado, cliente verificado, builds, testes, estilo e escopo. | Aceite consolidado: descoberta pelo cliente independente, listagem no escopo e escrita/recuperação reais informadas pelo operador. Nenhum teste em outra máquina física foi afirmado. |
| SC-004 | Integração mcp-full.test.ts e ciclo real executado pelo operador: log_work seguido de search_memory com a mesma r2Key e similaridade0.8198. | Evidência externa fornecida pelo operador, corroborada por leitura da nota e do índice; o agente não repetiu a geração de embeddings. |

## Situação final e integridade

- T065: concluída com os resultados reais fornecidos pelo operador e a conferência somente de leitura descrita abaixo. O agente não repetiu append nem gerou novos embeddings para validar esses resultados.
- T066: concluída após consolidar as fontes de evidência, os gates locais, T059/T065 e a rastreabilidade FR/SC; spec, plano, guia e checklist de tarefas atualizados. Nenhum código foi alterado no fechamento.
- Após o usuário informar que os créditos acabaram, a execução passou a evitar chamadas pagas enquanto se esclarece quais créditos foram afetados. Isso não interrompeu os checks locais nem o aceite de auditoria sem Gemini/R2.
- Checkpoint de integridade das alterações autorais: /private/tmp/nexus-005-integrity.tar.gz; manifesto SHA-256 por arquivo: /private/tmp/nexus-005-integrity.json. Não inclui .env, dependências, builds ou credenciais reais. A cópia em /tmp é auxiliar; os arquivos de trabalho permanecem no repositório.
- Nenhum hook de before_implement/after_implement foi configurado (.specify/extensions.yml ausente).


## T065 — ciclo real executado pelo operador

Fonte: resultados de ferramentas e cinco linhas de auditoria enviados pelo operador nesta conversa. As chamadas ocorreram na noite de2026-12-06 em America/Sao_Paulo; o PostgreSQL registrou2026-12-07 em UTC. Conteúdos pessoais, credenciais e UUIDs do operador não são reproduzidos neste relatório.

| Prova fornecida | Resultado observado |
| --- | --- |
| Criação do diário pessoal de2099-12-06 | createdNewFile=true, indexedChunks=1, chave respeitando a raiz do cofre e o namespace do proprietário. |
| Recuperação seguinte da frase de controle | count=1, mesma r2Key, daily-log/data/seção corretos e similarity=0.8198, acima do corte0.65. |
| Criação do diário profissional de2026-12-06 | createdNewFile=true, indexedChunks=1. |
| Append no mesmo diário profissional | Mesma r2Key, createdNewFile=false, indexedChunks=2. |
| Auditoria dessas chamadas | Cinco linhas: quatro sucessos e uma rejeição de entrada, todas com o mesmo proprietário/token informado e duração não negativa. Os sucessos têm resultCount=1; a rejeição tem resultCount=0. |
| Rejeição com project vazio | isError=true em2ms, antes do registro válido. É a validação esperada para projeto opcional que, quando informado, deve ter pelo menos um caractere após trim. |

O project=teste do resultado de log_work é contexto da entrada. project=null em search_memory é o projeto global do diário, que não foi reclassificado; esse comportamento satisfaz FR-016 e o contrato de diário compartilhado.

### Conferência posterior pelo agente — somente leitura

Roteiro local: /private/tmp/nexus-005-read-acceptance.cjs. Escopo restrito aos dois caminhos fornecidos, às respectivas notas indexadas, ao contexto do token informado e às cinco linhas de auditoria fornecidas.

- Duas leituras R2, zero escritas R2 e zero chamadas ao Gemini. Nenhum append foi repetido e nenhum dado do operador foi removido.
- Nota pessoal: frase de controle presente, environment pessoal, tipo daily-log, projeto global null e tags spec05/smoke.
- Nota profissional: as duas entradas de controle fornecidas permanecem presentes; tags teste/teste2 sem duplicação; ambiente profissional e projeto global null preservados.
- PostgreSQL: as duas notas estão indexed, com um e dois chunks respectivamente, coerentes com as respostas fornecidas.
- listProjects da implementação real foi invocado diretamente, somente para leitura, com o contexto do token ativo informado. allowedEnvironments preservado e dois grupos autorizados coincidentes com a contagem SQL do mesmo proprietário/escopo. Essa invocação direta de serviço não cria auditoria MCP e não foi apresentada como uma chamada feita pelo cliente do operador.
- As cinco auditorias fornecidas existem no banco e conferem: quatro sucessos, uma rejeição e durações inteiras não negativas.
- A conexão por cliente independente e duas identidades emitidas de verdade já estavam comprovadas no aceite T059; concorrência, rejeições e isolamento abrangentes permanecem evidenciados pelas suites automatizadas. Não houve alegação de teste em outra máquina física.

Saída sanitizada da conferência: status PASS; r2Reads2; r2Writes0; geminiCalls0; professionalControlEntries2; tagsMergedWithoutDuplicates=true; indexedChunks[1,2]; projectGroupsVerified2; providedAuditRowsVerified5.

## T066 — conclusão

- 66/66 tarefas concluídas, sem IDs ausentes ou duplicados.
- FR-001–FR-032 e SC-001–SC-010 rastreados em tasks.md e na tabela de fontes acima. SC-004 agora possui evidência real do operador, corroborada por leitura, além da integração automatizada.
- Instalação, builds, 121 testes unitários, 33 integrações, lint e formatação aprovados; nenhuma mudança de código após esses gates.
- Riscos/limites preservados: auditoria best effort, ausência de deduplicação automática de invocações, limitações do lock frente a escritores externos e os alertas de dependências reportados por npm install. Nenhum desses pontos foi convertido em garantia adicional.
- Somente documentos e o checkpoint de integridade foram atualizados após o aceite do operador. Nenhum commit, deploy ou publicação foi realizado.
