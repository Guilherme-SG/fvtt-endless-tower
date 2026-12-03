<!-- onp-spec:documentation-contract=v1 -->

# Spec: Unificação do Sistema de Rolagens ao Midi-QoL

> feature: midi-roll-system-unification
> status: implementada

## Contexto

Centralizar e respeitar dinamicamente o sistema de rolagem configurado no Midi-QoL (`mtb`, `rer` ou fallback nativo D&D 5e) em disputas contestadas e futuras features de testes d20, mantendo o diálogo de seleção de perícia do defensor nas manobras de combate.

## Histórias

### US-031 — Resolução Dinâmica do Motor de Rolagem via Midi-QoL

Como Mestre ou jogador utilizando o alternador de rolagem da Torre,
quero que o módulo consulte automaticamente a configuração `playerRollSaves` do Midi-QoL antes de iniciar testes contestados,
para que a interface exibida corresponda exatamente ao sistema ativo na mesa sem conflitos visuais.

#### AC-031 — Resolução do sistema ativo a partir das configurações do Midi-QoL

- **Dado** que o Midi-QoL está ativo (com `playerRollSaves` em `"mtb"`, `"rer"`, `"chat"` ou `"none"`) ou desativado, e considerando a disponibilidade real dos módulos `MonksTokenBar` e `EpicRolls5e`,
- **Quando** o sistema consulta o resolvedor de motor de rolagem (`resolveConfiguredRollEngine`),
- **Então** retorna `"mtb"` quando configurado em `"mtb"` e o Monk's Token Bar está disponível, `"rer"` quando configurado em `"rer"` e o Epic Rolls 5e está disponível, e realiza fallback automático para `"native"` caso o módulo configurado esteja ausente ou o Midi-QoL esteja inativo/em modo padrão.

---

### US-032 — Disputa Contestada via Monk's Token Bar com Compatibilidade GM/Jogador

Como participante de uma manobra de combate enquanto o Midi-QoL usa Monk's Token Bar,
quero que o defensor ainda escolha entre Atletismo e Acrobacia e que o card contestado apareça pronto no chat para ambos rolarem,
para que a mesa mantenha o ritmo tático, controle de visibilidade e compatibilidade mesmo quando um jogador inicia a manobra.

#### AC-032 — Montagem de payload e extração de totais para Monk's Token Bar

- **Dado** uma requisição de disputa contestada com perícias do atacante e defensor, bônus/vantagens e modo de visibilidade (`publicroll`, `gmroll`, `blindroll` ou `selfroll`),
- **Quando** o sistema constrói o payload de `MonksTokenBar.requestContestedRoll` e processa `tokenresults`,
- **Então** o payload define `silent: true`, `fastForward: false`, converte `"publicroll"` para `"roll"` preservando os demais modos, e extrai corretamente os totais numéricos de atacante e defensor (mantendo vitória do defensor em empate via `determineContestWinner`).

#### AC-033 — Execução direta pelo Mestre ou via relay socket pelo Jogador no Monk's Token Bar

- **Dado** que o sistema resolvido é `"mtb"` e a disputa contestada é iniciada tanto em uma sessão do Mestre quanto em uma sessão de Jogador,
- **Quando** `requestContestedSkillRoll` é invocado,
- **Então** o Mestre chama `game.MonksTokenBar.requestContestedRoll` diretamente com `callback`, enquanto o Jogador delega via socket (`ROLL_DISPATCHER_MTB_CONTESTED_REQUEST`) ao GM ativo (recebendo os totais via `ROLL_DISPATCHER_MTB_CONTESTED_RESULT`), ou realiza fallback para rolagem nativa caso não exista GM ativo.

---

### US-033 — Preservação de Epic Rolls 5e e Fallback Nativo no Despachante Unificado

Como Mestre que alterna o Midi-QoL entre Monk's Token Bar e Epic Rolls 5e durante o Julgamento da Torre,
quero que o modo Epic Rolls continue funcionando integralmente com suporte a cancelamento e que o modo nativo D&D 5e sirva como rede de segurança,
para que nenhuma manobra falhe silenciosamente em qualquer combinação de módulos.

#### AC-034 — Execução via Epic Rolls 5e e fallback em caso de falha

- **Dado** que o Midi-QoL está configurado em `"rer"` e `ui.EpicRolls5e.requestRoll` está disponível,
- **Quando** uma disputa contestada é executada via `requestContestedSkillRoll`,
- **Então** `ui.EpicRolls5e.requestRoll` recebe `actors`, `contestants`, `type`, `contest` e `blindRoll` coerentes, retorna `{ cancelled: true }` se cancelado pelo usuário e faz fallback transparente para `actor.rollSkill` caso a API do Epic Rolls lance erro.

#### AC-035 — Execução nativa D&D 5e com normalização de retorno e desempate

- **Dado** que o sistema resolvido é `"native"` (por configuração `"chat"`/`"none"`, Midi-QoL inativo ou fallback),
- **Quando** `requestContestedSkillRoll` executa as rolagens de perícia,
- **Então** invoca `actor.rollSkill` no atacante e no defensor respeitando `rollMode`, aceita tanto retorno `Roll` único quanto array `[Roll]` do D&D 5e v5 e mantém o empate a favor do defensor.

---

### US-034 — Governança Constitucional e Desacoplamento de Rolagens (`P-013`)

Como mantenedor do módulo Endless Tower,
quero garantir por princípio constitucional e teste automatizado que nenhuma feature de combate ou perícia chame módulos de rolagem de UI diretamente fora do despachante central,
para que todas as features futuras herdem automaticamente o sistema configurado no Midi-QoL.

#### AC-036 — Delegação integral de Manobras ao despachante e proteção constitucional `P-013`

- **Dado** o código-fonte de `src/features/combat-maneuvers/` e demais features em `src/features/`,
- **Quando** a suíte de princípios e de integração verifica os adaptadores,
- **Então** `src/features/combat-maneuvers/adapter.ts` utiliza `requestContestedSkillRoll` de `../roll-dispatcher`, não possui nenhuma referência direta a `EpicRolls5e` ou `MonksTokenBar`, e todas as demais features sob `src/features/` obedecem ao guardrail `@principle:P-013`.

---

### US-035 — Broadcast do Prompt de Defesa para Todos os Owners e GMs

Como Mestre ou jogador dono de uma criatura alvo de uma manobra,
quero que o prompt de escolha defensiva (Atletismo vs Acrobacia) seja exibido simultaneamente para todos os jogadores com permissão `OWNER` no alvo e para todos os GMs ativos,
para que qualquer proprietário legítimo ou Mestre possa responder rapidamente sem ficar bloqueado quando um GM inicia a manobra.

#### AC-037 — Entrega simultânea do diálogo defensivo a todos os Owners e GMs ativos

- **Dado** um alvo com um ou mais jogadores `OWNER` (`ownership[id] === 3`) e um ou mais `GM`s ativos (independentemente de quem iniciou a manobra),
- **Quando** a manobra solicita a escolha de perícia defensiva (`Atletismo` vs `Acrobacia`),
- **Então** todos os jogadores `OWNER` ativos e todos os `GM`s ativos recebem o diálogo simultaneamente (via listener anexado no `ready`), a primeira resposta explícita define a perícia e fecha automaticamente os diálogos abertos nos demais clientes, e fechar o diálogo sem escolher (`X`) não interrompe a espera enquanto houver outros destinatários ativos.

## Fora de escopo

- Alteração de rolagens utilitárias não-d20 (`1dc` em `abracado-pelo-destino`, `1d4 - 1` em `sensorial-deturpation`, `RollTable.draw()` em `critical-encounter`).
- Alteração ou reescrita dos arquivos históricos em `.spec/features/combat-maneuvers/*`.
- Suporte a `flash-rolls-5e` (`ftb`).

## Suposições

| ID | Suposição | Status | Resolução |
|---|---|---|---|
| ASM-031 | No Monk's Token Bar (`mtb`), o card enviado ao chat usa `fastForward: false` por padrão para ambos os lados (permitindo ao Mestre ajustar visibilidade/modificadores antes de rolar). | confirmada | Validado contra `monks-tokenbar-api.js#L68-L73` e coerente com a resposta A2 do cliente (ambos rolam pelo card enviado ao chat). |
| ASM-032 | O arquivo `.agents/rules/onp-spec-gate.md` (com `trigger: always_on`) foi reforçado para exigir o fluxo completo do `onp-spec-driven` em todos os chats deste projeto. | confirmada | Consolidada em `.agents/rules/onp-spec-gate.md` na etapa `T-002`. |

## Perguntas em aberto

Nenhuma.

## Documentos relacionados

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)
