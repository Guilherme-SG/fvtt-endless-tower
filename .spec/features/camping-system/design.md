<!-- onp-spec:documentation-contract=v1 -->

# TDD: Sistema de Acampamento (`camping-system`)

> feature: camping-system
> status: revisado

[PRD](prd.md) · [ADR](adr.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)

## 1. Identificação e responsáveis

- **Autor / Responsável técnico**: Antigravity Agent (sob direção do mantenedor Guilherme-SG).
- **Data**: `2026-12-03`.
- **Versão**: `1.0.0`.
- **Estado da revisão**: Revisado e aprovado pelo cliente via `/grill-me` e `ask_question` (`2026-12-03`).

## 2. Contexto e sistema atual

O módulo Endless Tower utiliza arquitetura Vertical Slices + Functional Core (`P-003`), governa sua interface pelo Celestial Chronicle Design System (`P-011`) e centraliza rolagens d20 interativas em `src/features/roll-dispatcher/` (`P-013`), respeitando `midi-qol.ConfigSettings.playerRollSaves` (`mtb`, `rer` ou `native`). Atualmente não existe fluxo interativo para acampamentos e descansos longos em grupo: toda preparação, vigília, atividades e concessão do *Dado de Inspiração do Descanso* ocorre manualmente.

## 3. Problema e motivação

Múltiplas campanhas compartilham o mesmo World (e até os mesmos jogadores). Sem um fluxo guiado em lobby persistente por campanha, o GM precisa controlar manualmente CDs dinâmicos, modificadores de magias/equipamentos, variantes de atributo alternativo, bênçãos individuais (*O Show Tem Que Continuar* e *Solitude*) e retomada após quedas de conexão — gerando fricção e perda de engajamento.

## 4. Escopo e não objetivos

### Entregas (`AC-047`..`AC-059`)
- Extensão de `src/features/roll-dispatcher/` para testes individuais/em grupo (`requestGroupCheckRoll`, `requestSingleCheckRoll`, `registerAbilityOverride`) com interceptação de atributo alternativo (`P-013`).
- Vertical Slice `src/features/camping/{config.ts,rules.ts,adapter.ts,index.ts}` com máquina de fases completa, persistência multi-campanha e integração com `#players`.
- Estilos dedicados em `styles/design-system/camping.css` e registro do contrato `.et-camping-chat-card` em `src/features/design-system/agentic-tokens.ts` e `styles/design-system/chat.css` (`P-011`).
- Registro em `src/main.ts` (`registerCampingFeature()`, `api.camping`).

### Não objetivos
- Fase de *Getting Some Sleep* (CON Save) ou alteração automática de PV, Dados de Vida e rações nas fichas.
- Conjuração automática ou gasto automático de slots de magia.
- Refatoração retroativa de documentos históricos em `.spec/features/`.

## 5. Solução e arquitetura

```
#players ("Acampamento") ──▶ CampingManager (adapter.ts)
                               │
                               ├─ World Settings: campCampaigns + campSessions (Record<campaignId, CampSession>)
                               ├─ Socket (`module.endless-tower`): CAMP_SYNC / CAMP_PLAYER_ACTION / CAMP_OPEN / CAMP_CLOSE
                               ├─ Pure Engine (rules.ts): fases, CDs, bênçãos, magias, undo, cards HTML
                               └─ RollDispatcher (../roll-dispatcher): requestGroupCheckRoll()
                                      ├─ mtb (GM direto / Jogador -> socket -> activeGM)
                                      ├─ rer (EpicRolls5e sequencial por lote)
                                      └─ native (actor.rollSkill / rollAbilityCheck / rollToolCheck)
                                      + dnd5e.preRollSkill / preRollTool (abilityOverride)
```

### Máquina de Estados (`CampPhase`)
1. **Gerenciador / Setup (GM)**: escolhe campanha (`selectbox` + `textfield`, com aviso e confirmação se `sessions[campaignId]` já existir), seleciona dificuldade (`skip` -> `activityDc: 5`, `phase: "lookout"`; ou `10`/`15`/`20` -> `phase: "making-camp"`) e participantes iniciais. Ativar uma sessão pausa automaticamente qualquer outra sessão `active`.
2. **Montagem (`making-camp`)**: lobby visível; padrão `Survival` (`STR`/`INT`/`WIS`), atalhos `Athletics`/`Nature`/`Animal Handling` ou livre; toggle de equipamento (desvantagem); `GM: Iniciar Montagem` rola apenas pendentes; `0` falhas -> CD 5, `1` falha -> CD 10, `2+` -> CD 15 (*Create Bonfire* reduz 1 falha).
3. **Vigília (`lookout`)**: lobby de seleção de vigias; se `0` vigias, GM avança direto para Atividades; vigias rolam `INT (Survival)` (*Alarm* dá vantagem; *Leomund's Tiny Hut* sucesso automático; falha marca `lookoutFailed` -> desvantagem em Percepção na noite).
4. **Atividades (`activities`)**: lobby visível para não-vigias com 9 atividades e seletor de atributo alternativo em 1 clique; `GM: Iniciar Atividades` dispara rolagens via `roll-dispatcher`, posta card no chat (`1d4+1` em *Cook Food*/*Brew Drinks*), resolve *Play a Game* (2+ maior vence com empate compartilhado; 1 jogador vs CD) e concede Dados de Inspiração / Abençoados.
5. **Painel da Noite (`night`, somente GM)**: janela fecha para jogadores; GM dispara quantas **Emboscadas** e **Alarmes Falsos** desejar (selecionando vigias, CD manual ou Stealth do token selecionado no canvas, modo Público ou Blind com prompt neutro, aplicando desvantagem/vantagem com cancelamento 5e). Ao clicar **Encerrar Acampamento**, posta Resumo no chat e oferece `longRest()` preservando/reaplicando os Dados de Inspiração ganhos nesta sessão.

### Contratos de Dados Principais (`src/features/camping/rules.ts`)
- `CampSession`: `{ id, campaignId, campaignName, sceneId, resumedAcrossScene, status ("active"|"paused"), phase, makingCampDc, makingCampSkipped, activityDc, participants: CampParticipant[], spells: CampSpellEntry[], nightEvents: CampNightEvent[], awardedInspiration: CampAwardRecord[], createdAt, updatedAt }`.
- `CampParticipant`: `{ id, actorId, actorUuid, tokenId, name, img, hasShowMustGoOn, hasSolitude, lacksCampingGear, availableTools, ready, makingCamp, isLookout, lookoutReady, lookoutHasGearOrMagic, lookoutRollTotal, lookoutPassed, lookoutFailed, activity, activityReady }`.
- `CampSpellEntry`: `{ id, presetId?, name, effectType, targetActorId?, addedByName, approved, phaseHint }`.

## 6. Riscos e mitigação

| Risco | Evidência / hipótese | Probabilidade | Impacto | Mitigação | Responsável |
|---|---|---|---|---|---|
| Colisão entre Dados de Inspiração Normal e Abençoado | Inspeção MCP confirmou que ambos usam `identifier: "dado-de-Inspiracao-do-descanso"` | Alta | Alto | Match estrito por `name` exato ou `_stats.compendiumSource` / `flags.core.sourceId`, nunca por `identifier` | Antigravity |
| `actor.longRest()` apagar o Dado recém-ganho | Inspeção MCP confirmou `dae.specialDuration: ["longRest"]` no efeito | Alta | Alto | Capturar `awardedInspiration` antes de limpar a sessão e reaplicar `grantInspirationDie()` após `longRest()` concluir | Antigravity |
| Jogadores repetidos verem acampamento de outra campanha | Informação explícita do GM sobre múltiplas campanhas no mesmo World | Média | Alto | Máximo 1 sessão `active` globalmente; iniciar/retomar Campanha B pausa Campanha A automaticamente | Antigravity |
| Queda de internet/energia no meio das rolagens | Cenário descrito pelo cliente | Média | Alto | Persistir estado a cada alteração e filtrar lotes de rolagem apenas para participantes ainda pendentes (`rollTotal === null`) | Antigravity |
| Atributo alternativo ignorado no MTB / Epic Rolls | MTB e Epic Rolls chamam `actor.rollSkill`/`rollToolCheck` | Média | Médio | Registrar `pendingAbilityOverrides` via socket e mutar `config.ability` em `dnd5e.preRollSkill` e `dnd5e.preRollTool` | Antigravity |

## 7. Plano de implementação

1. `T-001` — Atualizar `onpspec.config.json`, completar artefatos de especificação e registrar análise de impacto (`onp-spec impacto`).
2. `T-002` — Estender `src/features/roll-dispatcher/` (`config.ts`, `rules.ts`, `adapter.ts`, `index.ts`) com `requestGroupCheckRoll`, `requestSingleCheckRoll` e `registerAbilityOverride`.
3. `T-003` — Registrar `.et-camping-chat-card` em `agentic-tokens.ts` e `styles/design-system/chat.css`; criar `styles/design-system/camping.css` e importar em `styles/design-system.css`.
4. `T-004` — Implementar `src/features/camping/{config.ts,rules.ts}` (constantes PT-BR/EN, máquina de estados multi-campanha, atividades, bênçãos, magias, undo e cards HTML puros).
5. `T-005` — Implementar `src/features/camping/{adapter.ts,index.ts}` (`CampingManager`, `CampingWindow` ApplicationV2, `#players` button, sincronia socket, Entrega/Revogação de Dado de Inspiração e `longRest()`) e registrar em `src/main.ts`.
6. `T-006` — Criar `tests/camping.test.ts`, expandir `tests/roll-dispatcher.test.ts` e rodar `npm test`, `npm run build`, `onp-spec verify` e `onp-spec audit --ci`.

Limites de paralelismo: `T-002` e `T-003` são independentes; `T-004` é independente de `T-003`; `T-005` depende de `T-002`, `T-003` e `T-004`; `T-006` valida `T-002`..`T-005`.

## 8. Segurança e privacidade

- **Confiança e permissões**: Apenas `game.user.isGM` pode criar/pausar/retomar/substituir/encerrar sessões, disparar lotes de rolagem, aprovar efeitos mecânicos de magias criativas, reverter fases ou editar resultados manualmente. Ações de jogadores via socket são validadas pelo GM verificando `actor.ownership[senderUserId] === 3` (`OWNER`).
- **Visibilidade**: Rolagens em modo `blindroll` no Painel da Noite não expõem o tipo de evento (*Emboscada* vs *Alarme Falso*) no prompt dos jogadores.
- **PII / Pagamentos**: Não aplicável — estado local efêmero de sessão de RPG em World Settings do Foundry VTT.

## 9. Estratégia de testes

- **Unitários e de estado (`tests/camping.test.ts`)**: `AC-047`..`AC-059` cobrindo registro multi-campanha, guarda contra missclick, retomada pós-queda, Montagem, Vigília, 9 Atividades + atributos alternativos, bênçãos *O Show Tem Que Continuar* e *Solitude*, entrega/recarga/preservação pós-`longRest()` do Dado de Inspiração, magias/aprovação GM, Painel da Noite, undo/overrides e política PT-BR/EN.
- **Despachante (`tests/roll-dispatcher.test.ts`)**: testes de `requestGroupCheckRoll` (`mtb`, `rer`, `native`) e `dnd5e.preRollSkill`/`preRollTool` com `abilityOverride`.
- **Guardrails constitucionais (`tests/principles.test.ts`)**: `@principle:P-003`, `@principle:P-011`, `@principle:P-012`, `@principle:P-013`.

## 10. Operação e observabilidade

- Logs estruturados em Inglês (`P-012`) com prefixo `Endless Tower | [Camping]`: criação/pausa/retomada de campanha, transições de fase, lotes de rolagem, concessão/revogação de Dados de Inspiração e fallbacks.
- Inspeção em runtime disponível via `game.modules.get("endless-tower").api.camping`.

## 11. Reversão e recuperação

- **Recuperação em sessão**: Controles explícitos no cabeçalho do GM para *Voltar Fase*, *Refazer rolagem*, *Alternar Sucesso/Falha* e *Pausar* sem descartar dados.
- **Reversão de código**: Remoção da chamada `registerCampingFeature()` em `src/main.ts` desativa a UI e hooks sem corromper atores (itens de inspiração já entregues permanecem itens válidos do D&D 5e).

## 12. Métricas de sucesso

- **100%** dos critérios `AC-047`..`AC-059` cobertos por testes executáveis passando no Vitest (`0` skips).
- **0** violações em `auditAgenticTokens()` (`P-011`), `P-003`, `P-013` e `onp-spec audit --ci`.

## 13. Glossário e domínios

- **Campanha (`campaignId`)**: Rótulo persistente escolhido pelo GM para isolar acampamentos no mesmo World.
- **Vigia (`Lookout`)**: Participante escalado para guarda noturna que não realiza atividade da Fase 3.
- **Dado de Inspiração do Descanso / Abençoado**: Itens consumíveis de 1 carga do compêndio `world.endless-tower-items`.
- **Domínios vinculados**: `camping-system`, `roll-dispatcher` (`midi-roll-system-unification`), `endless-tower-design-system`.

## 14. Alternativas e decisões

Resumo das decisões registradas em [ADR-003](adr.md): chave explícita por campanha com auto-pausa global, extensão de `roll-dispatcher` para grupos e atributo alternativo, entrega direta com preservação pós-`longRest()`, e integração total ao Celestial Chronicle Design System. Nenhuma decisão pendente.

## 15. Dependências e compatibilidade

- Foundry VTT v13, D&D 5e v5+.
- `midi-qol`, `monks-tokenbar` e `epic-rolls-5e` opcionais (fallback automático para `native`).
- `dae` / `dfreds-convenient-effects` para os efeitos do Dado de Inspiração.

## 16. Performance e capacidade

- **Persistência em World Settings**: Serialização JSON síncrona/assíncrona de 1 objeto `CampSession` típico (~4–8 KB por campanha, < 10 campanhas = < 80 KB total), latência de gravação esperada `< 15 ms` no host local.
- **Broadcast via socket**: Payloads compactos por transição ou ação do jogador (`< 10 KB` por evento), sem polling periódico.
- **Renderização da janela**: DOM incremental/re-render apenas sob evento de estado (< 5 ms no cliente).

## 17. Migração e implantação

- Não há migração de dados legados; `campCampaigns` e `campSessions` iniciam vazios (`{}`).
- Build via `npm run build` gera `dist/endless-tower.js` incluindo `styles/design-system/camping.css` via `styles/design-system.css`.

## 18. Perguntas e suposições

- Suposições registradas e confirmadas em [Spec](spec.md#suposições) (`ASM-041`, `ASM-042`, `ASM-043`).
- Perguntas em aberto: **Nenhuma**.

## 19. Marcos e acompanhamento

- **Marco 1**: Especificação grande (`onp-spec`) + revisão de impacto (`T-001`).
- **Marco 2**: Extensão do `roll-dispatcher` + Design System CSS/DTCG (`T-002`, `T-003`).
- **Marco 3**: Vertical Slice `src/features/camping/` + `src/main.ts` (`T-004`, `T-005`).
- **Marco 4**: Testes, build e `onp-spec audit --ci` limpo (`T-006`).

## 20. Revisão e rastreabilidade

- `US-041` (`AC-047`, `AC-048`) -> `ADR-003` -> Seções 5 e 8 -> `T-004`, `T-005`, `T-006`
- `US-042` (`AC-049`) -> `ADR-003` -> Seção 5 -> `T-004`, `T-005`, `T-006`
- `US-043` (`AC-050`) -> `ADR-003` -> Seção 5 -> `T-004`, `T-005`, `T-006`
- `US-044` (`AC-051`, `AC-052`) -> `ADR-003` / `P-013` -> Seção 5 -> `T-002`, `T-004`, `T-005`, `T-006`
- `US-045` (`AC-053`) -> `ADR-003` -> Seção 6 -> `T-004`, `T-005`, `T-006`
- `US-046` (`AC-054`) -> `ADR-003` -> Seção 5 -> `T-004`, `T-005`, `T-006`
- `US-047` (`AC-055`, `AC-056`) -> `ADR-003` -> Seções 5 e 6 -> `T-004`, `T-005`, `T-006`
- `US-048` (`AC-057`, `AC-058`) -> `ADR-003` -> Seções 5 e 11 -> `T-004`, `T-005`, `T-006`
- `US-049` (`AC-059`) -> `P-011` / `P-012` / `P-013` -> Seção 4 -> `T-003`, `T-004`, `T-005`, `T-006`

Estrutura baseada no [Technical Design Doc Creator, Tech Leads Club](https://github.com/tech-leads-club/agent-skills/blob/main/packages/skills-catalog/skills/%28creation%29/create-technical-design-doc/SKILL.md); texto e requisitos de rastreabilidade adaptados para este projeto.
