<!-- onp-spec:documentation-contract=v1 -->

# ADR: camping system (ADR-003)

> feature: camping-system
> status: revisado

[PRD](prd.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)

## Identificação e contexto

- **Decisão**: `ADR-003` — Arquitetura do Sistema de Acampamento Multi-Campanha, Extensão de Rolagens em Grupo (`roll-dispatcher`) e Entrega Segura do Dado de Inspiração do Descanso.
- **Data**: `2026-12-03` · **Responsável**: Antigravity (aprovado pelo cliente Guilherme-SG).
- **Domínios**: `camping-system` (novo), `roll-dispatcher` / `midi-roll-system-unification` (extensão), `endless-tower-design-system` (extensão de contrato).

## Restrições e regras anteriores

- Preserva integralmente os contratos anteriores de `ADR-001` (manobras de combate preservam fluxo defensivo), `ADR-002` (`P-013` exige que todas as rolagens d20 passem por `src/features/roll-dispatcher/`) e `P-011` (governança W3C DTCG e Anti-Box-in-Box em chat cards).
- Documentos históricos em `.spec/features/midi-roll-system-unification/`, `.spec/features/endless-tower-design-system/` e `.spec/features/combat-maneuvers/` permanecem intocados conforme `.agents/skills/onp-spec-driven/references/preservacao.md`.

## Alternativas consideradas

1. **Identificar campanhas automaticamente pelos jogadores/atores na cena vs. Chave explícita de campanha (`campaignId`)**:
   - *Automática*: falha quando campanhas diferentes compartilham os mesmos jogadores ou trocam de cena após queda de luz.
   - *Explícita (escolhida)*: selectbox + textfield no setup do GM, máximo 1 sessão por `campaignId`, máximo 1 sessão `active` por vez (auto-pausando sessões anteriores) e confirmação em missclick.
2. **Despachar rolagens do acampamento direto no adaptador da feature vs. Estender `src/features/roll-dispatcher/`**:
   - *Direto*: violaria `P-013` e duplicaria lógica de MTB socket / Epic Rolls / nativo.
   - *Estender `roll-dispatcher` (escolhida)*: adiciona `requestGroupCheckRoll` + interceptação escopada `dnd5e.preRollSkill`/`preRollTool` para atributos alternativos, mantendo compatibilidade 100% com `requestContestedSkillRoll`.
3. **Executar a atividade `"Descansar"` do item para conceder o Dado de Inspiração vs. Ajustar item + garantir `ActiveEffect` diretamente**:
   - *Executar `"Descansar"`*: gera card extra no chat e depende do fluxo de atividade do item.
   - *Manipulação direta idempotente (escolhida)*: adiciona o item (se ausente) com `uses.spent = 0`, garante o `ActiveEffect` ativo no ator sem duplicar mensagem, distingue Normal vs. Abençoado por nome/`compendiumSource` (não por `identifier`, pois ambos compartilham o mesmo) e reaplica após `actor.longRest()` devido a `dae.specialDuration: ["longRest"]`.

## Decisão e justificativa

Adotar todas as soluções escolhidas acima:
1. Registro persistente `campCampaigns` + `campSessions` em World Settings com apenas 1 sessão `active` simultânea e proteção contra missclick por `campaignId`.
2. Extensão retrocompatível de `src/features/roll-dispatcher/` com `requestGroupCheckRoll`, `requestSingleCheckRoll` e `registerAbilityOverride` (sincronizado via socket para clientes).
3. Entrega e revogação determinísticas do Dado de Inspiração do Descanso / Abençoado com preservação pós-`longRest()`.
4. Novo estilo escopado em `styles/design-system/camping.css` e registro de `.et-camping-chat-card` em `src/features/design-system/agentic-tokens.ts` e `styles/design-system/chat.css`.

## Consequências e riscos

- **Ganhos**: Isolamento absoluto entre campanhas com jogadores repetidos, tolerância a queda no meio de uma fase de rolagem, zero acoplamento a módulos externos de UI de rolagem dentro de `camping` e conformidade integral com `P-003`/`P-011`/`P-012`/`P-013`.
- **Custos**: Pequeno acréscimo de superfície no `roll-dispatcher` (coberto por novos testes em `tests/roll-dispatcher.test.ts`) e etapa explícita de seleção de campanha pelo GM ao abrir novo acampamento.
- **Mitigação**: Ver seção de riscos no [TDD](design.md#6-riscos-e-mitigação).

## Validade, revisão e substituição

Esta decisão não substitui `ADR-002` nem `endless-tower-design-system`; apenas os estende aditivamente. Deve ser revisada caso `midi-qol` ou `dnd5e` alterem os hooks `dnd5e.preRollSkill` / `dnd5e.preRollTool` em futuras versões maiores.

## Respostas e aprovação

- **Pergunta**: Aprovação do blueprint multi-campanha, extensão de `roll-dispatcher` e `design-system`, regra de missclick por campanha explícita e fluxo completo `onp-spec --grande`.
- **Resposta literal do cliente**: `"Sim — criar a especificação completa (onp-spec --grande: PRD, ADR, TDD, Research, Spec, Tasks, Impacto) e já implementar, testar e validar tudo até passar no audit --ci"` (complementada por *"ao iniciar um acampamento o sistema pode pedir ao GM qual é a campanha (selectbox + textfield para campanha não registrada...)"*).
- **Origem e data**: Ferramenta nativa `ask_question` em `2026-12-03`.

## Documentos relacionados

[PRD](prd.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)
