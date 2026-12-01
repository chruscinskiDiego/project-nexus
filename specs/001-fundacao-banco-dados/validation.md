# Evidências de implementação — Spec 01

Atualização: 2026-12-01. Status: **Spec 01 concluída e aceite aprovado**.

41 das 41 tarefas estão concluídas. O aceite combina as verificações locais do agente,
o resultado integrado fornecido pelo usuário e o relatório complementar salvo pelo script
executado no terminal do usuário. As evidências de origem externa à sessão são identificadas abaixo.
Os marcadores do checklist de requisitos permanecem 16/16 satisfeitos e não foram alterados.
Nenhum commit ou troca de branch foi feito.

## Integração — evidência fornecida pelo usuário

Comando executado no terminal do usuário: `npm run test:integration -w @nexus/api`.
O usuário forneceu este resultado em 2026-12-01:

```text
✔ real HTTP: missing extension, migrated database and rejected credentials (1072.687291ms)
✔ initial migration, catalogs, reapplication and existing vector extension (2547.840125ms)
✔ real constraints, defaults, nullable fields, directional links and deletion semantics (922.417125ms)
✔ SIGINT and SIGTERM close real application pools and allow a new process (1277.708458ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 6280.702792
```

Essa execução comprova migrations em banco vazio e com vector pré-instalado, reaplicação
sem perda, seis tabelas/57 campos conforme contrato, índices e parâmetros, constraints,
exclusões, health real e liberação de conexões por app.close/SIGINT/SIGTERM.
A origem dessa evidência é o terminal do usuário; não é apresentada como execução local do agente.

## Verificações observadas pelo agente antes do relatório complementar

| Verificação | Resultado |
| --- | --- |
| npm install e npm ls | PASS: dois workspaces locais resolvidos, shared deduplicado e lockfile único. |
| npm run build:api | PASS: shared e API compilam sem erros ou warnings de tipagem. |
| npm run test:unit -w @nexus/api | PASS: 9 testes, 9 aprovados, nenhum ignorado. |
| Node 24.22.3 | PASS: mesmos nove testes também executados no runtime da baseline em diretório temporário, sem alterar a instalação global. |
| Migration inicial | PASS: gerada pelo Drizzle Kit; vector incluído antes do primeiro CREATE TABLE; SQL/journal/snapshot preservados. |
| npm run db:generate | PASS: sem diferenças após geração inicial. |
| Configuração inválida | PASS: DATABASE_URL=invalid termina com código 1, identificando o campo sem exibir a URL. |
| docker compose config --quiet | PASS: configuração válida. |
| docker compose ps em 2026-12-01 | PASS: nexus-postgres healthy, imagem pgvector/pgvector:pg17, porta5432. |
| Health real com banco disponível | PASS: HTTP200, status ok, database connected, pgvectorVersion 0.8.7 e Cache-Control no-store. |
| Health real com banco indisponível na primeira execução | PASS: HTTP503 DATABASE_UNAVAILABLE, sem segredos ou erro bruto. |
| Processos de smoke test | Encerrados após as verificações; nenhum servidor do agente foi deixado ativo. |
| Instalação limpa em diretório temporário | Primeiro estágio aprovado: novo npm install, mesmo lockfile, build, nove unidades e geração sem diferenças. A parte conectada e Studio foram aprovados depois no relatório complementar abaixo. |
| Auditoria de runtime | npm audit --omit=dev --audit-level=high: 0 vulnerabilidades; a instalação completa reportou 7 moderadas em ferramentas dev, sem atualização forçada de major. |

O teste HTTP unitário usa o pipeline real Nest/Express em memória, sem abrir porta; não
substitui a integração HTTP real aprovada acima. A resolução de DI global e a espera de
pool.end também foram verificadas em unidade.

## Restrições da sessão

A sessão do agente recebeu acesso negado ao socket Docker para iniciar/parar containers,
listen EPERM no primeiro teste TCP e connect EPERM ao acessar PostgreSQL pelos testes.
Essas tentativas foram interrompidas antes de asserções de banco e não indicam reprovação
da integração executada no terminal do usuário. O comando somente de leitura compose ps
e o smoke test da API puderam ser observados diretamente.

O runtime padrão da máquina é Node24.16.0/npm11.13.0; a baseline Node24.22.3 também foi
executada em diretório temporário. Docker CLI28.4.0 e Compose2.39.2 estão disponíveis.

## Verificações complementares — relatório aprovado

Evidência: [foundation-smoke-results.json](foundation-smoke-results.json), lido pelo agente
após o usuário informar “Result passed”. O relatório foi gerado pela execução de
[validate-foundation.mjs](../../scripts/validate-foundation.mjs) no terminal do usuário.

- Início: 2026-12-01T03:21:15.820Z.
- Fim: 2026-12-01T03:21:45.227Z.
- Runtime dessa execução: Node v24.16.0.
- pgvector observado: 0.8.7.
- Resultado geral: passed; oito verificações aprovadas, nenhuma falha de verificação ou limpeza.

| Verificação no relatório | Evidência de conclusão |
| --- | --- |
| prepare_build | Build da API/shared e compilação dos testes concluídos. |
| temporary_database | Base própria criada, migrations aplicadas e registro-prova inserido. |
| health_before_restart | HTTP200 com banco conectado antes de reiniciar o container. |
| health_during_outage | HTTP503 DATABASE_UNAVAILABLE após parar postgres. |
| recovery_and_volume_persistence | A mesma API recuperou HTTP200; o mesmo registro-prova permaneceu após retorno do container, sem remover volume. |
| real_pool_shutdown | API encerrada por SIGTERM e zero conexões remanescentes com seu application_name na base de teste. |
| clean_install_build_and_tests | Cópia limpa instalada sem alterar lockfile; build, unidades, integração, migrate e generate aprovados, sem diferença no journal. |
| clean_studio_start_stop | Studio iniciou na cópia limpa em porta própria e foi encerrado. |

O script limpou a base e o diretório temporários, encerrou os processos criados e preservou
o serviço postgres/volume do projeto. O relatório não possui falhas de cleanup.

| Tarefa encerrada | Evidência |
| --- | --- |
| T015 | Instalação/configuração e healthy já observados; recovery_and_volume_persistence comprova persistência após reinício real. |
| T038 | health_before_restart, health_during_outage e recovery_and_volume_persistence comprovam 200→503→200 sem reiniciar a API; real_pool_shutdown confirma encerramento. |
| T040 | clean_install_build_and_tests e clean_studio_start_stop completam a validação em instalação limpa. |
| T041 | Revisão final do código, contratos, modelo, constituição e evidências concluída; todas as tarefas e critérios atendidos. |

A sintaxe e a opção --help do script foram verificadas na sessão do agente. A execução
conectada que encerra o aceite é a registrada no relatório do terminal do usuário.
Não foi necessário repetir testes já aprovados nem modificar código de aplicação para o encerramento.

## Rastreabilidade dos critérios de sucesso

| Critério | Situação |
| --- | --- |
| SC-001 | PASS: instalação/configuração observadas, migrations aprovadas na integração, banco healthy e health real. |
| SC-002 | PASS: catálogo, seis entidades e regras exercitados no PostgreSQL real pelo teste integrado. |
| SC-003 | PASS: migration reaplicada preservando registros no teste integrado. |
| SC-004 | PASS: classificações em unidade e integração real para dependência disponível/inacessível/extensão ausente; versão incompatível em unidade. Recuperação da mesma API comprovada no relatório complementar. |
| SC-005 | PASS: registro-prova preservado após reinício real do container, conforme relatório complementar. |
| SC-006 | PASS: unidade e integração aprovadas para app.close, SIGINT/SIGTERM e zero conexões remanescentes. |
| SC-007 | PASS: build raiz e instalação limpa sem compilação manual de shared. |

A revisão estática confirma escopo da Spec01: seis tabelas, health, Zod compartilhado,
HNSW/GIN e ciclo de vida do pool. Sem OAuth/JWT, MCP, R2, Genkit, webhooks, Redis,
interface web ou rotas de dados. Tokens são representados por hash; defaults e nulidades
fornecidos foram preservados. Aceite total concluído em 2026-12-01, com as evidências complementares aprovadas e revisão final realizada.
