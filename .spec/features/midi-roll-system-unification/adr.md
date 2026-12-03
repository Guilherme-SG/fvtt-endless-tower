<!-- onp-spec:documentation-contract=v1 -->

# ADR: Centralização do Despacho de Rolagens d20 pelo Sistema do Midi-QoL

> feature: midi-roll-system-unification
> status: revisado

[PRD](prd.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)

## Identificação e contexto

- **Decisão**: ADR-002 — Criação do Vertical Slice `src/features/roll-dispatcher/` para resolução dinâmica do sistema de rolagem configurado no Midi-QoL (`mtb` / `rer` / `native`), com relay de socket ao GM ativo para Monk's Token Bar e guardrail constitucional `P-013`.
- **Responsáveis**: Equipe Endless Tower & Antigravity Agent.
- **Data**: `2026-12-03`.
- **Domínio**: Orquestração de rolagens d20 interativas, `combat-maneuvers` e integração com `midi-qol`, `monks-tokenbar` e `epic-rolls-5e`.
- **Requisitos atendidos**: Pedido explícito do cliente para respeitar o sistema configurado no Midi-QoL em testes contestados e padronizar futuras features de rolagem (`US-031` a `US-034`, `AC-031` a `AC-036`).

## Restrições e regras anteriores

- **Restrições preservadas**:
  - `P-001` (toda exigência com prova executável `@spec:AC-xxx`), `P-003` (Vertical Slices + `rules.ts` puro), `P-004` (reversibilidade visual), `P-007` (HITL em inventário no Desarmar), `P-008` (HITL para commits), `P-011` (zero `style=` inline), `P-012` (código/logs em Inglês e `UI_TEXT` em PT-BR).
  - Regras de alcance/tamanho, seleção prévia de perícia pelo defensor com timeout de 30s e desempate a favor do defensor definidos em [`../combat-maneuvers/spec.md`](../combat-maneuvers/spec.md).
- **Decisão anterior substituída parcialmente**:
  - [`../combat-maneuvers/adr.md`](../combat-maneuvers/adr.md) (`ADR-001`) e [`../combat-maneuvers/spec.md#AC-026`](../combat-maneuvers/spec.md) determinavam uso incondicional de `ui.EpicRolls5e.requestRoll` em disputas contestadas. Por força desta `ADR-002` (mantendo o documento histórico original preservado conforme [`preservacao.md`](../../../.agents/skills/onp-spec-driven/references/preservacao.md)), o motor deixa de ser fixo em Epic Rolls e passa a ser resolvido dinamicamente via `ConfigSettings.playerRollSaves` do Midi-QoL através de `roll-dispatcher`.

## Alternativas consideradas

| Alternativa | Benefício | Custo / Risco | Reversibilidade | Decisão |
|---|---|---|---|---|
| Manter Epic Rolls fixo em `combat-maneuvers` | Zero código novo | Viola o pedido do cliente e conflita com o toggle `mtb`/`rer` de `critical-encounter` | Alta | Rejeitada pelo cliente |
| Suportar `mtb` diretamente dentro de `combat-maneuvers/adapter.ts` | Menor número de arquivos criados | Duplica lógica de integração quando novas features de rolagem d20 forem adicionadas | Média | Rejeitada (`P-013`) |
| **Vertical Slice `src/features/roll-dispatcher/` + `P-013` (Adotada)** | Ponto único de verdade (`getActiveRollEngine`, `requestContestedSkillRoll`), testável em módulo puro e protegido contra regressões pelo `P-013` | Exige canal socket GM/jogador para `MonksTokenBar` quando iniciado por jogadores | Alta (cada feature apenas invoca `roll-dispatcher`) | **Aceita** |

## Decisão e justificativa

1. Criar `src/features/roll-dispatcher/` (`config.ts`, `rules.ts`, `adapter.ts`, `index.ts`).
2. `resolveConfiguredRollEngine` lê `midiConfig.playerRollSaves`:
   - `"mtb"` → usa Monk's Token Bar (`mtb`) se `game.MonksTokenBar.requestContestedRoll` estiver disponível; caso contrário faz fallback para `"native"`.
   - `"rer"` → usa Epic Rolls 5e (`rer`) se `ui.EpicRolls5e.requestRoll` estiver disponível; caso contrário faz fallback para `"native"`.
   - Qualquer outro valor (`"chat"`, `"none"`, etc.) ou Midi-QoL inativo → usa `"native"` (`actor.rollSkill`).
3. Para `mtb`, `combat-maneuvers` mantém o diálogo prévio de escolha do defensor (`Atletismo` vs `Acrobacia`) e envia `MonksTokenBar.requestContestedRoll` com `{ silent: true, fastForward: false, rollMode }` (convertendo `"publicroll"` → `"roll"`).
4. Quando o fluxo `mtb` é iniciado por um usuário não-GM, o cliente emite `ROLL_DISPATCHER_MTB_CONTESTED_REQUEST` pelo socket do módulo; apenas o GM ativo primário (`game.users.activeGM`) executa `requestContestedRoll` e devolve `ROLL_DISPATCHER_MTB_CONTESTED_RESULT` ao completar a disputa. Se não houver GM ativo, o adaptador notifica e aplica fallback nativo.
5. Adicionar o Princípio `P-013` à Constituição (`.spec/constituicao.md`) e validá-lo em `tests/principles.test.ts`.

## Consequências e riscos

- **Ganhos**: Alinhamento completo entre o alternador `mtb`/`rer` do `critical-encounter` e manobras de combate; blindagem arquitetural para qualquer nova feature d20; fallback seguro caso um módulo opcional seja desativado.
- **Riscos e mitigação** (detalhados no [TDD](design.md)):
  - Múltiplos GMs logados poderiam gerar cards duplicados no Monk's Token Bar → mitigado filtrando estritamente `activeGm.id === game.user.id`.
  - Jogador iniciar manobra sem GM conectado → mitigado verificando GM ativo antes do socket e realizando fallback imediato para rolagem nativa.

## Validade, revisão e substituição

Esta decisão permanece válida enquanto o Endless Tower operar sobre Foundry VTT v13 + D&D 5e v5+ com integração opcional a `midi-qol`, `monks-tokenbar` e `epic-rolls-5e`. Caso um novo motor (ex: Flash Rolls 5e `ftb`) venha a ser adotado pela mesa, bastará estender `roll-dispatcher` sem alterar os consumidores.

## Respostas e aprovação

- **Pergunta 1 (`ask_question` em `2026-12-03`)**: Como governar o impacto sobre `ADR-001` e `AC-026` de `combat-maneuvers`?
  - *Resposta literal*: `"(Recommended) Preservar docs antigos, criar nova spec (--grande) + Princípio P-013 na Constituição"`.
- **Pergunta 2 (`ask_question` em `2026-12-03`)**: Como conduzir a UX no Monk's Token Bar?
  - *Resposta literal*: `"(Recommended) Manter diálogo de escolha do defensor (Atletismo vs Acrobacia) e enviar card contestado pronto no chat (silent: true)"`.
- **Documentos afetados**: [`.spec/constituicao.md`](../../constituicao.md), `.spec/features/midi-roll-system-unification/*`, `src/features/combat-maneuvers/adapter.ts`, `src/main.ts`, `tests/principles.test.ts`, `.agents/rules/onp-spec-gate.md`.
