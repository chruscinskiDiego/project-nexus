# Contract: CLI de ingestão e Developer UI

## Scripts de workspace

| Script | Valor |
| --- | --- |
| `preingestion:run` | `npm run build` |
| `ingestion:run` | `tsx src/scripts/run-ingestion.ts` |
| `pregenkit:ui` | `npm run build` |
| `genkit:ui` | `genkit start -- tsx --watch src/scripts/genkit-dev.ts` |

O build Nest também compila shared pelo prebuild existente. Preservar os scripts de aplicação, storage e seed anteriores. O bootstrap tsx é fino: imports de valor das classes Nest usam `dist`, com metadata TypeScript, conforme [research.md](../research.md#r09--cli-com-metadata-nest-e-recursos-encerrados).

## Argumentos de ingestion:run

| Opção | Regra |
| --- | --- |
| `--user-id <UUID>` | Obrigatória; usuário existente e ativo antes de qualquer I/O externo. |
| `--file <relativePath>` | Caminho físico relativo ao UUID, incluindo raiz organizadora quando configurada. Exclusiva com --all. |
| `--all` | Sincroniza todos os objetos listados do usuário, processando notas elegíveis sequencialmente. |
| `--force` | Boolean, padrão false; regenera todos os trechos das notas elegíveis. |

Usar `node:util.parseArgs` em modo estrito, sem posicionais; recusar flags desconhecidas, repetidas, ausência de usuário/seleção e seleção dupla. Não aceitar chave completa de bucket como alternativa para trocar proprietário. Não introduzir --prefix nesta entrega; prefixo continua disponível na API/lógica de lote.

Exemplos após implementação, executados na raiz:

```sh
npm run ingestion:run -w apps/api -- --user-id "$NEXUS_INGESTION_USER_ID" --file "$NEXUS_INGESTION_FILE"
npm run ingestion:run -w apps/api -- --user-id "$NEXUS_INGESTION_USER_ID" --all
npm run ingestion:run -w apps/api -- --user-id "$NEXUS_INGESTION_USER_ID" --file "$NEXUS_INGESTION_FILE" --force
```

## Bootstrap e saída

1. Importar reflect-metadata e carregar `.env` da raiz com `loadRootEnv`; validar argumentos antes de inicializar recursos.
2. Importar dinamicamente os módulos compilados de AppModule e IngestionService por URLs de arquivo absolutas; imports de tipos do fonte são permitidos, imports de valor do fonte não.
3. `NestFactory.createApplicationContext(AppModule, { abortOnError: false })`, validar usuário existente/ativo no banco e executar o serviço.
4. Imprimir no stdout um objeto JSON final: IngestionResult para arquivo ou SyncAllResult para lote concluído. Ele contém ação e contagens/duração por arquivo. Em erro global após progresso parcial, imprimir `{ completed: false, results: partialResults }` e diagnóstico seguro, sem apresentar esse envelope como SyncAllResult concluído; sem progresso, basta o erro seguro. Logs diagnósticos vão para stderr e não devem conter segredos. Logs do npm/build anteriores ao objeto final são esperados.
5. `await app.close()` em finally; usar `process.exitCode`, sem `process.exit` que abandone recursos. Código0 significa nenhuma ação failed nem erro global/fechamento; ignored/skipped são sucesso operacional. Falha individual/global/argumentos/fechamento usa código1.

Se a inicialização falhar antes de retornar contexto, o bootstrap informa erro sanitizado; os testes de inicialização devem verificar liberação dos recursos já criados. O contexto normal fecha pool R2/PostgreSQL e servidores de reflection pelo lifecycle, inclusive se a variável de modo dev estiver presente.

## genkit-dev.ts

Carregar o mesmo grafo compilado, inicializar contexto sem `listen`, resolver IngestionService para registrar flow e habilitar shutdown Nest para SIGINT/SIGTERM. Não importar classes do fonte pelo tsx. O provider coordena a remoção seletiva dos handlers SDK e `stopServers`; verificar em processo filho que sinais só encerram depois da limpeza.

```sh
npm run genkit:ui -w apps/api
```

Acessar o endereço local informado pelo CLI; localizar `ingestDocument`. Entrada da ferramenta usa userId explícito de operador de teste, relativePath e force. Essa execução local pode ingerir dados; não é teste somente de visualização. Não expor reflection fora de loopback nem habilitá-la como rota pública da API.

Após modificar serviços, encerrar e reiniciar o comando: o pre-script recompila. Não se exige hot reload geral de fontes Nest. Finalizar com Ctrl+C e comprovar limpeza dos recursos. Mais cenários no [quickstart.md](../quickstart.md).
