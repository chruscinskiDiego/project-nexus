# Contrato de notas e caminhos

Versão: 1.0 (Spec 003). Referências: [spec](../spec.md), [modelo](../data-model.md), [pesquisa R-04–R-06](../research.md).

Complemento FR-027 (2026-12-05): `new NoteParserService(vaultRoot?)` aceita a raiz
organizadora explicitamente, com default vazio e sem ler ambiente/rede. O helper
`inferMetadataFromKey(r2Key, vaultRoot?)` e o método homônimo do serviço removem somente
o prefixo exato para inferir metadados; chave e relativePath físicos são preservados.
Uma raiz configurada recusa parsing de chaves fora dela. `buildVaultRelativePath` e
`buildDailyLogRelativePath` incluem a raiz nos caminhos gerados. API/CLI recebem
R2_VAULT_ROOT validada do shared, sem alterar o isolamento de storage por UUID.

## Entrada e elegibilidade

`parseMarkdownNote(r2Key: string, rawContent: string): ParsedNote` é síncrono e local. Valida UUID no primeiro segmento e exige caminho de arquivo; o chamador deve conferir se a chave pertence ao usuário autorizado antes de obter bytes do R2. `inferMetadataFromKey(r2Key)` retorna PathMetadata; `shouldIgnoreKey(r2Key)` classifica a elegibilidade. Regras de caminho pertencem a um helper único da API.

- Rejeitar `..` como segmento, inclusive após converter barras invertidas; não removê-lo como simples arquivo oculto.
- Ignorar segmentos iniciados por `.`, arquivos com sufixo `.tmp`, nome contendo `.conflict` e chaves terminadas em `/`. Correspondência de temporários/conflitos é sem distinção de caixa.
- Parser recusa chave ignorada com erro identificável; listagem simplesmente a omite. I/O direto conserva seu comportamento de ler/gravar caminhos válidos e não usa filtro para contornar validação de segurança.
- Markdown elegível usa extensão `.md` (comparação sem distinção de caixa para seleção); inferência de data segue exatamente a regex `.md` minúscula fornecida. Arquivo `_anexos/...` é anexo mesmo com extensão `.md` e não passa pelo parser nesta versão.
- Nota na raiz só é aceita com ambiente explícito válido. Ambiente inferido null é estágio intermediário, não saída de ParsedNote.

## Inferência determinística

| Campo | Regra |
| --- | --- |
| environment | Primeiro diretório relativo; normalizar Unicode NFD, remover marcas de acento, trim, minúsculas, substituir sequências de espaços por `-`; `_anexos` resulta em shared. |
| project | Se segundo diretório normalizado é projetos/projects e terceiro é diretório com arquivo abaixo, normalizar terceiro como ambiente; caso contrário null. |
| docType | daily-log se qualquer diretório normalizado é diario/daily; caso contrário note. |
| docDate | Nome exato `YYYY-MM-DD.md`, extraído por regex; caso contrário null. |
| title fallback | Primeiro H1 ATX fora de bloco cercado de código, aparado, ou filename sem extensão .md. |

Chave física, nome e conteúdo não sofrem normalização de slug. Não extrair projeto do nome de arquivo nem inferir architecture do nome arquitetura.md. Data não exige que o ano coincida com a pasta.

## YAML e validação

Aceitar nota sem frontmatter, frontmatter vazio e delimitador inicial puro `---` ou rotulado yaml/yml. O delimitador deve estar no início lógico do conteúdo (permitindo BOM); preservar a entrada original em rawContent. Cabeçalho iniciado e não fechado é erro, não ausência.

Usar somente engine YAML segura explícita. Abertura com outra linguagem, inclusive javascript/json, é recusada antes da biblioteca; engines de avaliação não podem ser invocadas. Raiz precisa ser mapping, não array/escalar. Sem conteúdo de cabeçalho, validar `{}`.

Contrato conhecido é exatamente o descrito no modelo: todos os seis campos opcionais, passthrough de extras, Date/string normalizados em date. Campos inválidos geram erro estruturado. `project: null` e `date: null` são valores explícitos. Nunca aplicar fallback com `??` nesses campos; testar presença/undefined separadamente.

| Frontmatter | Resultado efetivo |
| --- | --- |
| Ausente | Inferência de caminho, título H1/filename, tags []. |
| title válido | Prevalece sobre H1/filename. |
| environment/project/type/date válido presente | Prevalece individualmente sobre inferência. |
| project/date null | Saída null, mesmo se caminho inferir outro valor. |
| tags presente | Tags validadas na saída e em metadata. |
| tags ausente | Saída tags []; não sintetizar propriedade tags em metadata. |
| extras | Preservar nomes e estrutura de valores JSON; Date extra vira ISO completo; rejeitar incompatibilidades sem descartar campos. |

Aplicar a política de representação dos campos livres da spec em parse e serialize. Ciclos, não finitos, Date inválida, funções, símbolos, bigint, Map, Set, binários e undefined aninhado geram INVALID_NOTE_METADATA com caminho. Somente propriedades de primeiro nível com undefined são omitidas como ausentes na serialização; aliases não cíclicos são copiados. Passthrough do schema não dispensa essa validação operacional.

`metadata` exclui somente title, environment, project, type e date. `body` é o conteúdo após o cabeçalho sem trim adicional; `rawContent` é integral. Nenhum campo de nota redefine userId/r2Key efetivo.

## Serialização

`serializeMarkdownNote(frontmatter: NoteFrontmatterInput, body: string): string` valida entrada pelo mesmo schema, remove ausentes e conserva null/extras. Corpo normalizado é `body.trim() + '\n'`.

Usar overload de objeto de `matter.stringify`, com `{content: normalizedBody}`, dados e opções de YAML seguras. Adapta-se o exemplo de chamada da spec para impedir reinterpretação de um corpo literal que começa com `---`. Opções de dump fixas: indentação 2, noRefs true após validação anticiclo, skipInvalid false e sem ordenação obrigatória de propriedades. Não prometer preservar comentários do cabeçalho ou sua ordem ao reserializar.

Entrada equivalente à mesma ordem de propriedades produz bytes idênticos. Parse → serialize pode alterar apresentação e hash; serialize → parse preserva metadados normalizados e corpo normalizado, inclusive corpo que começa com separador Markdown.

## Hash e diário

`computeContentHash(rawContent: string | Buffer): string` usa SHA-256, UTF-8 para string e bytes originais para Buffer; saída hexadecimal minúscula de 64 caracteres. Sem trim, unificação CRLF/LF ou reserialização. Put e parser usam o mesmo utilitário Node da API.

`buildDailyLogRelativePath(environment: string, date: string): string` normaliza ambiente, recusa vazio, segmentos ocultos/separadores/traversal e valida data textual YYYY-MM-DD; retorna `{env}/diario/{year}/{date}.md`. Não adiciona UUID nem valida calendário além do contrato fornecido.

## Erros estruturados

| code | Causa | Conteúdo de diagnóstico |
| --- | --- | --- |
| INVALID_STORAGE_KEY | UUID, caminho ou traversal inválido | Campo/categoria, sem conteúdo bruto. |
| IGNORED_NOTE | Chave excluída pela elegibilidade | Motivo da exclusão. |
| UNSUPPORTED_NOTE | Binário/anexo ou extensão sem contrato Markdown | Categoria, sem tentar parsear bytes binários. |
| INVALID_FRONTMATTER | Linguagem proibida, YAML malformado, raiz não mapping ou campo inválido | issues com path e message; causa YAML sanitizada. |
| INVALID_NOTE_METADATA | Ciclo, tipo não JSON ou número não finito em extra | Caminho do campo. |
| MISSING_NOTE_ENVIRONMENT | Sem diretório de ambiente e sem override válido | Campo environment. |

Parser expõe erro de domínio `NoteValidationError` com code/issues, sem logs automáticos de rawContent ou segredos. Chamador HTTP futuro poderá mapeá-lo; não criar rota de parsing nesta spec. Storage traduz invalidez de chave para BadRequestException antes de I/O.

## Exemplos de aceite

- `{uuid}/profissional/projetos/nexus/arquitetura.md` sem cabeçalho: profissional, nexus, note, null.
- `{uuid}/profissional/diario/2026/2026-12-02.md`: profissional, null, daily-log, 2026-12-02.
- `{uuid}/pessoal/estudos/nota.md`: pessoal, null, note, null.
- Nota do diário com `type: meeting`, `project: null`, `date: null`: meeting/null/null, ambiente inferido preservado.
- Datas YAML `date: 2026-12-02` e `date: "2026-12-02"`: mesma saída 2026-12-02.
- `status: draft`, `aliases: [Apelido]` e tags válidas: campos preservados em metadata.
- Tentativa `---javascript`: erro antes de execução; teste verifica ausência de efeito colateral.
