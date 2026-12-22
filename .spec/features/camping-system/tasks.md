<!-- onp-spec:documentation-contract=v1 -->

# Tasks: Sistema de Acampamento (`camping-system`)

> feature: camping-system

## T-001 — Completar especificação grande, atualizar escopo e registrar revisão de impacto [concluida]

- Refs: US-041, US-042, US-043, US-044, US-045, US-046, US-047, US-048, US-049
- Arquivos: .spec/features/camping-system/prd.md, .spec/features/camping-system/adr.md, .spec/features/camping-system/design.md, .spec/features/camping-system/research.md, .spec/features/camping-system/spec.md, .spec/features/camping-system/tasks.md, onpspec.config.json
- Notas: Documentos vinculados seguindo `governanca.md` e preservando artefatos históricos intactos (`preservacao.md`).

## T-002 — Estender `roll-dispatcher` para testes em grupo e atributos alternativos (`P-013`) [concluida]

- Refs: US-044, AC-052
- Arquivos: src/features/roll-dispatcher/config.ts, src/features/roll-dispatcher/rules.ts, src/features/roll-dispatcher/adapter.ts, src/features/roll-dispatcher/index.ts
- Notas: Adiciona `requestGroupCheckRoll`, `requestSingleCheckRoll`, batches por tipo/chave, relay socket MTB e hook `dnd5e.preRollSkill`/`dnd5e.preRollTool` para `abilityOverride`.

## T-003 — Registrar contrato `.et-camping-chat-card` e criar `styles/design-system/camping.css` (`P-011`) [concluida]

- Refs: US-049, AC-059
- Arquivos: src/features/design-system/agentic-tokens.ts, styles/design-system/chat.css, styles/design-system/camping.css, styles/design-system.css
- Notas: Usa exclusivamente tokens de `tokens.css`, prefixo `.et-camp-*`, zero hex hardcoded e bordas internas `<= 0.16` alpha.

## T-004 — Implementar configuração PT-BR/EN e motor puro do acampamento (`P-003`, `P-012`) [concluida]

- Refs: US-041, US-042, US-043, US-044, US-045, US-046, US-047, US-048, US-049, AC-047, AC-048, AC-049, AC-050, AC-051, AC-053, AC-054, AC-055, AC-056, AC-057, AC-058, AC-059
- Arquivos: src/features/camping/config.ts, src/features/camping/rules.ts
- Notas: Zero globais do Foundry em `rules.ts`; toda UI em `UI_TEXT` PT-BR mantendo nomes de magias e perícias/atributos em Inglês.

## T-005 — Implementar adaptador Foundry, janela ApplicationV2, botão `#players` e registro em `main.ts` [concluida]

- Refs: US-041, US-042, US-043, US-044, US-045, US-046, US-047, US-048, US-049, AC-047, AC-048, AC-049, AC-050, AC-051, AC-052, AC-053, AC-054, AC-055, AC-056, AC-057, AC-058, AC-059
- Arquivos: src/features/camping/adapter.ts, src/features/camping/index.ts, src/main.ts
- Notas: Gerencia World Settings multi-campanha, socket sync, entrega/revogação e preservação pós-`longRest()` dos Dados de Inspiração, e despacho exclusivo via `roll-dispatcher`.

## T-006 — Escrever suítes de testes (`camping` + `roll-dispatcher`) e validar build e `onp-spec audit --ci` [concluida]

- Refs: US-041, US-042, US-043, US-044, US-045, US-046, US-047, US-048, US-049, AC-047, AC-048, AC-049, AC-050, AC-051, AC-052, AC-053, AC-054, AC-055, AC-056, AC-057, AC-058, AC-059
- Arquivos: tests/camping.test.ts, tests/roll-dispatcher.test.ts
- Notas: Garante `@spec:AC-047`..`@spec:AC-059` sem skips e exit code 0 em `npm test`, `npm run build`, `onp-spec verify camping-system` e `onp-spec audit --ci`.

## Documentos relacionados

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Pesquisa](research.md)
