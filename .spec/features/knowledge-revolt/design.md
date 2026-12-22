<!-- onp-spec:documentation-contract=v1 -->

# TDD: Revolta do Conhecimento (`knowledge-revolt`)

> feature: knowledge-revolt
> status: revisado

[PRD](prd.md) · [ADR](adr.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)

## 1. Identificação e responsáveis

- **Autor / Responsável técnico**: Antigravity Agent (sob direção de Guilherme-SG).
- **Data**: `2026-12-14`.
- **Versão**: `1.0.0`.
- **Estado da revisão**: Revisado com o cliente via `/grill-me` e aprovação explícita em `2026-12-14`.

## 2. Contexto e sistema atual

A tabela crítica `data/tables/critical/fvtt-RollTable-falha-magica-1F8deqwydI5uOFXI.json` (entrada 15, **Revolta do Conhecimento**) prevê a invocação de um constructo hostil contendo fragmentos da mente do conjurador, que age no fim do turno do criador, impõe desvantagem em testes de Inteligência enquanto viver, pode ser dissipado via Desafio Mental (`Ação Bônus`, INT CD `13 + PB`) ou estudado quando agarrado (`Ação Bônus`, Investigação CD `13 + PB`), mas não possui ficha nem automação implementadas no módulo.

O módulo `endless-tower` já conta com o Vertical Slice `src/features/roll-dispatcher/` (atualmente cobrindo disputas contestadas `requestContestedSkillRoll`), o Celestial Chronicle Design System (`styles/design-system/chat.css` e `agentic-tokens.ts`) e hooks multi-cena consolidados em `src/features/critical-encounter/`.

### Fundamentação Canônica (`gm_truth`, bastidores apenas)

Na física do Kaorun (`vendor/canon/canon/DOCUMENTO_DE_ARQUITETURA.md` Axioma 18, `TAXONOMIA_ENTIDADES.md` §4.4, `TRATADO_ENGENHARIA_HARMONICA.md` §4.5, `TRATADO_FILOSOFIA_KAORUN.md` §2.2), uma falha crítica arcana causa cisalhamento topológico breve que condensa um constructo efêmero de malha fechada (`ξ ≡ 0`, sem Alma) portando ecos desconectados do subgrafo `[C_Mente]` do criador, desferindo impactos de cisalhamento de fase (Dano de Força) e dissipando-se quando sua tenacidade ou o acoplamento com o criador colapsa. Conforme `@principle:P-014`, nenhum termo `gm_truth` aparece nas strings do Foundry.

## 3. Problema e motivação

Sem uma criatura escalada automaticamente nem macro de invocação, o resultado 15 da tabela **Falha Mágica** trava o ritmo do combate: o Mestre precisaria improvisar ficha, PV, CA, ataques, CDs, iniciativa, efeito de desvantagem em INT, controle de uso único por rodada de Sussurros Reveladores e limpeza manual ao fim do efeito. A entrega elimina essa fricção e entrega um incômodo tático memorável e fiel às regras da tabela.

## 4. Escopo e não objetivos

### Escopo (coberto por `AC-038`..`AC-045`)
- Motor puro em `src/features/knowledge-revolt/{config.ts,rules.ts}` (`AC-038`, `AC-039`, `AC-040`, `AC-041`, `AC-045`).
- Adaptador Foundry em `src/features/knowledge-revolt/{adapter.ts,index.ts}` com auto-provisionamento de Ator-Molde e Macro, spawn desvinculado, iniciativa multi-cena, Active Effect de desvantagem em INT, controle global de 1 uso/rodada de **Sussurros Reveladores**, injeção de botão no card da tabela, card interativo `.et-knowledge-revolt-card` e limpeza automática (`AC-040`, `AC-041`, `AC-042`, `AC-044`).
- Extensão aditiva `requestSingleCheck` em `src/features/roll-dispatcher/` (`AC-043`).
- Registro do contrato `.et-knowledge-revolt-card` em `agentic-tokens.ts` e `styles/design-system/chat.css` (`AC-045`).
- Exposição da API pública em `src/main.ts`.

### Não objetivos
- Editar `data/tables/critical/fvtt-RollTable-falha-magica-1F8deqwydI5uOFXI.json`.
- Gerar arte `.webp` personalizada nesta versão (usa ícone padrão do Foundry editável no Ator-Molde ou Module Settings).
- Alterar arquivos em `vendor/canon/` ou documentos históricos em `.spec/features/*`.

## 5. Solução e arquitetura

```
Macro ("Invocar Revolta do Conhecimento")  ou  Botão no card "Revolta do Conhecimento"
   │
   ▼
src/features/knowledge-revolt/adapter.ts
   ├─ ensureKnowledgeRevoltAssets()          ──▶ Ator-Molde único + Macro (idempotente, GM)
   ├─ summonKnowledgeRevolt(options)
   │     ├─ computeKnowledgeRevoltStats()    [rules.ts - puro]
   │     ├─ findNearestUnoccupiedGridPosition() [rules.ts - puro]
   │     ├─ scene.createEmbeddedDocuments("Token", [{ actorId, actorLink: false, width: 0.5, height: 0.5 }])
   │     ├─ tokenDoc.actor.update(buildKnowledgeRevoltActorUpdate(stats))
   │     ├─ tokenDoc.actor.createEmbeddedDocuments("Item", buildKnowledgeRevoltItems(stats))
   │     ├─ combat.createEmbeddedDocuments("Combatant", [{ initiative: creatorInit - 0.01 }])
   │     ├─ applyIntDisadvantageEffect(creatorActor)
   │     └─ ChatMessage.create(.et-knowledge-revolt-card)
   ├─ Hooks (multi-cena):
   │     ├─ midi-qol.preAttackRoll / AttackRollComplete ──▶ Sussurros Reveladores (+1d4 global 1x/rodada)
   │     ├─ updateActor / createActiveEffect / deleteToken / deleteCombat ──▶ auto-dismiss + cleanup
   │     └─ renderChatMessageHTML ──▶ injeta botão "Invocar" na entrada "Revolta do Conhecimento"
   └─ Botões do card (.et-knowledge-revolt-card):
         ├─ Desafio Mental (INT CD 13+PB)    ──▶ roll-dispatcher.requestSingleCheck({ kind: "ability", key: "int" })
         ├─ Estudar Agarrado (INV CD 13+PB)  ──▶ roll-dispatcher.requestSingleCheck({ kind: "skill", key: "inv" })
         └─ Dissipar (GM)                    ──▶ dismissKnowledgeRevolt()
```

### Contratos de dados (`src/features/knowledge-revolt/rules.ts`)
- `CreatorSnapshot`: `{ actorId, name, level, prof, intScore, wisScore }`.
- `KnowledgeRevoltStats`: `name: "Fragmento Revolto de <Criador>"`, `size: "tiny"`, `tokenWidth: 0.5`, `tokenHeight: 0.5`, `flySpeedFt: 30`, `hover: true`, `walkSpeedFt: 0`, `abilities: { str: 4, dex: 12, con: 10, int: max(8, intScore), wis: max(8, wisScore), cha: 6 }`, `ac: 11 + max(0, wisMod)`, `maxHp: max(8, level * 3 + max(0, wisMod) * 3)`, `attackBonus: max(2, prof + intMod)`, `damageDiceCount: 1 + floor(prof / 2)`, `damageFlatBonus: max(0, intMod)`, `reactionDc: 8 + prof + max(0, intMod)`, `challengeDc: 13 + prof`, `whispersBonusFormula: "1d4"`.
- `SingleCheckRequest` / `SingleCheckOutcome` (aditivos em `src/features/roll-dispatcher/rules.ts`): `{ actorUuid, tokenId, kind: "ability" | "skill", key, dc?, advantage?, disadvantage?, rollMode, flavor? }` → `{ total, engine, cancelled? }`.

## 6. Riscos e mitigação

| Risco | Evidência / hipótese | Probabilidade | Impacto | Mitigação | Responsável |
|---|---|---|---|---|---|
| Sussurros Reveladores virar "Bless infinito" para vários inimigos/ataques extras | Alerta explícito do usuário (`2026-12-14`) | Alta | Alto | Flag `whispersUsedRound` no token/combate validada por `canTriggerRevealingWhispers`: consome globalmente na primeira jogada de ataque contra o criador na rodada | Antigravity |
| Jogador acionar botão de Desafio Mental ou Estudo em modo `mtb` sem permissão `allow-roll` | Confirmado em `monks-tokenbar-api.js#L34` | Alta | Alto | Relay socket `ROLL_DISPATCHER_MTB_SINGLE_REQUEST` / `RESULT` para o GM ativo com fallback nativo | Antigravity |
| Assinatura de teste de atributo variar entre dnd5e v4 e v5 (`rollAbilityCheck` vs `rollAbilityTest`) | Migração D&D 5e v4→v5 | Média | Médio | Detecção defensiva em `executeNativeSingleCheck` tentando `rollAbilityCheck` e caindo para `rollAbilityTest` | Antigravity |
| Token invocado ficar preso caso o combate acabe sem zerar PV | Fim abrupto de encontro | Média | Baixo | Hook `deleteCombat` remove constructos daquele combate e limpa efeitos no criador | Antigravity |

## 7. Plano de implementação

1. `T-001` — Estender `src/features/roll-dispatcher/` com `requestSingleCheck` (preservando integralmente `requestContestedSkillRoll`).
2. `T-002` — Criar `src/features/knowledge-revolt/{config.ts,rules.ts}` com cálculos puros, geradores de itens D&D 5e v5 e textos PT-BR diegéticos (`P-003`, `P-012`, `P-014`).
3. `T-003` — Registrar `.et-knowledge-revolt-card` em `src/features/design-system/agentic-tokens.ts` e estilizar em `styles/design-system/chat.css` (`P-011`).
4. `T-004` — Implementar `src/features/knowledge-revolt/{adapter.ts,index.ts}` e registrar em `src/main.ts`.
5. `T-005` — Criar `tests/knowledge-revolt.test.ts`, estender `tests/roll-dispatcher.test.ts` e atualizar lista de contratos esperados em `tests/principles.test.ts`.
6. `T-006` — Rodar `npm test`, `npm run build`, `onp-spec verify knowledge-revolt` e `onp-spec audit --ci`.

## 8. Segurança e privacidade

- Criação/remoção de atores, macros, tokens e combatentes exige `game.user.isGM`.
- Botão **Desafio Mental** valida `game.user.isGM || creatorActor.isOwner`; **Estudar Agarrado** valida dono do token selecionado ou GM; sussurros táticos para inimigos são enviados apenas aos GMs (`ChatMessage.getWhisperRecipients("GM")`).
- Dados pessoais / pagamentos: não aplicável — módulo local de VTT sem coleta de PII ou credenciais.

## 9. Estratégia de testes

- **Unitários puros (`tests/knowledge-revolt.test.ts`)**: `AC-038` (curva Perfil A em níveis/atributos extremos), `AC-039` (estrutura D&D 5e v5 dos 3 itens e imunidades), `AC-040` (célula livre mais próxima + iniciativa `creator - 0.01`), `AC-041` (Sussurros 1x/rodada global + gatilhos de dissipação), `AC-045` (guardrails da feature).
- **Integração com mocks (`tests/knowledge-revolt.test.ts`, `tests/roll-dispatcher.test.ts`)**: `AC-042` (auto-provisionamento idempotente, spawn desvinculado, Active Effect INT e cleanup), `AC-043` (`requestSingleCheck` em `mtb`/`rer`/`native`), `AC-044` (resolução de Desafio Mental e Estudo Agarrado aliado vs inimigo).
- **Guardrails constitucionais (`tests/principles.test.ts`)**: `@principle:P-003`, `@principle:P-011`, `@principle:P-013`, `@principle:P-014`.

## 10. Operação e observabilidade

- Logs padronizados em Inglês (`P-012`) com prefixo `Endless Tower | [KnowledgeRevolt]` registrando provisionamento do Ator-Molde/Macro, invocação (com resumo de PV/CA/DC), consumo de Sussurros Reveladores na rodada e motivo de dissipação.
- Diagnóstico acessível via API pública `game.modules.get("endless-tower").api.ensureKnowledgeRevoltAssets()`.

## 11. Reversão e recuperação

- **Recuperação em runtime**: Ausência de Sequencer ou Midi-QoL não interrompe spawn nem ficha; falhas em `mtb`/`rer` fazem fallback transparente para rolagem nativa D&D 5e; o botão **Dissipar** no card e `api.dismissKnowledgeRevolt()` oferecem limpeza manual imediata caso um hook externo falhe.
- **Reversão de versão**: Reverter o commit e remover opcionalmente o Ator-Molde `Fragmento Revolto (Molde)` e a Macro `Invocar Revolta do Conhecimento`; nenhum documento preexistente do mundo é modificado destrutivamente.

## 12. Métricas de sucesso

- **100%** dos critérios `AC-038`..`AC-045` em status PASS via Vitest.
- **0** violações nos princípios `P-003`, `P-006`, `P-011`, `P-013`, `P-014` e `onp-spec audit --ci` com exit code `0`.
- **1** único Ator-Molde e **1** única Macro criados mesmo após múltiplas execuções de `ensureKnowledgeRevoltAssets()`.

## 13. Glossário e domínios

- **Fragmento Revolto**: Constructo Miúdo voador efêmero gerado pela entrada 15 da tabela **Falha Mágica** (*Revolta do Conhecimento*).
- **Perfil A**: Curva de escalonamento acordada (`CA = 11 + mod SAB pos.`, `PV = máx(8, Nível×3 + mod SAB pos.×3)`, ataque `máx(2, PB + mod INT)`, dano `(1 + ⌊PB/2⌋)d6 + mod INT pos.` Força).
- **Sussurros Reveladores**: Passiva que concede `+1d4` **estritamente uma única vez por rodada no total** ao primeiro ataque contra o criador enquanto o constructo não estiver agarrado nem incapacitado.
- **Domínios vinculados**: `knowledge-revolt`, `critical-encounter`, `roll-dispatcher`, `endless-tower-design-system`.

## 14. Alternativas e decisões

Todas as decisões arquiteturais e alternativas rejeitadas (World Actor por invocação, edição do JSON da tabela crítica, chamada direta a APIs de rolagem) estão registradas na [ADR-003](adr.md#alternativas-consideradas). Nenhuma decisão pendente.

## 15. Dependências e compatibilidade

- Foundry VTT `v13.351`, sistema `dnd5e` `v5.2.5`.
- Opcionais em runtime com degradação graciosa: `midi-qol`, `monks-tokenbar`, `epic-rolls-5e`, `sequencer`, `dae`, `dfreds-convenient-effects`.

## 16. Performance e capacidade

- **Cálculo de ficha e célula livre**: Puramente síncrono em memória sobre os tokens da cena ativa (`O(T)` onde `T` é o número de tokens na cena, `< 1 ms` p95 para `T <= 100`).
- **Hooks de ataque/atualização**: Early-return `O(1)` via leitura de flag `flags.endless-tower.knowledgeRevolt` — impacto nulo quando não há constructo ativo na cena.
- **Tamanho de bundle**: Incremento estimado inferior a `15 KB` não-comprimidos em `dist/endless-tower.js`.

## 17. Migração e implantação

- Sem migração destrutiva de banco de dados.
- Ao executar `npm run build`, `dist/endless-tower.js` é atualizado; na primeira inicialização como GM (`ready`), `ensureKnowledgeRevoltAssets()` cria o Ator-Molde e a Macro de forma idempotente se ainda não existirem.

## 18. Perguntas e suposições

- **Suposições vinculadas**: `ASM-033`, `ASM-034`, `ASM-035` registradas e confirmadas em [Spec](spec.md#suposições).
- **Perguntas em aberto**: Nenhuma.

## 19. Marcos e acompanhamento

- **Marco 1**: Documentação `onp-spec`, análise de impacto e aprovação do plano (`T-001`..`T-006` planejadas).
- **Marco 2**: Extensão `roll-dispatcher` + motor puro e contrato visual (`T-001`, `T-002`, `T-003`).
- **Marco 3**: Adaptador Foundry completo e integração em `src/main.ts` (`T-004`).
- **Marco 4**: Testes automatizados, build de produção e auditoria `onp-spec` limpa (`T-005`, `T-006`).

## 20. Revisão e rastreabilidade

- **Matriz PRD → ADR → TDD → Spec → Tarefas → Testes**:
  - `US-036` / `AC-038`, `AC-039` → `ADR-003` → Seção 5 → `T-002`, `T-005` → `tests/knowledge-revolt.test.ts` (`@spec:AC-038`, `@spec:AC-039`)
  - `US-037` / `AC-040`, `AC-041` → `ADR-003` → Seções 5 e 6 → `T-002`, `T-004`, `T-005` → `tests/knowledge-revolt.test.ts` (`@spec:AC-040`, `@spec:AC-041`)
  - `US-038` / `AC-042` → `ADR-003` → Seção 5 → `T-004`, `T-005` → `tests/knowledge-revolt.test.ts` (`@spec:AC-042`)
  - `US-039` / `AC-043` → `ADR-003` / `P-013` → Seção 5 → `T-001`, `T-005` → `tests/roll-dispatcher.test.ts` (`@spec:AC-043`)
  - `US-039` / `AC-044` → `ADR-003` → Seções 5 e 8 → `T-004`, `T-005` → `tests/knowledge-revolt.test.ts` (`@spec:AC-044`)
  - `US-040` / `AC-045` → `P-003`/`P-011`/`P-013`/`P-014` → Seções 4 e 9 → `T-002`, `T-003`, `T-005` → `tests/knowledge-revolt.test.ts` (`@spec:AC-045`) e `tests/principles.test.ts`
