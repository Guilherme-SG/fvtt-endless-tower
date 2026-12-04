<!-- onp-spec:documentation-contract=v1 -->

# Pesquisa de produto: camping system

> feature: camping-system
> status: revisado

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md)

## Pergunta e hipótese

**Pergunta de produto e engenharia:** Como estruturar um loop completo de acampamento baseado em *GiffyGlyph's Darker Dungeons (Chapter 25)* para Foundry VTT v13 + D&D 5e v5 que mantenha engajamento humano entre jogadores e Mestre, evite colisões de telas de rolagem (*Monk's Token Bar* e *Epic Rolls 5e*), suporte atributos alternativos com fricção mínima e garanta persistência multi-campanha à prova de quedas de sessão no mesmo World?

**Hipótese:** Um fluxo em **Lobby visível sincronizado por campanha -> liberação explícita pelo GM** reduz colisões de UI (especialmente em *Epic Rolls 5e* e jogos em grupo como *Play a Game*), permite preparar magias/atributos alternativos antes do teste e preserva 100% do progresso parcial por campanha em World Settings mesmo após quedas de energia/internet ou troca para outra campanha no mesmo World.

## Concorrentes e alternativas

| Produto / alternativa | Comportamento observado | Fonte primária | Data da consulta | Limitações |
|---|---|---|---|---|
| **GiffyGlyph's Darker Dungeons (Ch. 25)** | Define o ciclo em 5 passos (Make Camp, Lookout, Camp Activities, Sleep, Pack Up), CD dinâmico (5/10/15 conforme falhas), vigília com `INT (Survival)`, 8 atividades, *Useful Magic Spells* e *Ambushed / False Alerts*. | Anexos fornecidos pelo cliente (pp. 78–82) | 2026-12-03 | Regras em PDF sem automação VTT, sem adaptação para o *Dado de Inspiração do Descanso* do mundo Endless Tower e sem persistência multi-campanha. |
| **Rest Recovery 5e** (Foundry VTT) | Substitui o diálogo padrão de descanso longo com recuperação parcial de dados de vida, consumo automático de rações/água e exaustão. | Pesquisa web (foundryvtt.com) | 2026-12-03 | Não implementa o ritual colaborativo de Montagem, Vigília em lobby, Atividades de Acampamento, *O Show Tem Que Continuar* / *Solitude* nem painel de Emboscadas/Alarmes Falsos. |
| **Stress Points & Rest** (Foundry VTT) | Pede salvaguardas de Constituição contra CD ambiental com bônus de saco de dormir/tenda e rastreamento de estresse. | Pesquisa web (foundryvtt.com) | 2026-12-03 | Focado em estresse e sono; não cobre lobby de vigília, atividades sociais/criativas nem a economia do Dado de Inspiração do Descanso. |
| **Macro avulsa / fluxo manual no chat** | O GM pede testes manualmente via chat/MTB e edita itens na ficha à mão. | Processo atual da mesa | 2026-12-03 | Alta fricção para o GM (lembrar CDs, atribuir atributos alternativos, conferir bênçãos e criar/recarregar itens manualmente); sem persistência estruturada entre sessões interrompidas. |

## Evidências e dados

1. **Inspeção local de `MonksTokenBar` (`D:\FoundryVTT\Data\modules\monks-tokenbar\`)**:
   - Em `monks-tokenbar-api.js#L33-L56`, `MonksTokenBarAPI.requestRoll(tokens, options)` aceita array de entradas `{ token, keys: { advantage, disadvantage } }` e `options: { request, dc, showdc, silent: true, fastForward: false, rollMode, flavor, callback }`.
   - Em `monks-tokenbar-api.js#L34`, apenas GMs (ou jogadores se `allow-roll` estiver ativo) criam cards; portanto, o padrão já adotado em `roll-dispatcher` (execução pelo `activeGM` via socket) garante 100% de compatibilidade.
   - Em `systems/dnd5e-rolls.js#L166-L221`, o módulo invoca `actor.rollSkill({ skill }, ...)`, `actor.rollAbilityCheck({ ability }, ...)`, `actor.rollSavingThrow({ ability }, ...)` e `item.rollToolCheck({ tool }, ...)` — confirmando que interceptar `dnd5e.preRollSkill` e `dnd5e.preRollTool` altera `config.ability` de forma transparente no motor nativo e no MTB.
2. **Inspeção local de `EpicRolls5e` (`D:\FoundryVTT\Data\modules\epic-rolls-5e\`)**:
   - Em `scripts/app/EpicRoll.js#L237-L250`, `EpicRolls5e.requestRoll` dispara um overlay em tela cheia por chamada usando `type` (`skill.<key>`, `save.<key>`, `check.<key>`, `tool.<key>`) e chama `actor.rollSkill` / `actor.rollToolCheck` / `actor.rollAbilityCheck` / `actor.rollSavingThrow`. Logo, também respeita `dnd5e.preRollSkill` e `dnd5e.preRollTool`, além de exigir fila sequencial entre lotes heterogêneos para evitar colisões visuais de overlay.
3. **Inspeção direta do Compêndio `world.endless-tower-items` via Foundry MCP (`2026-12-03`)**:
   - **Dado de Inspiração do Descanso** (`9S93XkjlgEB4E8kt`) e **Dado de Inspiração do Descanso Abençoado** (`OTMFafUt9FENxDDh`):
     - Ambos têm `system.uses = { max: "1", spent: 1 }` inicialmente e um `ActiveEffect` embedded com `transfer: false`, `flags.dae.specialDuration: ["longRest"]`, `duration.seconds: 86400`, e bônus opcionais de `flags.midi-qol.optional.*`.
     - **Descoberta crítica**: ambos possuem o **mesmo `system.identifier`: `"dado-de-Inspiracao-do-descanso"`**. Comparar por `identifier` causaria colisão entre a versão normal e a abençoada; é obrigatório distinguir por `name` exato ou `_stats.compendiumSource` / `flags.core.sourceId`.
     - **Descoberta crítica 2**: como `dae.specialDuration` contém `["longRest"]`, acionar `actor.longRest()` ao encerrar o acampamento removeria o `ActiveEffect` recém-ganho se ele não for reaplicado/garantido imediatamente após a conclusão do descanso longo.
   - **O Show Tem Que Continuar** (`tNIIffvJDHG1BwhN`):
     - Concede vantagem em testes de *Performance (Carisma)* e ferramentas de jogos de azar, e na ação *"Tocar uma Música"* ou *"Jogar um Jogo"* com sucesso concede o **Dado de Inspiração do Descanso Abençoado**.
   - **Solitude** (`5YlxvEZJwiwxdjwI`):
     - Concede **vantagem** em *"Relaxar em Solitude"* e **Dado de Inspiração do Descanso Abençoado** ao invés do normal em caso de sucesso.

## Viabilidade matemática e estatística

- **Custo de implementação vs. ganho operacional**: A estimativa de esforço concentra-se em 1 nova Vertical Slice (`src/features/camping/`), extensão de 1 adaptador compartilhado (`roll-dispatcher`) e estilos no Design System. Como as rolagens aproveitam `requestGroupCheckRoll` e a interface usa estado sincronizado sem servidor externo, o custo recorrente de manutenção é baixo e elimina controle manual de DC, checagem de bênçãos, concessão de itens e isolamento entre campanhas.
- **Limitações**: Dados quantitativos de tempo de preparação em mesa antes da feature não foram coletados em log histórico (lacuna registrada: análise de adoção pós-lançamento requer observação nas sessões reais).

## Proposta e alternativas ao pedido

1. **Estrutura de fases**: Montagem (quando não pulada -> DC 5/10/15) -> Vigília -> Atividades -> Painel de Noite/Emboscadas do GM (sem fase de Dormir/CON Save, evitando fadiga de rolagens extras).
2. **Atributo alternativo com fricção mínima**: Seletor em 1 clique (`STR | DEX | CON | INT | SAB | CAR` / `CHA`) direto no card de escolha do jogador no lobby + interceptação via `dnd5e.preRollSkill` / `dnd5e.preRollTool` no `roll-dispatcher`.
3. **Multi-campanha com chave explícita**: Registro persistente de campanhas em World Settings (`campCampaigns` + `campSessions`), com selectbox + textfield para nova campanha, guarda contra missclick quando a campanha já tem acampamento salvo e regra de apenas 1 sessão `active` por vez (pausando automaticamente outras campanhas sem perda de dados).

## Decisão e experimento

Todas as 12 decisões de produto, a política híbrida de idioma (PT-BR para textos ao jogador, Inglês para magias e testes D&D 5e) e a estratégia multi-campanha explícita foram aprovadas pelo cliente via `/grill-me` e `ask_question` em `2026-12-03` (`"Sim — criar a especificação completa (onp-spec --grande: PRD, ADR, TDD, Research, Spec, Tasks, Impacto) e já implementar, testar e validar tudo até passar no audit --ci"`). Validação automática via suítes Vitest (`tests/camping.test.ts`, `tests/roll-dispatcher.test.ts`, `tests/principles.test.ts`), `npm run build` e `onp-spec audit --ci`.

## Documentos relacionados

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md)
