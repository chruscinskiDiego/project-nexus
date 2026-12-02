# Validation — Spec 02: Auth, Usuários & Tokens MCP

**Implementação e testes automatizados**: 2026-12-01. **Aceite manual**: 2026-12-02. **Estado**: concluído, com confirmação manual do usuário. **Tarefas**: 60/60 concluídas.

## Entregue

- Google OAuth com perfil verificado, allowlist antes de mutações, vínculo inicial seed→subject real sem alterar UUID, recusa de identidades conflitantes e usuário inativo.
- Estado OAuth ligado ao navegador por cookie assinado, prazo de dez minutos, modo JSON/web preservado e destino configurado; callback reconhecido pelos metadados Nest, inclusive variantes de caixa/barra final.
- JWT HS256 com prazo validado, consulta atual do usuário e perfil administrativo; guards JWT/MCP exclusivos.
- Criação/listagem/revogação lógica de tokens por proprietário; segredo de 256 bits entregue uma vez, somente hash SHA-256 e prefixo persistidos; lista projeta os nove campos contratados sem selecionar hash.
- McpTokenGuard com join de usuário ativo, formato completo, hash, prazo e escopo validados; whoami retorna apenas contexto autenticado. Último uso é executado de forma assíncrona com aviso seguro em falha.
- CLI com configuração mínima banco+allowlist, transação de primeiro usuário/token, geração comum à API, saída após commit e fechamento do pool.

## Execuções e resultados

| Verificação | Resultado |
| --- | --- |
| Dependências na raiz/workspace | Instaladas; Passport 11.0.5 e JWT 11.0.2 compatíveis com NestJS 11/CommonJS; lockfile atualizado. |
| Build shared/API local | PASS; sem erros ou warnings de tipagem. |
| Testes unitários finais | 22/22 PASS. |
| Testes integrados finais | 13/13 PASS, com PostgreSQL/pgvector reais em bancos temporários. |
| Instalação limpa com Node v24.22.3 | npm ci, builds shared/API, 22 unitários e 13 integrações PASS. Cópia temporária sem .env removida ao final. |
| Geração Drizzle | Seis tabelas; “No schema changes, nothing to migrate”. |
| Integridade da fundação | Migration inicial/reaplicação, colunas/índices/constraints, health e shutdown PASS. Schema físico, migrations e constituição sem alterações. |
| Ignores | .gitignore/.dockerignore verificados; build temporário e arquivos sensíveis cobertos. Pacotes privados: sem publicação/npmignore adicional. Sem ESLint/Prettier/Terraform/Helm detectados. |
| Qualidade documental | Checklist requirements.md preservado em 16/16; nenhum marcador alterado pela implementação. |
| Hooks | .specify/extensions.yml ausente; nenhum before/after_implement a executar. |

Evidência estruturada da instalação limpa: [clean-verification.json](clean-verification.json). Após a prova limpa, os casos adicionais de cookie adulterado, dois contextos MCP e usuário removido também passaram nas suítes locais (22 unitários/13 integrações). Nenhuma dependência ou algoritmo mudou entre essas verificações.

Comandos executados:

```sh
npm install --save-exact @nestjs/passport@11 @nestjs/jwt@11 passport passport-google-oauth20 passport-jwt cookie-parser -w apps/api
npm install -D --save-exact @types/passport-google-oauth20 @types/passport-jwt @types/cookie-parser @types/express -w apps/api
npm run build -w apps/api
npm run test:unit -w apps/api
npm run test:integration -w apps/api
npm run db:generate
```

A instalação limpa executou npm ci e build de cada workspace numa cópia temporária com Node da .nvmrc. Não copiou .env; DATABASE_URL foi transmitida ao subprocesso sem impressão. Não foram iniciados servidores persistentes nem removidos dados/volumes de desenvolvimento.

## Provas por camada

| Camada | Evidência executada |
| --- | --- |
| Ambiente/contratos | Allowlist CSV normalizada e rejeição de qualquer item inválido; configurações API/seed/migration independentes; limites 2/80, arrays/defaults/UTC; TTL explícito seguro; erros sem valores. |
| OAuth/identidade | Estado ausente/adulterado/expirado e nonce diferente; query duplicada/cancelamento; cookie assinado adulterado; variante de caixa/barra; modo JSON/web e URL base; perfil não verificado; allowlist sem mutação; seed com UUID/tokens preservados; conflitos e quatro logins concorrentes. |
| JWT | Assinatura, prazo, payload e algoritmo; HS384/expirado/sub inválido recusados por HTTP; usuário inativo e troca de credencial rejeitados. |
| Administração | Dois usuários, body userId ignorado, hash sem segredo em persistência, projeção sem hash, lista ordenada incluindo expirado/revogado, 404 alheio/inexistente, UUID inválido, revogação repetida e auditoria preservada. |
| MCP | Dois usuários/contextos distintos, usuário removido/inativo, token revogado/expirado, JWT e formato inválido; instante exato de expiração, cabeçalho duplicado, escopo persistido inválido e query sem ampliar autorização. |
| Último uso | Update observado em banco com polling limitado a 3 s; acessos recusados não atualizam; rejeição só do update mantém sucesso, aviso constante e nenhuma rejeição assíncrona não tratada. |
| CLI | Comando npm real sem variáveis Google/JWT, defaults/normalização, entrega única, repetição com mesmo usuário, inativo, argumentos inválidos, duas emissões concorrentes, rollback de novo usuário quando uma constraint temporária impede emissão e pool encerrado. |
| Fluxo integrado/segredo | CLI→MCP→perfil Google controlado→JWT/me→criar token→MCP→revogar→401; captura de logs/erros sem token/hash, DB sem texto puro e falha de consulta 503 sem detalhes. |

Os tokens usados são sintéticos e permaneceram em memória/saída capturada pelos testes; este documento e o JSON de evidência não contêm segredos. Testes de indisponibilidade não desligaram o banco de trabalho. Uma constraint criada apenas em banco descartável provou rollback do CLI, sem bypass de produção.

## Definition of Done original

| Item | Estado |
| --- | --- |
| 1 — Instalação e builds sem erros de tipagem | PASS. |
| 2 — Google fora da allowlist403 sem criação | PASS: ausência de mutação coberta automaticamente; roteiro com provedor real confirmado pelo usuário em 2026-12-02. |
| 3 — Login autorizado/vínculo seed/JWT/me | PASS: integração automatizada e roteiro com provedor real confirmado pelo usuário em 2026-12-02. |
| 4 — POST/lista/hash/segredo único | PASS. |
| 5 — CLI gera usuário/token funcional | PASS. |
| 6 — whoami200 e matriz de recusas401 | PASS. |
| 7 — last_used_at persistido após sucesso | PASS. |

## Cobertura dos resultados

SC-001/SC-002 têm evidências automatizadas de admissão e identidade, complementadas pela confirmação do usuário sobre o roteiro com provedor real em 2026-12-02. SC-003–SC-009 são cobertos por bootstrap real, duas identidades, matriz de credenciais, segredo, revogação, último uso e testes independentes de cada camada. A taxa observada dos cenários automatizados é 35/35 testes aprovados; isso não é uma alegação de desempenho em produção ou substituto do login externo.

FR-001–FR-006: OAuth/JWT/identidade; FR-007–FR-011: contratos, emissão e administração; FR-012–FR-017: guard/contexto/uso/whoami; FR-018–FR-019: CLI; FR-020–FR-021: configuração compartilhada; FR-022–FR-023: instalação, builds, regressões e fronteira de escopo. Todos possuem implementação e evidência automatizada conforme a matriz de tasks.

## Gate constitucional após implementação

PASS para o código entregue: guards separados, propriedade e escopo derivados de credencial validada, segredo não persistido, Zod centralizado e TypeScript estrito. A substituição de seed é somente atribuição da primeira identidade Google real; nenhuma identidade real diferente é trocada por coincidência de e-mail. A constituição não foi emendada. Nenhum storage, pipeline, transporte/tool MCP ou frontend foi antecipado. Schema/migrations da Spec 01 preservados.

O aceite final combina as evidências automatizadas acima com a confirmação manual do responsável pelo projeto registrada a seguir. T057 e T060 foram concluídas em 2026-12-02.

## Aceite manual — T057 e T060

**Fonte**: relato do usuário nesta conversa em 2026-12-02, após receber o roteiro de configuração e testes: “Tudo rodou certo, como esperado”.

A confirmação foi registrada como aceite da execução do roteiro apresentado: configuração local, bootstrap e autenticação MCP, login Google autorizado e recusa da segunda conta fora da allowlist, JWT/perfil e listagem/revogação. O vínculo do seed e os resultados esperados constavam no roteiro. O retorno web também possui a evidência automatizada já registrada; não se atribui uma observação externa adicional a esse caso.

Não foram coletados logs, respostas HTTP, identificadores de contas ou segredos adicionais nesta etapa. A execução manual é evidência fornecida pelo usuário; o agente não repetiu o login Google nem reinspecionou credenciais. As evidências automatizadas e o relatório de instalação limpa mantêm a data original.

A ausência de configuração que bloqueava o aceite na execução anterior foi superada pelo relato de sucesso do usuário. Todas as 60 tarefas estão concluídas, sem pendências de aceite da Spec 02.
