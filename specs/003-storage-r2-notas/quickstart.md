# Quickstart de validação — Storage R2 & Contrato de Notas

Este guia é executável **após a implementação**. Planejamento não significa que módulos, scripts ou testes abaixo já existam. Contratos: [notas](contracts/note-format.md), [storage](contracts/storage-service.md), [CLI](contracts/storage-smoke.cli.md), [HTTP](contracts/storage.openapi.json). Modelo: [data-model.md](data-model.md).

## 1. Pré-requisitos

- Node.js 24.x e npm 11.x, conforme engines da raiz.
- Specs 01–02 implementadas, Docker/PostgreSQL disponível para testes de integração e diagnóstico HTTP; migrations existentes aplicadas.
- Conta Cloudflare com bucket R2 e credenciais de leitura/escrita desse bucket. Smoke usa usuário de teste e execução exclusiva no caminho reservado.
- Para sync manual, Obsidian com Remotely Save e cofre de teste. Nomes/conteúdo remotos devem permanecer legíveis; não ativar criptografia ponta a ponta do plugin neste contrato.
- Para HTTP, sessão administrativa da Spec 02 de usuário ativo. O token do seed é MCP e não serve para autenticar `/storage/objects`.

Todos os comandos seguintes partem da raiz do repositório.

## 2. Instalar e preparar configuração

Durante implementação, adicionar as dependências e fixar o lock:

```sh
npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner gray-matter js-yaml@4.3.2 -w apps/api
npm install -D @types/js-yaml -w apps/api
npm install
```

Criar `.env` a partir do exemplo somente se ainda não existir e preencher os campos reais. Não alterar credenciais existentes de auth/banco. Novos campos:

```dotenv
R2_ACCOUNT_ID=your-cloudflare-account-id
R2_ACCESS_KEY_ID=your-r2-access-key-id
R2_SECRET_ACCESS_KEY=your-r2-secret-access-key
R2_BUCKET_NAME=nexus-vault
R2_ENDPOINT=https://your-cloudflare-account-id.r2.cloudflarestorage.com
R2_PRESIGNED_URL_TTL_SECONDS=900
R2_VAULT_ROOT="Notas - Project Nexus"
```

API exige também configuração completa das Specs 01–02. R2_VAULT_ROOT é opcional: omitir/deixar vazia para ambientes diretamente na raiz do cofre; neste ambiente, usar `Notas - Project Nexus`. CLI do storage precisa somente de R2 e --user-id; seed e migrations continuam usando seus schemas reduzidos. Variáveis inválidas devem apontar nomes de campos, sem valores secretos.

## 3. Builds e testes automáticos sem R2 real

```sh
npm run build -w packages/shared
npm run build -w apps/api
npm run test:unit -w apps/api
```

Esperado: saída 0 e sem warnings de tipagem; unitários anteriores e os `.spec.ts` colocalizados executados. Conferir no relatório que a suite do parser e do wrapper não foi apenas compilada. Nenhuma operação de rede R2 é necessária.

Os unitários devem provar inferência dos exemplos, precedência inclusive null, datas string/Date, três títulos, filtros/traversal, round-trip, SHA-256 dos bytes brutos e falha de YAML inseguro sem execução. Também cobrem paginação, erros operacionais, assinatura, limites TTL e limpeza do runner do smoke; detalhes nos contratos.

```sh
docker compose up -d
npm run db:migrate -w apps/api
npm run test:integration -w apps/api
```

Esperado: suítes existentes e diagnóstico HTTP passam com banco de teste e storage fake, sem R2 real. Teste com dois usuários e guard real deve comprovar exclusividade do prefixo, HTTP 401 para token MCP/inativo/expirado, HTTP 400 para traversal e HTTP 503 para indisponibilidade simulada. Migrar somente o schema existente; não gerar migration para esta spec.

## 4. Smoke real no R2

Usar o UUID do usuário de teste já criado na Spec 02, não seu e-mail ou identificador Google:

```sh
export NEXUS_STORAGE_USER_ID='<USER_UUID>'
npm run storage:smoke -w apps/api -- --user-id "$NEXUS_STORAGE_USER_ID"
```

Esperado: código 0 após upload condicional, listagem, leitura, parser, hash, assinatura, download pela URL, exclusão e HEAD null. Saída apresenta caminho, inferência profissional/nexus/note/null, frontmatter validado, hash e limpeza confirmada. O caminho reservado é `profissional/projetos/nexus/_smoke-test.md` depois do UUID e da R2_VAULT_ROOT, quando configurada.

Arquivo preexistente deve ser preservado e causar código 1. Qualquer falha, hash diferente ou limpeza inconclusiva causa código 1. Não executar simultaneamente duas instâncias para o mesmo usuário. Não promover timeout/erro de permissão a confirmação de ausência. O CLI não imprime credenciais ou URL assinada completa.

A suite do CLI deve provar independência de banco/auth usando configuração sintética com somente campos R2 e o UUID, sem carregar AppModule. O smoke real pode usar o `.env` habitual completo: o parser de configuração do CLI seleciona apenas R2 e ignora campos de auth/banco presentes. Não é necessário remover variáveis do ambiente do operador para essa verificação.

## 5. Diagnóstico HTTP autenticado

Iniciar API com configuração completa:

```sh
npm run start:dev -w apps/api
```

Obter JWT administrativo pelo login existente em `/auth/google`; consultar `/auth/me` para conferir o UUID. Em outro terminal, definir credencial administrativa de teste:

```sh
export NEXUS_ADMIN_JWT='<JWT_ADMINISTRATIVO>'
curl --fail-with-body -sS 'http://localhost:3000/auth/me' \
  -H "Authorization: Bearer $NEXUS_ADMIN_JWT"
curl --fail-with-body -sS --get 'http://localhost:3000/storage/objects' \
  --data-urlencode 'prefix=profissional' \
  -H "Authorization: Bearer $NEXUS_ADMIN_JWT"
```

Esperado: HTTP 200, array de resumos do próprio UUID, `relativePath` sem UUID, tamanho em bytes, ETag opaco e lastModified ISO/null; Cache-Control no-store. O arquivo já removido do smoke não aparece. Lista vazia é válida quando não há objetos elegíveis.

Verificações negativas:

```sh
curl -i 'http://localhost:3000/storage/objects'
curl -i --get 'http://localhost:3000/storage/objects' \
  --data-urlencode 'prefix=../' \
  -H "Authorization: Bearer $NEXUS_ADMIN_JWT"
```

Esperado: 401 na primeira, 400 na segunda. Repetir primeira com Bearer MCP também deve produzir 401. Com segunda sessão administrativa válida, listar somente o segundo UUID; nenhum parâmetro userId troca identidade. Prefixo textual semelhante ao UUID alheio nunca consulta a raiz do bucket.

Indisponibilidade, bucket inválido e 403 do R2 são cobertos com fakes na suite automática; não revogar credenciais reais para provocar esses casos.

## 6. Sync inicial do Obsidian

Seguir o guia de implementação `docs/obsidian-remotely-save.md`, que deve conter:

| Campo | Valor |
| --- | --- |
| Remote service | S3 or S3-compatible |
| Endpoint | https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com |
| Region | auto |
| Access Key ID / Secret Access Key | Credenciais R2 configuradas para o bucket |
| Bucket Name | Mesmo R2_BUCKET_NAME |
| URL Style | Path-Style |
| Change The Remote Prefix (experimental), seção S3 | UUID do usuário de teste; confirmar a alteração, sem criar essa pasta localmente |
| Regex Of Paths To Allow | `^(profissional\|pessoal\|_anexos)(/\|$)` para as pastas oficiais na raiz; conferir o caso de subpasta no guia |
| Criptografia do plugin | Desativada para manter nomes e corpos legíveis pelo Nexus |
| Sync de nomes iniciados por `_` | Ativado para sincronizar `_anexos/`, ignorado por padrão pelo plugin |
| Sync de `.obsidian` | Pode ficar desativado; backend sempre filtra |

Criar no cofre um conjunto pequeno:

```text
profissional/projetos/nexus/arquitetura.md
profissional/diario/2026/2026-12-02.md
pessoal/estudos/nota.md
_anexos/diagrama.png
```

Usar nota de arquitetura com H1, diário com data YAML sem aspas, estudo com tags/campo livre e imagem de teste. Executar conectividade e sync inicial. Consultar `/storage/objects` sem prefixo para observar também pessoal e anexo. Esperado: quatro arquivos sob um único UUID, sem UUID duplicado nem pasta UUID local; Markdown legível e metadados conforme contrato. Lembre que nome arquitetura.md sem type explícito infere note.

Se ocultos forem enviados, conferir que `.obsidian`, `.trash`, `.DS_Store`, temporários e conflitos não aparecem na lista elegível. Isso não implica exclusão física desses arquivos do bucket. Anexo continua listado e seu teste de leitura binária deve preservar bytes.

Registrar versão do plugin e evidência de chaves/tamanhos, sem incluir credenciais ou conteúdo pessoal. A API isola seus métodos; o prefixo remoto sozinho não limita permissões das credenciais do plugin nem seleciona arquivos locais.

### 6.1. Comparar o cofre sincronizado com os objetos reais

Após o sync e a implementação da Spec 03, executar na raiz do repositório com as variáveis R2 válidas e o caminho absoluto do cofre de teste. A validação abaixo usa somente leitura local e do R2 pelos serviços compilados, sem AppModule, banco, escrita ou nova rota. O contrato de construção está em [storage-service.md](contracts/storage-service.md).

No conjunto de teste, não informar overrides de environment/project/type; usar H1 na arquitetura, `date: 2026-12-02` sem aspas no diário, tags não vazias e pelo menos um campo extra na nota de estudo. Esses pré-requisitos tornam os metadados esperados abaixo determinísticos.

```sh
export NEXUS_STORAGE_USER_ID='<USER_UUID>'
export NEXUS_SYNC_VAULT_PATH='/caminho/absoluto/do/cofre-de-teste'
npm run build -w packages/shared
npm run build -w apps/api
node --input-type=commonjs --require reflect-metadata <<'NODE'
const assert = require('node:assert/strict');
const { readFile, readdir } = require('node:fs/promises');
const { isAbsolute, resolve } = require('node:path');
const { z } = require('zod');
const { ConfigService } = require('@nestjs/config');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { parseStorageEnvironment } = require('@nexus/shared');
const { loadRootEnv } = require('@nexus/shared/node');
const { createR2Client } = require('./apps/api/dist/storage/storage-client.provider.js');
const { R2StorageService } = require('./apps/api/dist/storage/r2-storage.service.js');
const { NoteParserService } = require('./apps/api/dist/storage/note-parser.service.js');
let phase = 'setup';
async function main() {
  loadRootEnv();
  const userId = z.uuid().parse(process.env.NEXUS_STORAGE_USER_ID);
  const vault = process.env.NEXUS_SYNC_VAULT_PATH;
  assert.ok(vault && isAbsolute(vault), 'Absolute test vault path required');
  const env = parseStorageEnvironment(process.env);
  const client = createR2Client(env);
  try {
    const storage = new R2StorageService(client, new ConfigService(env), getSignedUrl);
    const parser = new NoteParserService(env.R2_VAULT_ROOT);
    const selectedVault = resolve(vault, env.R2_VAULT_ROOT ?? '');
    async function directory(base, name) {
      const dirs = await readdir(base, { withFileTypes: true });
      return dirs.find((item) => item.isDirectory() && item.name.toLowerCase() === name)?.name ?? name;
    }
    const professional = await directory(selectedVault, 'profissional');
    const personal = await directory(selectedVault, 'pessoal');
    const projects = await directory(resolve(selectedVault, professional), 'projetos');
    const daily = await directory(resolve(selectedVault, professional), 'diario');
    const studies = await directory(resolve(selectedVault, personal), 'estudos');
    phase = 'list';
    const objects = await storage.listObjects(userId);
    assert.ok(objects.every((item) => item.r2Key.startsWith(`${userId}/`)));
    const summaries = new Map(objects.map((item) => [item.relativePath, item]));
    const cases = [
      [`${professional}/${projects}/nexus/arquitetura.md`, ['profissional', 'nexus', 'note', null]],
      [`${professional}/${daily}/2026/2026-12-02.md`, ['profissional', null, 'daily-log', '2026-12-02']],
      [`${personal}/${studies}/nota.md`, ['pessoal', null, 'note', null]],
      ['_anexos/diagrama.png', null],
    ];
    for (const [logicalPath, expected] of cases) {
      const relativePath = parser.buildVaultRelativePath(logicalPath);
      phase = relativePath;
      const local = await readFile(resolve(vault, relativePath));
      const summary = summaries.get(relativePath);
      assert.ok(summary, 'Object missing from eligible listing');
      assert.equal(summary.r2Key, `${userId}/${relativePath}`);
      assert.equal(summary.size, local.length);
      if (expected) {
        const remote = await storage.getObjectText(userId, relativePath);
        assert.deepEqual(Buffer.from(remote.content, 'utf8'), local);
        const note = parser.parseMarkdownNote(remote.r2Key, remote.content);
        assert.deepEqual([note.environment, note.project, note.docType, note.docDate], expected);
        assert.equal(note.contentHash, parser.computeContentHash(local));
        if (logicalPath === cases[2][0]) {
          assert.ok(note.tags.length > 0);
          assert.ok(Object.keys(note.metadata).some((key) => key !== 'tags'));
        }
      } else {
        assert.deepEqual(await storage.getObjectBuffer(userId, relativePath), local);
      }
      console.log(JSON.stringify({ relativePath, size: local.length, matched: true }));
    }
    console.log('Sync validation passed: 3 notes and 1 binary attachment matched');
  } finally {
    client.destroy();
  }
}
void main().catch(() => {
  console.error(`Sync validation failed at ${phase}; inspect configuration or the test fixture`);
  process.exitCode = 1;
});
NODE
```

Esperado: quatro confirmações `matched: true`, mensagem final de sucesso e saída 0. Divergência de prefixo, tamanho, bytes, metadados, tags/extras ou hash termina com saída 1; registrar a fase e investigar o conjunto de teste. Não registrar erros brutos com conteúdo de notas ou credenciais.

Registrar comando, saída e código em `specs/003-storage-r2-notas/validation.md` como evidência de T048, junto da versão do plugin e do sync observado. O guia definitivo `docs/obsidian-remotely-save.md` deve incluir este procedimento ou referenciá-lo. O comando não substitui o diagnóstico HTTP autenticado nem o smoke de escrita/limpeza.

## 7. Gates finais e evidências

```sh
npm run lint:fix && npm run format
npm run lint && npm run format:check
```

Esperado: ambos os checks finais com saída 0, lint sem erros ou warnings, sem exclusões novas para esconder fontes. Ajustes funcionais descobertos durante autofix exigem validação correspondente.

Registrar em `specs/003-storage-r2-notas/validation.md` durante implementação: versões/commit, resultados de instalação/builds/testes/gates, contagem de testes executados, evidência de isolamento HTTP, resultado de smoke/limpeza e sync manual. Não registrar valores secretos ou URLs temporárias completas.

Critérios de conclusão: todos os resultados SC-001–SC-009 demonstrados, código local validado, smoke real aprovado e sync inicial confirmado. Se faltar credencial ou sessão/cofre para uma etapa externa, registrar como pendente com causa concreta; testes fake não equivalem a validação real. Este planejamento não executa esses comandos nem marca implementação concluída.
