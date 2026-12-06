# Specification Quality Checklist: Spec 04 — Pipeline de Ingestão (Genkit)

**Purpose**: Validar completude e qualidade dos requisitos antes do planejamento.
**Created**: 2026-12-05
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] Sem decisões novas de implementação além dos contratos técnicos solicitados e das restrições normativas existentes.
- [x] Foco no valor para usuários e operadores.
- [x] Cenários e resultados compreensíveis pela perspectiva dos atores.
- [x] Todas as seções obrigatórias completas e na ordem do template.

## Requirement Completeness

- [x] Nenhum marcador de esclarecimento pendente.
- [x] Requisitos testáveis e sem ambiguidade.
- [x] Critérios de sucesso mensuráveis.
- [x] Critérios de sucesso independentes de tecnologias específicas.
- [x] Cenários de aceite definidos para os fluxos previstos.
- [x] Casos de borda identificados.
- [x] Escopo claramente delimitado.
- [x] Dependências e premissas identificadas.

## Feature Readiness

- [x] Todos os requisitos funcionais têm critérios observáveis de aceite.
- [x] Cenários cobrem os fluxos principais e podem ser verificados separadamente.
- [x] Requisitos permitem verificar os resultados mensuráveis.
- [x] Detalhes técnicos restritos aos contratos explícitos, sem implementação nesta fase.

## Notes

- `[x]` significa critério de qualidade de requisitos revisado e satisfeito; não significa implementação concluída ou aceite real executado.
- A revisão genérica de ausência de detalhes técnicos considera a natureza desta solicitação: os contratos de Genkit, armazenamento, persistência, schemas, rotas, variáveis e comandos foram fornecidos pelo usuário ou pela constituição. A seção “Restrições fornecidas pelo usuário e pela constituição” os preserva sem introduzir código de aplicação. Esse critério não afirma que o documento inteiro seja livre de referências técnicas.
- Itens incompletos exigem atualização antes de `$speckit-clarify` ou `$speckit-plan`.

- Revisão concluída em 2026-12-05: 16/16 critérios satisfeitos, sem esclarecimentos bloqueantes. As premissas tornam explícitas as escolhas necessárias, sem presumir aceites reais.
- Conciliação do lote: “ingere sequencialmente somente notas elegíveis” mantém o recorte Markdown; “um resultado por objeto considerado” permite contar anexos e outros ignorados sem baixar ou processar seu conteúdo.
- Conciliação de falhas: “localizar o documento próprio pela chave válida antes das operações que podem falhar” cobre erro de leitura/parsing; o diagnóstico mínimo preenche os campos obrigatórios existentes sem transformar conteúdo inválido em indexado.
- Integridade revisada: FR-013–FR-015 e US3 exigem rollback, preservação dos trechos anteriores, retomada de documentos falhos e diagnóstico que não mascare indisponibilidade de banco.
- Contexto revisado: a raiz organizadora opcional da constituição 1.3.0 permanece parte do caminho físico; a validação de anexos opera na árvore lógica existente. Não se introduz gramática nova de caminhos.
- Semântica dos contadores revisada para distinguir skip, ignorado, publicação bem-sucedida e falha. Custos de chamadas externas antes de uma falha permanecem observáveis nos traces, sem aparecer como publicação concluída.
- Limite de tamanho revisado: parágrafo/código indivisível pode exceder a estimativa configurada; não se introduz corte fixo. Hash considera título e contexto, sem incluir posição ordinal.
- Compatibilidade do SDK e do Zod permanece verificação explícita do planejamento/implementação, sem afirmar que as chamadas solicitadas foram testadas nesta etapa.
- Força, código de saída do CLI, fallback exclusivamente diagnóstico, arquivos fora da raiz configurada, ausência de exclusão automática e limites de concorrência estão documentados em Assumptions.
- Verificação estrutural: template ativo resolvido pela pilha do Spec Kit; seções obrigatórias na ordem original; cinco histórias, 26 requisitos funcionais e nove critérios de sucesso com identificadores contíguos; sem placeholders; link e referência ativa de feature válidos.
- Pré e pós-execução: `.specify/extensions.yml` ausente; nenhum hook registrado para executar. Branch existente `feat/r2` preservada. `.specify/feature.json` aponta para `specs/004-pipeline-ingestao-genkit`.
- Não foram executados instalação de dependências, builds, testes de aplicação, ingestão real, chamadas de geração ou autofixes do projeto. Este trabalho é documental; esses aceites estão exigidos na especificação e continuam pendentes de implementação e evidência.
- Remediação aprovada em 2026-12-06: C1 tratado pela emenda constitucional 2.0.0, que autoriza somente manutenção manual com force=true explícito e registro no trace, preservando idempotência normal e proibindo acionamento implícito/automático. Referências normativas de spec/plan/tasks e contrato de serviço alinhadas; o PASS inicial do princípio IV sob 1.3.0 foi corrigido no plano, sem apagar o histórico.
- A1 tratado em T016: notas elegíveis .md/.MD têm expectativa indexed, separada dos casos ignored. T026/T030 exigem evidência do uso explícito de força no trace; as 63 tarefas permanecem pendentes de execução.

| Requisitos | Evidência de aceite na especificação |
| --- | --- |
| FR-001–FR-003 | US1.1, US4.3/US4.6; casos de elegibilidade, raiz e caminhos; SC-001/SC-006/SC-007. |
| FR-004–FR-007 | US1.2–US1.5; regras de divisão, cercas e hash; SC-002. |
| FR-008–FR-010 | US2.1–US2.7; semântica de resultados e força; SC-003/SC-004. |
| FR-011–FR-012 | US1.6, US3.4, US5.5; geração em lotes, consulta, validação numérica e testes isolados; SC-001/SC-005. |
| FR-013–FR-015 | US3.1–US3.6; transação, falha mínima e retomada; SC-005. |
| FR-016 | US4.7; operação de exclusão e dependentes; SC-009. |
| FR-017–FR-018 | US4.1/US4.5/US4.6, US5.1/US5.4; fluxo comum e tabela das rotas; SC-006/SC-008. |
| FR-019–FR-021 | US4.2–US4.4; schemas, invariantes dos contadores e consulta com contagem zero; SC-007/SC-009. |
| FR-022–FR-024 | US5.1–US5.4; tabela de ambiente, CLI, finalização e traces; SC-008. |
| FR-025–FR-026 | Testes independentes das cinco histórias e gates explícitos em “CLI, Developer UI e verificação da entrega”; evidências reais exigidas para SC-001–SC-009. |
