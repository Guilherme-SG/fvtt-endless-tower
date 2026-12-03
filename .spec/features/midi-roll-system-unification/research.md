<!-- onp-spec:documentation-contract=v1 -->

# Pesquisa de produto: Unificação do Sistema de Rolagens ao Midi-QoL

> feature: midi-roll-system-unification
> status: revisado

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md)

## Pergunta e hipótese

- **Pergunta**: Como garantir que `combat-maneuvers` e todas as futuras features de testes d20 no módulo Endless Tower utilizem exatamente o sistema de rolagem configurado no Midi-QoL (alternado entre Monk's Token Bar e Ripper's Epic Rolls 5e pelo `critical-encounter`), preservando compatibilidade tanto quando um jogador inicia a ação quanto quando o Mestre a inicia?
- **Hipótese falsificável**: Lendo `game.settings.get("midi-qol", "ConfigSettings")?.playerRollSaves` em um adaptador central (`src/features/roll-dispatcher/`) e roteando chamadas de Monk's Token Bar para o GM ativo via socket quando necessário, todas as disputas contestadas passam a respeitar o modo alternado sem perda de funcionalidade nem exposição de seletores indesejados.

## Concorrentes e alternativas

| Produto / alternativa | Comportamento observado | Fonte primária | Data da consulta | Limitações |
|---|---|---|---|---|
| Solução atual em `combat-maneuvers/adapter.ts` | Verifica apenas `ui.EpicRolls5e?.requestRoll` e cai para `actor.rollSkill` se ausente; ignora `midi-qol.ConfigSettings`. | `src/features/combat-maneuvers/adapter.ts#L669-L725` | `2026-12-03` | Quebra consistência quando a mesa está em `mtb`; viola a expectativa de alternância do Mestre. |
| Alternativa A: `if/else` local dentro de `combat-maneuvers/adapter.ts` | Suporta `mtb`/`rer` apenas dentro de `combat-maneuvers`. | Inspeção interna do repositório | `2026-12-03` | Não protege futuras features nem evita novas divergências citadas pelo cliente ("todas as features de rolagem"). |
| Alternativa B (Adotada): Vertical Slice central `roll-dispatcher` + Princípio `P-013` | Centraliza resolução (`mtb` \| `rer` \| `native`), construção de payload, relay de socket para GM no Monk's Token Bar e garante via guardrail em teste (`P-013`) que nenhuma feature chame `EpicRolls5e`/`MonksTokenBar` diretamente. | `D:\FoundryVTT\Data\modules\midi-qol\midi-qol.js` e `D:\FoundryVTT\Data\modules\monks-tokenbar\` | `2026-12-03` | Requer coordenação assíncrona via socket quando jogador dispara `MonksTokenBar` (mesmo padrão `timedExecuteAsGM` do próprio Midi-QoL). |

## Evidências e dados

Inspeção direta do código-fonte instalado no servidor local do Foundry VTT (`D:\FoundryVTT\Data\modules`) em `2026-12-03`:

1. **Midi-QoL (`D:\FoundryVTT\Data\modules\midi-qol\midi-qol.js`)**:
   - Linhas `31055-31066`: `playerRollSavesOptions` inclui `"none"`, `"nonePublic"`, `"noneDialogPublic"`, `"noneDialogPrivate"`, `"noneDialogSelf"`, `"noneDialogBlind"`, `"chat"`, `"mtb"` (Monk's Token Bar), `"ftb"` (Flash Rolls 5e), `"rer"` (Ripper's Epic Rolls).
   - Linhas `27462-27583`: O próprio Midi-QoL usa `timedExecuteAsGM("monksTokenBarSaves", ...)` quando o modo ativo é `mtb` para garantir que a criação e atualização do card no chat sejam orquestradas pelo cliente do Mestre, enquanto `rer` chama `ui.EpicRolls5e.requestRoll(...)`.
2. **Monk's Token Bar (`D:\FoundryVTT\Data\modules\monks-tokenbar\monks-tokenbar-api.js` e `apps/contestedroll.js`)**:
   - `monks-tokenbar-api.js#L58-L76`: `MonksTokenBarAPI.requestContestedRoll(request0, request1, options = {})`:
     - Verifica `if (!game.user.isGM && !setting("allow-roll")) return;` — ou seja, jogadores comuns **não conseguem** invocar a API diretamente se a configuração `allow-roll` estiver desativada no módulo.
     - Normaliza `options.rollmode = options.rollmode || options.rollMode || 'roll'`.
     - Quando `options.silent === true`, chama `await contestedroll.doRequestRoll()` (envia o card contestado direto no chat sem abrir a janela de configuração) e dispara `options.callback(result)` quando ambos os tokens completam a rolagem (`contestedroll.js#L650-L651`).
   - `contestedroll.js#L10-L12` e `#L249-L253`: Valores válidos de `rollmode` são `"roll"`, `"gmroll"`, `"blindroll"`, `"selfroll"`. O modo público do Foundry (`"publicroll"`) **não** é aceito diretamente como string e deve ser convertido para `"roll"`.
   - `contestedroll.js#L604-L631`: O `callback(result)` recebe `{ tokenresults: [{ id, uuid, roll, name, actor, passed }], passed: { id, result } }` onde `roll.total` contém o valor final da rolagem.
3. **Endless Tower (`src/features/`)**:
   - `critical-encounter/adapter.ts#L311-L355`: `getRollSystem()` retorna `config?.playerRollSaves === "rer" ? "rer" : "mtb"`.
   - Varredura completa via `git grep` em `src/`: apenas `combat-maneuvers` realizava testes d20 interativos com módulo externo; `abracado-pelo-destino` (`1dc`), `sensorial-deturpation` (`1d4 - 1`) e `critical-encounter` (`RollTable`) são utilidades não-d20.

## Viabilidade matemática e estatística

Não aplicável ao escopo de arquitetura/roteamento de API (não envolve experimento estatístico ou precificação; a validação é determinística via testes unitários e verificação de contrato de APIs instaladas).

## Proposta e alternativas ao pedido

- **Recomendação aplicada**: Criar `src/features/roll-dispatcher/` contendo:
  - `rules.ts` puramente funcional (`resolveConfiguredRollEngine`, `mapFoundryRollModeToMonks`, `buildMonksContestedPayload`, `buildEpicRollsContestedPayload`, `extractMonksContestedTotals`, `extractEpicRollsContestedTotals`).
  - `adapter.ts` que consulta `midi-qol.ConfigSettings`, verifica disponibilidade real dos módulos ativos, executa `mtb` (direto se GM, via socket para o GM ativo se jogador), `rer` (Epic Rolls 5e) ou fallback nativo (`actor.rollSkill`), normalizando retornos `Roll | Roll[]` do D&D 5e v5.
  - Guardrail constitucional `P-013` em `.spec/constituicao.md` e `tests/principles.test.ts` proibindo acesso direto a `EpicRolls5e` ou `MonksTokenBar` fora de `src/features/roll-dispatcher/`.

## Decisão e experimento

- **Resposta do cliente (`ask_question` em `2026-12-03`)**:
  - Opção escolhida 1: *"(Recommended) Preservar docs antigos, criar nova spec (--grande) + Princípio P-013 na Constituição"*.
  - Opção escolhida 2: *"(Recommended) Manter diálogo de escolha do defensor (Atletismo vs Acrobacia) e enviar card contestado pronto no chat (`silent: true`)"*.
- **Experimento de validação**: Execução determinística dos testes `@spec:AC-031`..`@spec:AC-036` e `@principle:P-013` simulando cliente GM, cliente jogador via socket, cancelamento do Epic Rolls, indisponibilidade de módulo e empate na disputa.
