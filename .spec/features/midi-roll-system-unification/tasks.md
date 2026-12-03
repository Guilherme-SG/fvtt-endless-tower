<!-- onp-spec:documentation-contract=v1 -->

# Tasks: Unificação do Sistema de Rolagens ao Midi-QoL

> feature: midi-roll-system-unification

## T-001 — Definir configuração e motor puro do `roll-dispatcher` [concluida]

- Refs: US-031, US-032, AC-031, AC-032
- Arquivos: src/features/roll-dispatcher/config.ts, src/features/roll-dispatcher/rules.ts
- Notas: Segue estritamente `P-003` (zero globais do Foundry em `rules.ts`) e `P-012` (código em Inglês, `UI_TEXT` em PT-BR).

## T-002 — Formalizar princípio `P-013`, regra `onp-spec-gate.md` e escopo do `onp-spec` [concluida]

- Refs: US-034, AC-036
- Arquivos: .spec/constituicao.md, .agents/rules/onp-spec-gate.md, onpspec.config.json
- Notas: Adiciona `P-013` à Constituição mantendo documentos históricos de `combat-maneuvers` intactos conforme `preservacao.md`.

## T-003 — Implementar adaptador do `roll-dispatcher` (MTB GM/Socket, Epic Rolls e Fallback Nativo) [concluida]

- Refs: US-031, US-032, US-033, AC-031, AC-033, AC-034, AC-035
- Arquivos: src/features/roll-dispatcher/adapter.ts, src/features/roll-dispatcher/index.ts
- Notas: Suporta execução direta pelo GM e relay via socket ao `activeGM` quando iniciado por jogador; normaliza retornos `Roll | Roll[]` no modo nativo.

## T-004 — Integrar `combat-maneuvers` ao `roll-dispatcher`, registrar API em `main.ts` e atualizar docs [concluida]

- Refs: US-031, US-032, US-033, US-034, AC-033, AC-034, AC-035, AC-036
- Arquivos: src/features/combat-maneuvers/adapter.ts, src/main.ts, docs/COMBAT_MANEUVERS.md
- Notas: Remove chamadas diretas a `EpicRolls5e` de `combat-maneuvers` e expõe `getActiveRollEngine` e `requestContestedSkillRoll` na API pública sem quebrar contratos existentes.

## T-005 — Implementar testes executáveis (`AC-031`..`AC-036`) e guardrail constitucional `@principle:P-013` [concluida]

- Refs: US-031, US-032, US-033, US-034, AC-031, AC-032, AC-033, AC-034, AC-035, AC-036
- Arquivos: tests/roll-dispatcher.test.ts, tests/principles.test.ts
- Notas: Garante 100% dos critérios anotados com `@spec:AC-03x` e validação automática do princípio `P-013`.

## T-006 — Validar suíte, `onp-spec verify`/`audit --ci`, build de produção e sincronia no Foundry VTT [concluida]

- Refs: US-031, US-032, US-033, US-034, AC-031, AC-032, AC-033, AC-034, AC-035, AC-036
- Arquivos: src/features/roll-dispatcher/adapter.ts, src/features/combat-maneuvers/adapter.ts, src/main.ts
- Notas: Executa `npm test`, `npm run build`, `onp-spec verify` em todas as features, `onp-spec audit --ci` e copia `dist/endless-tower.js` para `D:\FoundryVTT\Data\modules\endless-tower\dist\`.

## T-007 — Corrigir broadcast do prompt defensivo para todos os Owners e GMs ativos [concluida]

- Refs: US-035, AC-037
- Arquivos: module.json, src/features/combat-maneuvers/rules.ts, src/features/combat-maneuvers/adapter.ts, src/features/combat-maneuvers/index.ts, tests/maneuvers.test.ts
- Notas: Habilita "socket": true no module.json, remove short-circuit por isOwner local, anexa socket listener também em Hooks.once("ready"), resolve todos os destinatários (isGM || ownership[id] === 3) e sincroniza fechamento de diálogos entre clientes.

## Documentos relacionados

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Pesquisa](research.md)
