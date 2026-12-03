<!-- onp-spec:documentation-contract=v1 -->

# TDD: Unificação do Sistema de Rolagens ao Midi-QoL (`midi-roll-system-unification`)

> feature: midi-roll-system-unification
> status: revisado

[PRD](prd.md) · [ADR](adr.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)

## 1. Identificação e responsáveis

- **Autor / Responsável técnico**: Antigravity Agent (sob direção do mantenedor Guilherme-SG).
- **Data**: `2026-12-03`.
- **Versão**: `1.0.0`.
- **Estado da revisão**: Revisado com o cliente via `ask_question` (`2026-12-03`).

## 2. Contexto e sistema atual

O módulo Endless Tower possui duas integrações diretamente relacionadas a motores de rolagem:
1. `src/features/critical-encounter/` permite alternar `midi-qol.ConfigSettings.playerRollSaves` entre `"mtb"` (Monk's Token Bar) e `"rer"` (Ripper's Epic Rolls 5e) através de `CriticalEncounterManager.setRollSystem()` / `toggleRollSystem()`.
2. `src/features/combat-maneuvers/` executa testes contestados (Atletismo do atacante vs Atletismo ou Acrobacia do defensor) após validar alcance/tamanho e coletar a escolha de perícia do defensor via socket (`DEFENSE_PROMPT` / `DEFENSE_RESPONSE`).

Atualmente, `combat-maneuvers/adapter.ts` verifica apenas `ui.EpicRolls5e?.requestRoll` e, na ausência dele, usa `actor.rollSkill`. O modo configurado no Midi-QoL nunca é consultado.

## 3. Problema e motivação

Quando a mesa está operando em modo `mtb` (Monk's Token Bar), acionar qualquer manobra ainda invoca a UI cinematográfica do Epic Rolls 5e, quebrando a expectativa de consistência visual e comportamental criada pelo alternador de rolagem e dificultando ajustes de UI centrados no Monk's Token Bar.

Sem um despachante centralizado e um princípio constitucional executável (`P-013`), novas features de rolagem d20 repetiriam o acoplamento direto a módulos externos.

## 4. Escopo e não objetivos

### Entregas (cobertas por critérios `AC-031`..`AC-036`)
- Motor puro em `src/features/roll-dispatcher/rules.ts` (`AC-031`, `AC-032`).
- Adaptador Foundry em `src/features/roll-dispatcher/adapter.ts` com suporte a `mtb` (GM direto e Jogador → GM via socket), `rer` (Epic Rolls 5e) e `native` (`actor.rollSkill`) (`AC-033`, `AC-034`, `AC-035`).
- Migração de `src/features/combat-maneuvers/adapter.ts` para consumir `requestContestedSkillRoll` (`AC-036`).
- Exposição de `getActiveRollEngine` e `requestContestedSkillRoll` em `src/main.ts`.
- Adição do princípio `P-013` em `.spec/constituicao.md` com guardrail em `tests/principles.test.ts` e atualização de `.agents/rules/onp-spec-gate.md`.

### Não objetivos
- Alteração de rolagens utilitárias não-d20 (`abracado-pelo-destino` `1dc`, `sensorial-deturpation` `1d4 - 1`, `critical-encounter` `RollTable.draw()`).
- Suporte a `flash-rolls-5e` (`ftb`), que não está instalado no servidor Foundry do projeto (ver [Pesquisa](research.md)).
- Modificação de arquivos históricos em `.spec/features/combat-maneuvers/*`.

## 5. Solução e arquitetura

```
combat-maneuvers/adapter.ts
  └─▶ requestContestedSkillRoll(req, { attacker, defender })  [src/features/roll-dispatcher]
         ├─ resolveConfiguredRollEngine(midiConfig, availability)  [rules.ts - puro]
         ├─ case "mtb":
         │     ├─ se GM: game.MonksTokenBar.requestContestedRoll(req0, req1, { silent: true, fastForward: false, rollMode, callback })
         │     └─ se Jogador: socket "ROLL_DISPATCHER_MTB_CONTESTED_REQUEST" ──▶ activeGM executa MTB ──▶ socket "ROLL_DISPATCHER_MTB_CONTESTED_RESULT"
         ├─ case "rer":
         │     └─ ui.EpicRolls5e.requestRoll(buildEpicRollsContestedPayload(req))  [fallback -> native em erro]
         └─ case "native":
               └─ attacker.rollSkill(...) & defender.rollSkill(...)  [normalizando Roll | Roll[]]
```

### Contratos de interface (`src/features/roll-dispatcher/rules.ts`)
- `ConfiguredRollEngine`: `"mtb" | "rer" | "native"`
- `FoundryRollMode`: `"publicroll" | "gmroll" | "blindroll" | "selfroll"`
- `MonksRollMode`: `"roll" | "gmroll" | "blindroll" | "selfroll"`
- `ContestedSkillRequest`: `{ attackerActorUuid, attackerTokenId, attackerSkill, attackerAdvantage?, attackerDisadvantage?, defenderActorUuid, defenderTokenId, defenderSkill, defenderAdvantage?, defenderDisadvantage?, rollMode, flavor? }`
- `ContestedRollOutcome`: `{ attackerTotal: number; defenderTotal: number; engine: ConfiguredRollEngine; cancelled?: boolean }`

## 6. Riscos e mitigação

| Risco | Evidência / hipótese | Probabilidade | Impacto | Mitigação | Responsável |
|---|---|---|---|---|---|
| Jogador inicia manobra em modo `mtb` sem permissão `allow-roll` no Monk's Token Bar | Confirmado em `monks-tokenbar-api.js#L59` (`if (!game.user.isGM && !setting("allow-roll")) return;`) | Alta | Alto | Jogadores delegam criação do card contestado ao GM ativo via socket `ROLL_DISPATCHER_MTB_CONTESTED_REQUEST`, seguindo padrão do Midi-QoL | Antigravity |
| Múltiplos GMs logados criarem cards duplicados | Socket broadcast atinge todos os clientes conectados | Média | Médio | Filtro explícito `activeGm = game.users.activeGM ?? firstActiveGm` executando apenas quando `activeGm.id === game.user.id` | Antigravity |
| Nenhum GM online durante execução por jogador ou timeout de disputa | Jogador pode testar ou jogar em cena sem GM | Baixa | Médio | Verificação imediata de GM ativo + timeout de `120000ms` com fallback automático para `native` (`actor.rollSkill`) | Antigravity |
| `actor.rollSkill` no D&D 5e v4/v5 retornar array `[Roll]` ou `Roll` único | Mudança de assinatura entre dnd5e v3 e v4/v5 | Alta | Alto | Normalização defensiva `Array.isArray(res) ? res[0] : res` em `extractSkillRollTotal` | Antigravity |
| `game.socket` indefinido durante o hook `init` | Ciclo de inicialização do Foundry v13 | Média | Alto | `registerRollDispatcher()` aguarda `Hooks.once("ready", ...)` se `game.socket` ainda não estiver pronto, mantendo `attachRollDispatcherSocketListener()` invocável em testes | Antigravity |

## 7. Plano de implementação

1. `T-001` — Criar estrutura pura e contratos em `src/features/roll-dispatcher/{config.ts,rules.ts}`.
2. `T-002` — Atualizar `.spec/constituicao.md` (`P-013`), `.agents/rules/onp-spec-gate.md` e `onpspec.config.json`.
3. `T-003` — Implementar `src/features/roll-dispatcher/{adapter.ts,index.ts}` com despacho `mtb`/`rer`/`native` e relay socket GM.
4. `T-004` — Migrar `src/features/combat-maneuvers/adapter.ts` para consumir `requestContestedSkillRoll` e atualizar `src/main.ts` e `docs/COMBAT_MANEUVERS.md`.
5. `T-005` — Criar suíte `tests/roll-dispatcher.test.ts` (`@spec:AC-031`..`AC-036`) e adicionar guardrail `@principle:P-013` em `tests/principles.test.ts`.
6. `T-006` — Executar `npm test`, `npm run build`, `onp-spec verify`, `onp-spec audit --ci` e sincronizar `dist/endless-tower.js` em `D:\FoundryVTT\Data\modules\endless-tower\dist\`.

Limites para paralelismo: `T-003` depende de `T-001`; `T-004` depende de `T-003`; `T-005` valida `T-001`..`T-004`.

## 8. Segurança e privacidade

- **Confiança e permissões**: Apenas o GM ativo (`activeGM`) processa `ROLL_DISPATCHER_MTB_CONTESTED_REQUEST`; clientes comuns não elevam privilégios sobre atores de terceiros porque apenas enviam identificadores de token/perícia já validados pelas regras de combate (`combat-maneuvers`) e o Monk's Token Bar aplica seu próprio controle de visibilidade (`rollMode`) e propriedade de token no card de chat.
- **Dados pessoais / Pagamentos**: Não aplicável — módulo local de VTT sem coleta de PII, credenciais ou transações financeiras.

## 9. Estratégia de testes

- **Unitários puros (`tests/roll-dispatcher.test.ts`)**: `AC-031` (resolução `mtb`/`rer`/`native` + disponibilidade) e `AC-032` (payload Monk's Token Bar + conversão `publicroll -> roll` + extração de totais e empate).
- **Integração com mocks de Foundry/Socket/Módulos (`tests/roll-dispatcher.test.ts`)**: `AC-033` (fluxo GM direto e jogador→GM via socket + fallback sem GM), `AC-034` (`rer` com Epic Rolls, cancelamento e fallback em erro), `AC-035` (`native` com `Roll` e `[Roll]`) e `AC-036` (ausência de acoplamento direto em `combat-maneuvers`).
- **Guardrails constitucionais (`tests/principles.test.ts`)**: `@principle:P-003` (Vertical Slice completo em `src/features/roll-dispatcher/`) e `@principle:P-013` (varredura léxica em `src/features/**/*.ts` garantindo isolamento de `EpicRolls5e`/`MonksTokenBar`).
- **Regressão completa**: Execução de `npm test` cobrindo todas as suítes legadas (`combat-maneuvers`, `design-system`, `rules`, `maneuvers`).

## 10. Operação e observabilidade

- Logs padronizados em Inglês (`P-012`) com prefixo `Endless Tower | [RollDispatcher]`:
  - Motor resolvido (`configured`, `active`, `fallbackUsed`).
  - Delegação via socket quando iniciado por jogador.
  - Avisos (`console.warn`) quando ocorre fallback por ausência de módulo, ausência de GM ativo ou erro de API externa.
- Diagnóstico manual disponível via console do navegador: `game.modules.get('endless-tower').api.getActiveRollEngine()`.

## 11. Reversão e recuperação

- **Gatilho**: Falha de API em runtime do `monks-tokenbar` ou `epic-rolls-5e` em uma sessão.
- **Recuperação automática**: Fallback transparente para `actor.rollSkill` (modo `"native"`) dentro da própria chamada de `requestContestedSkillRoll`, sem perder o turno nem exigir recarregamento.
- **Reversão de versão**: Como nenhum esquema de banco de dados ou documento de ator é alterado, basta restaurar `src/features/combat-maneuvers/adapter.ts` / recompilar `dist/endless-tower.js`.

## 12. Métricas de sucesso

- **100%** das chamadas contestadas em `combat-maneuvers` respeitam `midi-qol.ConfigSettings.playerRollSaves` no ambiente de teste.
- **0** ocorrências de `\b(EpicRolls5e|MonksTokenBar)\b` em `src/features/` fora de `src/features/roll-dispatcher/`.
- **100%** dos testes (`AC-031`..`AC-036` e regressões anteriores) passando com `onp-spec audit --ci` em exit code `0`.

## 13. Glossário e domínios

- **Midi-QoL (`midi-qol`)**: Módulo de automação de combate cuja setting `ConfigSettings.playerRollSaves` define o motor de rolagens preferido da mesa (`mtb`, `rer`, `chat`, `none`).
- **Monk's Token Bar (`mtb`)**: Sistema de barra de tokens e cards interativos de rolagem no chat (`game.MonksTokenBar.requestContestedRoll`).
- **Ripper's Epic Rolls 5e (`rer`)**: Sistema cinematográfico de disputa em tela cheia (`ui.EpicRolls5e.requestRoll`).
- **Modo Nativo (`native`)**: Fallback usando diretamente `actor.rollSkill(...)` do sistema `dnd5e`.
- **Domínios vinculados**: `combat-maneuvers`, `critical-encounter`, `roll-dispatcher`.

## 14. Alternativas e decisões

Resumo das 3 alternativas analisadas no [ADR](adr.md#alternativas-consideradas): manter Epic Rolls fixo (rejeitada), tratar `mtb` localmente em `combat-maneuvers` (rejeitada por acoplamento) e criar `roll-dispatcher` + `P-013` (aceita pelo cliente em `2026-12-03`). Nenhuma decisão pendente.

## 15. Dependências e compatibilidade

- Foundry VTT `v13`, sistema `dnd5e` `v5+`.
- `midi-qol` (`13.0.54`, opcional em tempo de execução — fallback para `"native"` se desativado).
- `monks-tokenbar` (opcional — fallback para `"native"` se ausente ou sem GM ativo).
- `epic-rolls-5e` (`5.1.3`, opcional — fallback para `"native"` se ausente ou lançar exceção).

## 16. Performance e capacidade

- **Sobrecarga de resolução (`getActiveRollEngine`)**: Leitura síncrona em memória de `game.settings.get` e referências globais (`< 1 ms`, p95 esperado `< 1 ms` no cliente). Sem polling nem timers permanentes.
- **Latência de socket (`mtb` por jogador)**: 1 mensagem de ida (`REQUEST`) + 1 mensagem de volta (`RESULT`) no namespace `module.endless-tower`, limitada a 1 listener por cliente conectado e limpeza imediata do mapa `pendingMtbContestedResolvers` após resposta ou timeout de `120000 ms`.
- **Tamanho de bundle**: Incremento estimado inferior a `8 KB` não-comprimidos no `dist/endless-tower.js`.

## 17. Migração e implantação

- Não há migração de dados nem alterações em documentos de atores, itens ou cenas salvos no Foundry VTT.
- Implantação consiste em executar `npm run build` e sincronizar `dist/endless-tower.js` para `D:\FoundryVTT\Data\modules\endless-tower\dist\endless-tower.js`, seguido de recarregamento (`F5`) pelos participantes.

## 18. Perguntas e suposições

- **Suposições vinculadas**: `ASM-031` (`fastForward: false` no Monk's Token Bar por padrão) e `ASM-032` (reforço da regra `onp-spec-gate.md`), ambas registradas em [Spec](spec.md#suposições).
- **Perguntas em aberto**: Nenhuma — todas as decisões de impacto em domínio anterior (`ADR-001` / `AC-026`) e de UX foram respondidas pelo cliente via `ask_question` em `2026-12-03`.

## 19. Marcos e acompanhamento

- **Marco 1**: Constituição `P-013`, regra `onp-spec-gate.md` e pacote `onp-spec-driven` revisados (`T-002`).
- **Marco 2**: Vertical Slice `src/features/roll-dispatcher/` implementado e tipado (`T-001`, `T-003`).
- **Marco 3**: Integração em `combat-maneuvers` e `main.ts` (`T-004`).
- **Marco 4**: Provas automatizadas (`AC-031`..`AC-036`, `P-013`), `npm run build`, `onp-spec audit --ci` limpo e cópia para o diretório do Foundry (`T-005`, `T-006`).

## 20. Revisão e rastreabilidade

- **Matriz PRD → ADR → TDD → Spec → Tarefas → Testes**:
  - `US-031` / `AC-031` → `ADR-002` → Seção 5 → `T-001`, `T-005` → `tests/roll-dispatcher.test.ts` (`@spec:AC-031`)
  - `US-032` / `AC-032`, `AC-033` → `ADR-002` → Seções 5 e 6 → `T-001`, `T-003`, `T-005` → `tests/roll-dispatcher.test.ts` (`@spec:AC-032`, `@spec:AC-033`)
  - `US-033` / `AC-034`, `AC-035` → `ADR-002` → Seção 5 → `T-003`, `T-005` → `tests/roll-dispatcher.test.ts` (`@spec:AC-034`, `@spec:AC-035`)
  - `US-034` / `AC-036` → `P-013` / `ADR-002` → Seções 4 e 9 → `T-002`, `T-004`, `T-005` → `tests/roll-dispatcher.test.ts` (`@spec:AC-036`) e `tests/principles.test.ts` (`@principle:P-013`)
  - `US-035` / `AC-037` → Correção de broadcast defensivo (`OWNER` + `GM` e ciclo `ready` do `game.socket`) → Seções 5 e 9 → `T-007` → `tests/maneuvers.test.ts` (`@spec:AC-037`)

Estrutura baseada no [Technical Design Doc Creator, Tech Leads Club](https://github.com/tech-leads-club/agent-skills/blob/main/packages/skills-catalog/skills/%28creation%29/create-technical-design-doc/SKILL.md); texto e requisitos de rastreabilidade adaptados para este projeto.
