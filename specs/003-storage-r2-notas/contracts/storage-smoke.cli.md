# CLI — storage:smoke

Referências: [spec](../spec.md), [storage](storage-service.md), [notas](note-format.md), [quickstart](../quickstart.md).

## Invocação

```sh
npm run storage:smoke -w apps/api -- --user-id <USER_UUID>
```

Script: `tsx src/scripts/storage-smoke.ts`; adicionar `prestorage:smoke` para build de `@nexus/shared`. Aceitar somente `--user-id`, obrigatório, string UUID; rejeitar repetição, opção desconhecida e posicionais. Não criar nem validar existência de usuário no banco; operador informa UUID de usuário de teste previamente criado para comparar com diagnóstico/sync.

Carregar `.env` da raiz via loadRootEnv; process.env tem a precedência já existente. Validar somente StorageEnvSchema. Ausência de GOOGLE_CLIENT_ID, JWT_SECRET ou DATABASE_URL não deve impedir este CLI se R2 e argumento forem válidos. A API HTTP continua exigindo configuração completa.

## Sequência e invariantes

1. Validar argumento e ambiente antes de rede; criar S3Client pela factory da API, ConfigService com StorageEnvironment e NoteParserService diretamente, sem AppModule.
2. Reservar `profissional/projetos/nexus/_smoke-test.md` sob `${userId}/`. Conferir HEAD: se existe, sair 1 sem escrever/excluir. Usar execução exclusiva por usuário de teste.
3. Preparar frontmatter com título, tags, campo livre e `smokeRunId` aleatório da execução; omitir environment/project para observar inferência. Corpo de teste conhecido com H1; serializar e validar cabeçalho com as mesmas opções seguras do parser. Não depender da data atual ou inferir data pelo nome `_smoke-test.md`.
4. Put com createOnly true; armazenar chave, ETag e hash. Resposta 412 significa colisão, sem limpeza do objeto encontrado.
5. Listar prefixo profissional/projetos/nexus/ e exigir a chave exata; a presença em página incompleta não dispensa o contrato de paginação do serviço.
6. Ler texto, comparar bytes/hash com o serializado, executar parse e validar profissional/nexus, tipo note, date null, título, tags e extras. Apresentar separadamente PathMetadata, frontmatter validado e contentHash.
7. Gerar URL com TTL default e efetuar GET antes da exclusão; exigir sucesso e hash dos bytes baixados igual ao hash do upload. A saída informa que assinatura/download passaram, sem imprimir URL inteira.
8. Excluir pelo wrapper isolado e exigir HEAD null. Não usar sleeps para consistência eventual após resposta definitiva do endpoint S3.
9. Fechar cliente em finally; código 0 somente após todas as etapas e limpeza confirmadas. Registrar code/fase de erro sem imprimir objeto de erro do SDK.

## Falhas e propriedade do objeto

Depois de put confirmado, finally deve tentar excluir e confirmar ausência mesmo se listagem, parsing ou assinatura falhar. Falha de cleanup conserva saída 1 e informa caminho/estado necessários para intervenção.

Se upload teve resultado ambíguo por rede/timeout, tentar ler a chave reservada e comparar conteúdo e smokeRunId com a execução antes de remover. Não remover conteúdo diferente, nem objeto preexistente, nem considerar falha de permissão como ausência. Upload ainda em trânsito ou recuperação inconclusiva deve produzir saída 1 com limpeza inconclusiva; não prometer que não restou objeto. Nunca imprimir credenciais, cabeçalhos assinados ou URL completa no erro.

## Saída e códigos

A forma textual pode ser eventos estruturados; campos mínimos:

| Informação | Em que momento |
| --- | --- |
| userId e r2Key | Após validação e construção da chave. |
| upload/list/read/parse/sign/download/delete/head | Etapa aprovada ou etapa em falha. |
| inferredMetadata | Resultado independente da inferência. |
| validatedFrontmatter | Objeto normalizado usado no teste, incluindo campos livres de teste. |
| contentHash | Hash comparado de upload/leitura/parser/download. |
| cleanup | removed-and-verified / not-created / failed / inconclusive. |
| status | passed somente quando tudo terminou com sucesso. |

- **0:** todas as etapas e destruição dos recursos concluídas, objeto removido e ausência confirmada.
- **1:** argumentos/configuração inválidos, colisão, qualquer falha funcional/remota, hash diferente, limpeza ou encerramento falho.

Saída explícita dos metadados é parte do diagnóstico CLI solicitado; logs habituais dos serviços não registram conteúdo de notas. Fixtures do smoke são sintéticas.
# Complemento de configuração — 2026-12-05

Com `R2_VAULT_ROOT` preenchida, prefixar o caminho reservado do smoke com essa raiz.
O argumento `--user-id`, a inferência esperada profissional/nexus/note/null e a política
de criação condicional/limpeza permanecem os mesmos. O CLI usa o parser configurado
também para relatar PathMetadata; vazio/ausente preserva o caminho original.

