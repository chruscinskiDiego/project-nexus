# Contrato das ferramentas MCP

**Estado**: contrato implementado e validado pelas suítes locais; aceite operacional T065 concluído com evidência do operador e conferência somente de leitura. Schemas de referência: [mcp-tools.schema.json](mcp-tools.schema.json). Transporte: [mcp-http.openapi.json](mcp-http.openapi.json).

## Regras comuns

A identidade e o escopo vêm somente do McpAuthContext do guard. Todas as três ferramentas são descobertas por tools/list, inclusive para token read-only ou write-only; descoberta não concede permissão de executar. Os argumentos são objetos estritos: campos desconhecidos geram INVALID_INPUT e são excluídos da auditoria. Strings são aparadas antes de validar seus limites. Ambiente é normalizado para lowercase antes da autorização; projeto conserva case e é filtro exato.

As definições executáveis são schemas Zod4 em packages/shared, reexportados pelo index. Os JSON Schemas deste diretório documentam esses contratos; datas reais, autorização, máximo operacional e invariantes entre campos exigem refinamentos runtime compartilhados.

| Tool          | Input schema      | Output schema de sucesso | Permissão |
| ------------- | ----------------- | ------------------------ | --------- |
| search_memory | SearchMemoryInput | SearchMemoryResult       | read      |
| log_work      | LogWorkInput      | LogWorkResult            | write     |
| list_projects | ListProjectsInput | ListProjectsResult       | read      |

Cada sucesso produz `isError:false`, `structuredContent` com o objeto validado e `content:[{type:"text",text:JSON.stringify(objeto,null,2)}]`. Os dois conteúdos representam os mesmos dados. Essa combinação preserva o texto solicitado e a validação de outputSchema do SDK. Erro de ferramenta usa `isError:true` e conteúdo textual com McpToolErrorPayload, sem structuredContent de sucesso.

## search_memory

**Descrição**: Busca informações relevantes na memória semântica do usuário, incluindo notas, arquitetura, reuniões e registros diários. Use list_projects quando precisar descobrir nomes exatos de ambientes ou projetos.

Input: query2–1.000 caracteres; environment1–60, project1–100 e docType opcionais; limit inteiro1–20; minSimilarity0–1. Ambos os números devem ser finitos. Ausência de limit/corte usa configuração. `limit > min(20,MCP_MAX_SEARCH_LIMIT)` gera INVALID_INPUT, sem clamp silencioso. Default acima do máximo efetivo impede inicialização da aplicação.

Sucesso `{count,matches}`. Cada match contém documentId UUID, title, r2Key, environment, project ou null, docType, docDate ou null, headingPath ou null, content e similarity. Count coincide com a quantidade de matches, limitada pelo limite efetivo. A similaridade exibida é arredondada depois do corte; por ser número JSON, `0.7` representa precisão de quatro casas sem exigir a string `0.7000`.

Filtros obrigatórios simultâneos: usuário autenticado, status indexed e ambiente permitido; filtros explícitos são adicionais. Nenhum filtro fornecido remove os obrigatórios. Um resultado corresponde a um chunk, não a uma nota inteira; múltiplos matches podem ter o mesmo documentId.

Exemplo de input:

```json
{ "query": "Como o Nexus evita embeddings duplicados?", "environment": "pessoal", "limit": 5 }
```

Sem correspondências: sucesso com `{"count":0,"matches":[]}`. Não baixar automaticamente o corte. Falha de dependência: SEARCH_UNAVAILABLE, sem anunciar lista vazia.

## log_work

**Descrição**: Registra um resumo de trabalho, decisão ou anotação no diário do ambiente, na data indicada ou na data atual do fuso configurado, salvando o arquivo e indexando imediatamente na memória.

Input: summary3–8.000, environment1–60 obrigatório, project1–100 opcional, date YYYY-MM-DD opcional e tags até20 strings não vazias. Data precisa existir no calendário gregoriano dos anos0001–9999. Campos summary/project podem conter conteúdo textual; não são usados para construir o caminho. O ambiente é autorizado antes de formar o caminho e permanece sujeito às regras de caminho do parser.

Data omitida e horário usam um único instante no fuso configurado; data explícita controla só o dia do arquivo. Retry interno de conflito conserva a mesma entrada/instante.

Sucesso: r2Key e relativePath do usuário, date, environment normalizado, project do input ou null, createdNewFile boolean e indexedChunks=totalChunks do resultado de ingestão. Sucesso exige PUT confirmado e ingestão indexed/skipped. Não repetir append para recuperar falha de ingestão.

Exemplo de input:

```json
{
  "summary": "Validado o diff incremental do Nexus: duas seções reaproveitadas e apenas uma seção recebeu embedding novo.",
  "environment": "pessoal",
  "project": "nexus",
  "tags": ["mvp", "validacao"]
}
```

**Projeto**: a entrada possui contexto de projeto no subtítulo, mas o diário é único por ambiente/data. Não sobrescrever frontmatter.project. Diário novo sem projeto global é buscado por ambiente, não pelo filtro project. Isso deve constar da descrição complementar/guia para o assistente.

**Concorrência**: lock ocupado gera DAILY_LOG_BUSY antes de I/O de objeto; é permitido tentar nova invocação depois que outra termina. Escrita condicional evita sobrescrever uma versão alterada por terceiros. No máximo três ciclos CAS para conflito definitivo. Retorno desconhecido de escrita não pode ser convertido em retry automático da entrada.

## list_projects

**Descrição**: Lista os ambientes autorizados e os projetos existentes na memória do usuário, com quantidade de documentos indexados e data da última atualização.

Input: objeto, environment1–60 opcional. `{}` é válido. Sucesso `{allowedEnvironments,projects}`. Cada projeto contém environment, project, documentCount e lastUpdatedAt ISO. A lista de ambientes reflete o token inteiro mesmo quando um filtro limita projects.

Somente documents indexed do proprietário e dos ambientes permitidos contribuem. project null é excluído. Contar documentos, não chunks; ordenar environment ASC e última atualização DESC. Ausência de grupos retorna projects vazio, sem erro nem projeto inventado.

Exemplo de input:

```json
{ "environment": "pessoal" }
```

## Erros de ferramenta

O JSON textual de um retorno isError tem a forma:

```json
{
  "error": {
    "code": "INDEXING_FAILED",
    "message": "O diário foi salvo, mas a indexação não foi confirmada. Reindexe a nota existente antes de repetir o registro.",
    "stage": "ingestion",
    "retryable": false,
    "saved": true,
    "indexed": false,
    "relativePath": "Notas - Project Nexus/pessoal/diario/2026/2026-12-06.md",
    "r2Key": "00000000-0000-4000-8000-000000000001/Notas - Project Nexus/pessoal/diario/2026/2026-12-06.md"
  }
}
```

UUID/caminho acima são exemplos sintéticos. Não usar conteúdo real da nota, stacktrace ou erro bruto no message.

| code                    | stage              | Semântica                                                                      | Retry da mesma escrita                                         |
| ----------------------- | ------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| INVALID_INPUT           | validation         | Schema, data, campos desconhecidos ou limite efetivo inválidos                 | Corrigir input; não foi iniciado domínio                       |
| PERMISSION_DENIED       | authorization      | Falta read/write exigido                                                       | Não; usar credencial adequada                                  |
| ENVIRONMENT_NOT_ALLOWED | authorization      | Ambiente explícito não autorizado                                              | Não; corrigir escopo                                           |
| DAILY_LOG_BUSY          | lock               | Outra chamada mantém lock ou pool de locks não disponibilizou conexão no prazo | Pode iniciar nova invocação depois; saved:false                |
| DAILY_LOCK_LOST         | lock               | Conexão de lock perdeu a garantia durante a operação                           | Não repetir automaticamente; saved depende do estágio          |
| DAILY_LOG_CONFLICT      | write              | Três conflitos CAS definitivos                                                 | Nova invocação manual após conferir concorrência; saved:false  |
| DAILY_NOTE_INVALID      | read               | Nota incompatível, YAML inválido ou ETag não utilizável                        | Corrigir nota/condição; sem PUT confirmado                     |
| STORAGE_UNAVAILABLE     | read ou write      | Leitura falhou ou gravação foi definitivamente recusada                        | Retry só se comprovadamente sem efeito de escrita              |
| WRITE_OUTCOME_UNKNOWN   | write              | Não é possível afirmar se o PUT foi gravado                                    | Não; saved:null e conferir objeto antes de repetir             |
| INDEXING_FAILED         | ingestion          | Arquivo salvo e indexação não confirmada                                       | Não repetir log_work; saved:true, indexed:false; usar ingestão |
| SEARCH_UNAVAILABLE      | search             | Falha no embedding ou na consulta                                              | Pode repetir a consulta                                        |
| PROJECTS_UNAVAILABLE    | projects           | Falha ao listar dados indexados                                                | Pode repetir a listagem                                        |
| INTERNAL_ERROR          | output ou internal | Erro interno ou saída incompatível                                             | Mensagem genérica; não inferir ausência de efeito              |

`retryable` diz se é seguro iniciar de novo a mesma operação sem risco conhecido de duplicar escrita. Em erro de validação/autorização é false; busy/conflito definitivo é true; falhas de leitura podem ser true; erro de indexação, lock perdido após escrita ou PUT ambíguo é false. A instrução de reindexar não é retry de log_work.

`saved` e `indexed` são opcionais em ferramentas de leitura e em recusas anteriores à escrita. Quando o estágio do diário importa: saved:false se nenhuma escrita pôde ter ocorrido, true se PUT confirmado, null se resultado desconhecido. indexed:false informa que a ferramenta não confirmou atualização do índice, sem afirmar que nenhum processamento chegou a ocorrer. Caminhos só são incluídos depois de contexto/ambiente/caminho autorizados.

Erros de ferramenta usam resposta HTTP200 com resultado MCP isError. Erros de transporte/envelope, método desconhecido ou autenticação não se disfarçam como sucesso da tool; estão no [contrato HTTP](mcp-http.openapi.json).

## Auditoria observável

Uma linha/tentativa por invocação core conhecida com envelope válido, incluindo input de negócio inválido e permissão/escopo negados. Não auditar ferramentas desconhecidas como core, nem initialize/tools/list/notificações como chamadas de domínio.

Payload `{arguments,isError,resultCount}`: argumentos por lista de campos/tipos conhecidos, campos desconhecidos descartados, strings truncadas a2.000 e padrões reconhecíveis de segredo mascarados. resultCount é matches.length, projects.length ou1 para log_work bem-sucedido; zero em erro. latencyMs inteiro não negativo, calculado antes da gravação do próprio log. Falha de auditoria mantém o resultado principal e produz aviso sanitizado, sem promessa de log posterior.
