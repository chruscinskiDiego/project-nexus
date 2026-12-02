# Contrato CLI — seed:token

**Workspace**: apps/api. **Execução**: raiz do monorepo. **Estado**: implementado e validado por subprocesso na Spec 02.

```sh
npm run seed:token -w apps/api -- \
  --email seu.email@gmail.com \
  --name "Notebook Principal" \
  --envs profissional,pessoal \
  --permissions read,write
```

`seed:token` deve executar `tsx src/scripts/seed-token.ts`. `preseed:token` deve construir @nexus/shared, pois os exports apontam para dist. A execução não inicia HTTP nem AppModule/strategies Google.

## Argumentos

| Flag | Obrigatória | Semântica |
| --- | --- | --- |
| --email | Sim | Trim/minúsculas, e-mail válido presente em ALLOWED_EMAILS. |
| --name | Sim | Nome do token, não do usuário; trim e comprimento 2–80. |
| --envs | Sim | CSV; cada item não vazio após trim, minúsculas e sem duplicatas. |
| --permissions | Não | CSV com read e/ou write, ao menos um; padrão read,write. Não inferir uma capacidade da outra. |

Parsing por node:util.parseArgs estrito. Flag desconhecida, repetida, sem valor, argumento posicional ou valor inválido resulta em código 1, antes de mutações. Não há flag de expiração, saída JSON, reativação ou recuperação de segredo nesta entrega.

## Configuração

Carregar .env da raiz por loadRootEnv; variáveis já presentes no processo têm precedência. SeedEnvSchema compartilhado exige DATABASE_URL e ALLOWED_EMAILS. Não exigir Google client secret, callback ou JWT para esse comando. A API, por outro lado, valida o ambiente completo.

## Persistência

1. Validar entrada/allowlist antes de conexão e gerar input conforme o mesmo schema da API.
2. Na transação, procurar usuário por e-mail normalizado, bloquear registro se presente e recusar inativo.
3. Se ausente, criar ativo com googleId exatamente `seed:<email>`, sem simular último login. Colisão concorrente exige releitura/checagem, não substituição de identidade real.
4. Emitir token pelo núcleo comum de emissão, com hash/prefixo e metadados. Usuário+token novos devem ser atômicos.
5. Depois de commit, apresentar segredo; erro antes de commit não imprime segredo nem deixa novo usuário órfão.

Repetição para e-mail existente ativo preserva identidade/perfil e cria novo token. Nenhum token anterior é revogado automaticamente.

## Saída e códigos

Depois de commit, stdout deve apresentar os rótulos `userId`, `tokenId`, `tokenPrefix`, `allowedEnvironments` e `Bearer Token`. Este último contém `Bearer nxs_live_<64 hex minúsculos>`. Apresentar aviso explícito: `Guarde este segredo agora. Ele não será exibido novamente.`

A apresentação intencional inicial é saída do comando, não log da aplicação. Não imprimir tokenHash, JWT, credenciais Google, URL de banco ou dump de objetos. Não há promessa de formato JSON nem de ordem exata dos rótulos; automação de teste pode reconhecê-los individualmente.

| Resultado | Exit code | Persistência/saída |
| --- | --- | --- |
| Sucesso | 0 | Usuário reutilizado/criado, token persistido; metadados e segredo uma vez. |
| Entrada/configuração/allowlist inválida | 1 | Sem mutação ou segredo; diagnóstico seguro em stderr. |
| Usuário inativo | 1 | Sem token/reativação; diagnóstico seguro. |
| Banco indisponível ou falha de emissão | 1 | Sem anúncio de sucesso; rollback de usuário+token novos; diagnóstico seguro. |

Pool é fechado em finally, inclusive quando houver falha. Definir process.exitCode após limpeza; não interromper stdout ou pool com process.exit antecipado.

## Verificação de contrato

Testar por subprocesso contra banco temporário: emissão, defaults, normalização, repetição, inativo, entrada inválida, flag duplicada, rollback e término sem handles de conexão. O token emitido deve autenticar GET /mcp/whoami. A captura de stdout permanece em memória no teste e não pode virar log ou artefato persistente com segredo.
