<!-- onp-spec:documentation-contract=v1 -->

# PRD: Unificação do Sistema de Rolagens ao Midi-QoL (`midi-roll-system-unification`)

> feature: midi-roll-system-unification
> status: revisado

[ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)

## Pedido original do cliente

> As rolagens de teste contestado atualmente estão usando necessariamente o epic rolls. Eu quero que use o sistema de rolagem que estiver configurado no midqol, isto porque eu tenho uma feature que permite alternar entre modos de rolagem e quero que todas as features de rolagem (exceto quando explicitamente mencionado) use o mesmo sistema, assim, não há conflitos de correção e expectativas erradas.

- **Origem e data**: Solicitação direta do usuário no chat do projeto em `2026-12-03`.

## Problema, público e contexto

No módulo Endless Tower, a feature `critical-encounter` ("Julgamento da Torre") já oferece ao Mestre alternância dinâmica do sistema de rolagens do Midi-QoL (`ConfigSettings.playerRollSaves`) entre **Monk's Token Bar (`mtb`)** (uso cotidiano) e **Ripper's Epic Rolls 5e (`rer`)** (combates críticos / Julgamento da Torre), através de botões no Combat Tracker, no Combat Dock e pela API pública (`getRollSystem`, `setRollSystem`, `toggleRollSystem`).

Entretanto, `combat-maneuvers` chamava `ui.EpicRolls5e.requestRoll` diretamente (decisão anterior registrada em [`../combat-maneuvers/adr.md`](../combat-maneuvers/adr.md) e [`../combat-maneuvers/spec.md#AC-026`](../combat-maneuvers/spec.md)), ignorando a configuração ativa do Midi-QoL.

**Impacto observado / interpretação técnica**:
- Em situações cotidianas nas quais o Mestre alternou o Midi-QoL para Monk's Token Bar (`mtb`), manobras contestadas ainda abriam a tela do Epic Rolls 5e, causando expectativa errada de interface e divergência nas correções visuais e de fluxo da mesa.
- O desacoplamento centralizado em `src/features/roll-dispatcher/` elimina chamadas diretas espalhadas para `EpicRolls5e` e `MonksTokenBar` e garante aderência automática para `combat-maneuvers` e futuras features de rolagem d20 (Princípio `P-013`).

**Público-alvo**:
- **Mestre (GM)**: espera que toda rolagem interativa d20 respeite o modo atualmente selecionado no painel/toggle do Midi-QoL (`mtb` ou `rer`).
- **Jogadores**: veem consistência visual entre pedidos de salvaguarda/perícia do Midi-QoL e disputas contestadas de manobras.

## Resultados desejados e métricas

- **Resultado para o cliente**: Ao alternar o sistema de rolagem do Midi-QoL (por exemplo via `api.toggleRollSystem()` ou Combat Tracker), as disputas contestadas de manobras passam imediatamente a usar o sistema configurado (`mtb`, `rer`, ou fallback nativo D&D 5e).
- **Linha de base observada (`2026-12-03`)**: 100% das disputas contestadas em `src/features/combat-maneuvers/adapter.ts` tentam `ui.EpicRolls5e.requestRoll` independentemente de `ConfigSettings.playerRollSaves`.
- **Meta de curto prazo**: 0 chamadas diretas a `EpicRolls5e` ou `MonksTokenBar` fora de `src/features/roll-dispatcher/`, verificado estaticamente em 100% dos arquivos `src/features/**/*.ts` pelo guardrail `@principle:P-013`.
- **Critério de validação em testes**: 6/6 critérios de aceite (`AC-031` a `AC-036`) provados com Vitest + 0 erros no `onp-spec audit --ci`.
- **Lacuna de telemetria em produção**: Sem coleta automática de latência/erro em sessões reais do Foundry; testes automatizados validam resolução de motor, construção de payloads, roteamento por socket GM/jogador e fallback seguro. Experimento sugerido pós-implantação: validar uma rodada de `Manobra: Agarrar` em `mtb` e outra em `rer` no mundo local do Foundry v13.

## Requisitos e prioridades

| Requisito | Palavras do cliente / origem | Prioridade | Critérios na spec |
|---|---|---|---|
| Ler configuração ativa do Midi-QoL (`playerRollSaves`) | "use o sistema de rolagem que estiver configurado no midqol" | Alta | `AC-031` |
| Suporte completo a disputa contestada via Monk's Token Bar (`mtb`) com escolha prévia de defesa | "use o mesmo sistema... Manter diálogo de escolha do defensor e enviar card contestado pronto no chat (`silent: true`)" (`ask_question` A2, `2026-12-03`) | Alta | `AC-032`, `AC-033` |
| Suporte preservado a Epic Rolls 5e (`rer`) e fallback nativo D&D 5e | "alternar entre modos de rolagem" | Alta | `AC-034`, `AC-035` |
| Centralização e bloqueio constitucional para futuras features (`P-013`) | "todas as features de rolagem (exceto quando explicitamente mencionado) use o mesmo sistema" (`ask_question` A1, `2026-12-03`) | Alta | `AC-036` |
| Fluxo obrigatório `onp-spec-driven` em todos os chats | "espero que todos os chats deste projeto usem essa skill" + `.agents/rules/onp-spec-gate.md` | Alta | `T-002`, `T-006` |
| Broadcast defensivo para todos os `OWNER`s e `GM`s | "o prompt só aparece pro GM, sendo que deve aparecer para cada jogador que for Owner e pros gamemasters" (`2026-12-03`) | Alta | `AC-037` |

## Escopo e exclusões

### No escopo
- Criação do Vertical Slice `src/features/roll-dispatcher/` (`config.ts`, `rules.ts`, `adapter.ts`, `index.ts`) seguindo `P-003` e `P-012`.
- Adaptação de `src/features/combat-maneuvers/adapter.ts` para usar exclusivamente `requestContestedSkillRoll` de `roll-dispatcher`.
- Suporte a despacho de `MonksTokenBar.requestContestedRoll` tanto quando iniciado pelo GM quanto quando iniciado por um jogador (via relay de socket para o GM ativo, com fallback nativo caso não haja GM ativo).
- Inclusão do Princípio `P-013` em `.spec/constituicao.md` e reforço de `.agents/rules/onp-spec-gate.md`.
- Exposição de `getActiveRollEngine` e `requestContestedSkillRoll` na API pública em `src/main.ts`.

### Exclusões explícitas (confirmadas em pesquisa do codebase)
- Rolagem utilitária `new Roll("1dc")` em `src/features/abracado-pelo-destino/` (cara ou coroa fora de d20).
- Rolagem utilitária `new Roll("1d4 - 1")` em `src/features/sensorial-deturpation/` (seleção aleatória de sentido).
- Rolagem de tabelas críticas `RollTable.draw()` e `Midi-QoL` saves próprios em `src/features/critical-encounter/` (não são testes d20 interativos iniciados pelo Endless Tower; `critical-encounter` é o controlador que alterna `ConfigSettings.playerRollSaves`).
- Reescrita de documentos históricos em `../combat-maneuvers/` (preservados intactos conforme `preservacao.md`).

## Regras de produto e domínios

- **Domínios afetados**:
  1. `combat-maneuvers` ([`../combat-maneuvers/adr.md`](../combat-maneuvers/adr.md), [`../combat-maneuvers/spec.md#AC-026`](../combat-maneuvers/spec.md)) — antes acoplado diretamente ao Epic Rolls 5e; passa a delegar ao `roll-dispatcher`.
  2. `critical-encounter` (`src/features/critical-encounter/`) — permanece sendo a fonte que escreve `midi-qol.ConfigSettings.playerRollSaves`; passa a influenciar automaticamente as manobras sem alteração em seu código.
  3. Constituição do projeto ([`.spec/constituicao.md`](../../constituicao.md)) — adiciona `P-013`, mantendo `P-001`..`P-012`.
- **Invariantes preservados**:
  - Empate favorece o defensor (`determineContestWinner`).
  - Validações de alcance e tamanho, timeout de 30s na escolha do defensor, efeitos do Sequencer (`P-004`) e política HITL de Desarmar (`P-007`).

## Dependências, riscos e suposições

- **Dependências externas**: `midi-qol` (`13.0.54+`), `monks-tokenbar` (`ContestedRoll` / `game.MonksTokenBar.requestContestedRoll`), `epic-rolls-5e` (`5.1.3+`, `ui.EpicRolls5e.requestRoll`), sistema `dnd5e` (`actor.rollSkill`).
- **Riscos**: `MonksTokenBar.requestContestedRoll` exige permissão de GM ou configuração `allow-roll`, além de atualizar flags da mensagem de chat no cliente do GM (mitigado por relay de socket ao GM ativo + timeout/fallback nativo).
- **Suposições registradas**: `ASM-031` (em `mtb`, `fastForward: false` por padrão para permitir interação no card do chat) e `ASM-032` (reforço de `.agents/rules/onp-spec-gate.md`).

## Validação com o cliente

- **Pergunta 1 (`ask_question` em `2026-12-03`)**: Governança da alteração que impacta `ADR-001` e `AC-026` de `combat-maneuvers`.
  - *Resposta literal do cliente*: `"(Recommended) Preservar docs antigos, criar nova spec (--grande) + Princípio P-013 na Constituição"`.
- **Pergunta 2 (`ask_question` em `2026-12-03`)**: Fluxo de UX quando Midi-QoL estiver usando Monk's Token Bar (`mtb`).
  - *Resposta literal do cliente*: `"(Recommended) Manter diálogo de escolha do defensor (Atletismo vs Acrobacia) e enviar card contestado pronto no chat (silent: true)"`.
- **Data da aprovação**: `2026-12-03`.
