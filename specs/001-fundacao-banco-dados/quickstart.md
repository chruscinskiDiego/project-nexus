# Guia de validação — Spec 01

Execute os comandos na raiz. Código, migrations e testes estão implementados. O estado
das verificações executadas e das pendências de ambiente está em [validation.md](validation.md).

Contratos: [desenvolvimento local](contracts/local-development.md),
[health HTTP](contracts/health.openapi.yaml), [modelo de dados](data-model.md).

## 1. Pré-requisitos e configuração

- Node 24.22.3 LTS, npm 11.13.0, Docker e Compose v2 com daemon disponível.
  Referência local: Docker 28.4.0/Compose 2.39.2; usar a versão registrada em .nvmrc.
- Porta5432 livre ou configuração coerente de POSTGRES_PORT e DATABASE_URL.
- Usuário local com permissão de criar bancos e habilitar vector; o usuário do Compose
  atende ao cenário local. Integração provisiona bancos isolados, não reutiliza o banco de trabalho.
- Nenhuma credencial Google, R2, IA ou MCP é necessária.

```sh
node --version
npm --version
docker compose version
test -f .env || cp .env.example .env
npm install
npm ls @nexus/api @nexus/shared
```

Esperado: os dois workspaces são resolvidos localmente, sem erro de instalação.
O `.env.example` contém os padrões especificados; não sobrescreva configuração já existente.
Os prehooks constroem shared automaticamente antes do primeiro comando da API ou do Drizzle.

## 2. Infraestrutura e migrations

```sh
docker compose up -d
docker compose ps
npm run db:migrate
npm run db:migrate
npm run db:generate
```

Aguarde o estado healthy do postgres antes de aplicar migrations. Esperado: primeira
aplicação em banco vazio cria a extensão e as seis tabelas; segunda aplicação não duplica
DDL ou dados; geração com schema inalterado não cria nova migration. O histórico já vem
com a extensão no primeiro SQL; o operador não deve acrescentá-la manualmente.

A demonstração de geração inicial a partir do schema, ajuste do SQL e banco zerado pertence
à implementação e aos testes isolados. Não remova migrations versionadas para repetir a geração.

Com os valores locais padrão, inspecione a estrutura:

```sh
docker compose exec -T postgres psql -U nexus -d nexus -c "SELECT extversion FROM pg_extension WHERE extname = 'vector';"
docker compose exec -T postgres psql -U nexus -d nexus -c "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
docker compose exec -T postgres psql -U nexus -d nexus -c "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname;"
```

Ajuste usuário/banco se alterou o exemplo. Esperado: extensão >=0.8.0, seis tabelas do domínio
listadas em [data-model.md](data-model.md), HNSW por vector_cosine_ops com m=16/ef_construction=64,
GIN de metadados e índices/constraints especificados. O journal interno do Drizzle é separado.
Não exigir que consultas sobre poucas linhas escolham o índice vetorial.

## 3. Build e configuração inválida

```sh
npm run build:api
npm run test:unit -w @nexus/api
```

Esperado: shared e API compilam em instalação limpa, com zero erros ou warnings de tipagem.
Os testes cobrem URLs ausentes/inválidas, portas fora do intervalo, precedência do ambiente,
mensagens sem segredos, comparação numérica de versões e os corpos HTTP contratados.
O contrato unitário passa pelo pipeline Nest/Express em memória, sem abrir porta TCP;
os testes de integração usam HTTP e banco reais.

Para observar uma falha de configuração sem editar `.env`:

```sh
DATABASE_URL=invalid npm run db:migrate
```

Esperado: código de saída não zero antes de conexão; diagnóstico identifica DATABASE_URL
sem imprimir seu valor. O ambiente definido apenas para esse comando não altera o arquivo.

## 4. Health real

Em um terminal:

```sh
npm run dev:api
```

Em outro terminal:

```sh
curl -i http://localhost:3000/health
```

Esperado: HTTP 200, Cache-Control no-store, status ok, database connected e versão real do
pgvector. Ver o formato exato no [contrato HTTP](contracts/health.openapi.yaml).
A rota não exige Bearer nem login. Nenhuma outra rota de dados é criada pela Spec 01.

Para verificar queda e recuperação sem apagar dados:

```sh
docker compose stop postgres
curl -i --max-time 10 http://localhost:3000/health
docker compose start postgres
```

Após o postgres voltar a healthy, repita o curl. Esperado: HTTP 503 durante indisponibilidade,
sem erro bruto ou credenciais; HTTP 200 após recuperação, sem reiniciar a API. Os limites
iniciais são de 2s para conexão/consulta, não uma promessa de 2s para toda a requisição.
Se a consulta durante a queda exceder 10s, a verificação deve falhar e ser investigada.

Os casos de extensão ausente, versão 0.7.4 e versão 0.10.0 são cobertos pelo harness/testes;
não remova ou substitua a extensão do banco de desenvolvimento para provocá-los.

## 5. Integridade, persistência e encerramento

```sh
npm run test:integration -w @nexus/api
```

O runner deve criar um banco com nome único nexus_test_, apontar explicitamente conexões e
migrations a ele e removê-lo ao final. Nenhum teste pode remover o volume nexus_pgdata
ou usar o banco nexus como alvo descartável.

A suíte deve verificar:

1. Migração em base vazia e reaplicação sem alterações; seis tabelas, índices e parâmetros.
2. Unicidades simples/compostas, FKs, CHECKs de status/tipo/autorrelação e dimensão 768.
3. Permissões de nulidade e padrões, incluindo status indexed e permissões read/write.
4. Cascatas de documentos, chunks, vínculos de entrada/saída e tokens; auditorias preservadas
   com as referências removidas nulas.
5. Registros permanecem após fechar e abrir novas conexões ao mesmo banco de teste.
6. Resposta HTTP contra o banco real, incluindo extensão ausente antes da migration;
   indisponibilidade é exercitada em conexão isolada controlada, sem parar o banco de trabalho.
7. `app.close()` fecha o pool e um processo filho confirma o encerramento por SIGTERM/SIGINT,
   sem conexões remanescentes pertencentes ao processo encerrado.

Para confirmar persistência do volume local, registre a contagem de um conjunto sintético
criado deliberadamente no ambiente local e compare antes/depois de:

```sh
docker compose stop postgres
docker compose start postgres
```

Não confundir o teste de reconexão com a persistência do volume: a comparação após reinício
é a evidência adicional de US1.3/SC-005. Não é necessário expor endpoint de cadastro ou seed.

Encerre a API em watch com Ctrl+C e confirme término limpo. Se somente essa API estava ativa,
a consulta abaixo deve retornar 0 depois do encerramento:

```sh
docker compose exec -T postgres psql -U nexus -d nexus -c "SELECT count(*) FROM pg_stat_activity WHERE application_name = 'nexus-api';"
```

Não usar docker compose down -v na validação normal. Ao encerrar a sessão local:

```sh
docker compose stop
```

## 6. Evidências para conclusão

Registrar resultados dos comandos, versão instalada de vector, catálogos de índices,
resultado dos testes e verificação de encerramento. Não registrar URLs com credenciais.
Os sete resultados SC-001–SC-007 devem ter evidência; plan e checklist de requisitos
aprovados não substituem execução desses checks na implementação.

## 7. Verificações complementares em um comando

Para executar os cenários de persistência/reinício, recuperação da API e instalação limpa
com Studio, use um terminal com acesso ao Docker e ao PostgreSQL local:

```sh
node scripts/validate-foundation.mjs
```

O script usa bases descartáveis e uma cópia temporária do projeto. Reinicia o serviço
postgres do Compose preservando o volume, confere o registro-prova após o reinício,
verifica a recuperação da mesma API e limpa os recursos que criou ao terminar.
Também verifica as suites unitária/integrada na instalação limpa e o carregamento do Studio.
O resultado fica em `foundation-smoke-results.json` nesta pasta; os marcadores de tasks
continuam sujeitos à revisão desse resultado.
