# Contrato de desenvolvimento local

**Fonte**: [spec.md](../spec.md), FR-001–FR-007 e FR-020–FR-021.
**Aplicação**: estes comandos e arquivos serão entregues na implementação da Spec 01.

## Workspaces e artefatos

- Raiz privada `nexus`, workspaces `apps/*`, `packages/*` e lockfile único.
- `@nexus/api` depende de `@nexus/shared: "*"`. Nenhum publish é necessário.
- `@nexus/shared` exporta constantes e schemas portáveis pelo entrypoint principal;
  `@nexus/shared/node` exporta somente helpers Node de ambiente/caminho.
- Ambos publicam internamente JS CommonJS e declarações a partir de `dist`; imports não
  atravessam diretamente o diretório `src` de outro pacote.
- `apps/web` é reservado por marcador de diretório; não recebe pacote funcional nesta fase.

## Comandos públicos

Executar na raiz. Sucesso termina com código 0; falhas terminam com código diferente de 0.
`dev:api` permanece em execução até receber encerramento.

| Comando | Contrato observável |
| --- | --- |
| `npm install` | Resolve os dois workspaces e cria/atualiza o lockfile raiz. |
| `docker compose up -d` | Inicia PostgreSQL 17 com volume persistente e healthcheck. |
| `npm run dev:api` | Compila shared e inicia a API em watch usando o compilador Nest 11/TypeScript. |
| `npm run build:api` | Compila shared e API, gerando JS e tipos necessários sem erros de tipagem. |
| `npm run db:generate` | Compila shared, valida configuração e gera diferenças do schema por Drizzle Kit. Sem mudança, não gera nova alteração. |
| `npm run db:migrate` | Compila shared, valida configuração e aplica somente migrations pendentes. |
| `npm run db:studio` | Compila shared, valida configuração e abre ferramenta local de inspeção; não cria endpoint na API. |
| `npm run test:unit -w @nexus/api` | Compila shared e testes; executa validação de ambiente e contrato/semântica do health sem banco real. |
| `npm run test:integration -w @nexus/api` | Compila shared e testes; provisiona banco descartável próprio, aplica migrations e verifica constraints, health, persistência e encerramento. |

Os scripts raiz solicitados são preservados. Prehooks `prebuild`, `prestart:dev`,
`predb:generate`, `predb:migrate`, `predb:studio`, `pretest:unit` e `pretest:integration`
no pacote API executam o build de shared. Testes compilam com emissão de decorator metadata.
Não se usa tsx para executar módulos Nest que dependem de metadata de tipos.

## Ambiente

O `.env` raiz é opcional quando todas as variáveis necessárias já vêm do processo. O arquivo
é obrigatório no fluxo local baseado no exemplo. Valores do processo prevalecem sobre o arquivo.
O helper Node resolve seu caminho absoluto, independente do cwd do comando e dos testes.
Schemas Zod continuam centralizados no entrypoint portável do shared.

| Variável | Padrão de desenvolvimento | Validação / consumidor |
| --- | --- | --- |
| NODE_ENV | development | development, test ou production; API. |
| PORT | 3000 | Inteiro entre 1 e 65535; API. |
| POSTGRES_USER | nexus | Texto não vazio; Compose e configuração local validada. |
| POSTGRES_PASSWORD | nexus_dev | Texto não vazio; Compose; não exibir em erros. |
| POSTGRES_DB | nexus | Texto não vazio; Compose. |
| POSTGRES_PORT | 5432 | Inteiro entre 1 e 65535; porta publicada pelo Compose. |
| DATABASE_URL | Sem fallback no schema; exemplo postgresql://nexus:nexus_dev@localhost:5432/nexus | Obrigatória; URL com protocolo postgres: ou postgresql:, host e banco; API e Drizzle. |

`EnvSchema` valida o conjunto da API, com os padrões de desenvolvimento indicados.
`DatabaseEnvSchema` valida a projeção necessária às ferramentas de banco, sobretudo a URL.
Nenhuma variável Google/R2/Genkit/MCP é exigida nesta etapa.

Trocar `POSTGRES_PORT` não reescreve `DATABASE_URL`; quem configura deve manter os valores
coerentes. Credenciais locais só entram no `.env.example` como exemplos, não como fallback
silencioso para ausência de DATABASE_URL. Erros listam campos inválidos sem seus valores.

## Pool e prontidão

Pool singleton `PG_POOL`, adaptador tipado `DRIZZLE_DB`, `max=10`, timeout de conexão 2s,
timeout de consulta 2s e statement_timeout 2s. Não há consulta obrigatória no bootstrap.
Falhas ociosas do pool são tratadas com log sanitizado. SIGINT, SIGTERM e `app.close()`
acionam o encerramento que aguarda `pool.end()`.

O contrato HTTP está em [health.openapi.yaml](health.openapi.yaml). Cache-Control é no-store.
A comparação de versão é numérica; 0.10.0 é superior a 0.8.0 e 0.7.4 é incompatível.

## Testes e operações de migrations

O runner de integração usa a URL local como conexão administrativa para criar um nome único
`nexus_test_<sufixo>`. As conexões e subprocessos recebem explicitamente a URL desse banco,
que prevalece sobre `.env`; cada execução só remove o banco cujo nome ela mesma gerou.
A role precisa poder criar bancos, como o usuário local do container. Não há seed de negócio.

A migration inicial entregue já contém a extensão no primeiro SQL. O operador não edita SQL
nem prepara a extensão manualmente. Gerar não equivale a aplicar; `db:generate` pode usar a
URL validada sem acessar o servidor, enquanto migrate/studio precisam de conexão.
