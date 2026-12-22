# Tasks: Revolta do Conhecimento (`knowledge-revolt`)

> feature: knowledge-revolt

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Pesquisa](research.md)

## T-001 — Estender `roll-dispatcher` com `requestSingleCheck` para testes individuais d20 [concluida]

- Refs: US-039, AC-043
- Arquivos: src/features/roll-dispatcher/config.ts, src/features/roll-dispatcher/rules.ts, src/features/roll-dispatcher/adapter.ts, src/features/roll-dispatcher/index.ts, src/main.ts
- Notas: Extensão 100% aditiva preservando `requestContestedSkillRoll` e todos os critérios `AC-031`..`AC-037`.

## T-002 — Criar configuração e motor puro de regras de `knowledge-revolt` [concluida]

- Refs: US-036, US-037, US-040, AC-038, AC-039, AC-040, AC-041, AC-045
- Arquivos: src/features/knowledge-revolt/config.ts, src/features/knowledge-revolt/rules.ts
- Notas: Sem referências globais do Foundry (`P-003`), `UI_TEXT` em PT-BR diegético sem termos `gm_truth` (`P-012`, `P-014`). Sussurros Reveladores estritamente limitado a `+1d4` no primeiro ataque da rodada no total.

## T-003 — Registrar contrato `.et-knowledge-revolt-card` no Design System [concluida]

- Refs: US-040, AC-045
- Arquivos: src/features/design-system/agentic-tokens.ts, styles/design-system/chat.css
- Notas: Seguir contrato `chat-feature-card` (`background: transparent; border: none; padding: 0.5rem 0.75rem`), zero hex hardcoded, apenas tokens CSS (`P-011`).

## T-004 — Implementar adaptador Foundry, auto-provisionamento e ciclo de vida de `knowledge-revolt` [concluida]

- Refs: US-037, US-038, US-039, AC-040, AC-041, AC-042, AC-044
- Arquivos: src/features/knowledge-revolt/adapter.ts, src/features/knowledge-revolt/index.ts, src/main.ts
- Notas: Auto-provisiona Ator-Molde e Macro (idempotente), spawna token desvinculado `0.5×0.5`, aplica/remove Active Effect de desvantagem em INT, gerencia iniciativa multi-cena, injeta botão no card da tabela, controla Sussurros Reveladores 1x/rodada e executa Desafio Mental / Estudar Agarrado via `requestSingleCheck`.

## T-005 — Escrever suíte de testes unitários, integração e guardrails [concluida]

- Refs: US-036, US-037, US-038, US-039, US-040, AC-038, AC-039, AC-040, AC-041, AC-042, AC-043, AC-044, AC-045
- Arquivos: tests/knowledge-revolt.test.ts, tests/roll-dispatcher.test.ts, tests/principles.test.ts
- Notas: Cobrir cada `@spec:AC-038`..`AC-045` e validar `@principle:P-003`, `P-011`, `P-013`, `P-014`.

## T-006 — Validar testes, build de produção e auditoria `onp-spec` [concluida]

- Refs: US-036, US-037, US-038, US-039, US-040, AC-038, AC-039, AC-040, AC-041, AC-042, AC-043, AC-044, AC-045
- Arquivos: dist/endless-tower.js
- Notas: Executar `npm test`, `npm run build`, `onp-spec verify knowledge-revolt` e `onp-spec audit --ci` com exit code 0.

## T-007 — Tornar card de invocação secreto para o GM e adicionar features de controle na ficha da criatura [concluida]

- Refs: US-038, US-039, AC-039, AC-042, AC-046
- Arquivos: src/features/knowledge-revolt/config.ts, src/features/knowledge-revolt/rules.ts, src/features/knowledge-revolt/adapter.ts, src/features/knowledge-revolt/index.ts, styles/design-system/chat.css, tests/knowledge-revolt.test.ts
- Notas: Card inicial enviado com `whisper` para GM, 3 itens de controle acionáveis na ficha interceptados em `preUseItem`/`preUseActivity`/`preItemRoll` e ajuste de quebra de linha nos botões do card.
