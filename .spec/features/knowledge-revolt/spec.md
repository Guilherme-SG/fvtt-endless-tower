<!-- onp-spec:documentation-contract=v1 -->

# Spec: Revolta do Conhecimento (`knowledge-revolt`)

> feature: knowledge-revolt
> status: implementada

## Contexto

Materializar a criatura e a automação completa da entrada **Revolta do Conhecimento** da tabela de Falha Crítica Mágica (`data/tables/critical/fvtt-RollTable-falha-magica-1F8deqwydI5uOFXI.json`), fornecendo um constructo Miúdo voador escalado dinamicamente pelos atributos do conjurador (Inteligência para ofensiva, Sabedoria para defensiva), uma macro/botão de invocação e gerenciamento automático de ciclo de vida, efeitos e interações no chat do Foundry VTT (v13, D&D 5e v5.2.5).

## Histórias

### US-036 — Escalonamento Dinâmico do Constructo (INT Ofensivo e SAB Defensivo)

Como Mestre conduzindo uma falha crítica mágica na mesa,
quero que as estatísticas do constructo `Fragmento Revolto de <Criador>` sejam calculadas automaticamente a partir da Inteligência (ofensivo), Sabedoria (defensivo), Nível e Bônus de Proficiência do conjurador,
para que a criatura seja um incômodo tático proporcional e sempre mais fraco que o criador, sem virar um chefe punitivo nem exigir cálculo manual em combate.

#### AC-038 — Cálculo puro da ficha escalada (Perfil A)

- **Dado** os dados de um criador (nome, nível, bônus de proficiência, Inteligência e Sabedoria, inclusive casos com modificadores baixos ou negativos),
- **Quando** o motor de regras puras calcula as estatísticas do constructo (`computeKnowledgeRevoltStats`),
- **Então** produz nome `"Fragmento Revolto de <Criador>"`, tamanho `"tiny"` (escala `0.5`), deslocamento voo `30` ft com `hover: true` e terrestre `0`, atributos `FOR 4`, `DES 12`, `CON 10`, `INT = máx(8, INT criador)`, `SAB = máx(8, SAB criador)`, `CAR 6`, `CA = 11 + máx(0, mod SAB)`, `PV = máx(8, Nível * 3 + máx(0, mod SAB) * 3)`, proficiência em salvaguarda de `SAB`, ataque `Chicote de Glifos` (`msak`, alcance `15` ft, bônus `máx(2, PB + mod INT)`, dano `(1 + floor(PB / 2))d6 + máx(0, mod INT)` de `force`), CD da reação `8 + PB + máx(0, mod INT)` e CD do desafio mental/estudo `13 + PB`.

#### AC-039 — Construção dos itens D&D 5e v5 com ataque único, 2 features táticas sem dano e 3 ações de controle na ficha

- **Dado** o bloco calculado de `Fragmento Revolto de <Criador>`,
- **Quando** o sistema gera a atualização do ator e seus itens embutidos (`buildKnowledgeRevoltActorUpdate` e `buildKnowledgeRevoltItems`),
- **Então** o ator recebe imunidade a dano `poison` e às condições `poisoned`, `exhaustion`, `petrified`, `paralyzed`, `charmed`, `frightened` (mantendo suscetibilidade a `grappled` e `restrained`), e 6 itens embutidos prontos para Midi-QoL/D&D 5e v5: (1) ação **Chicote de Glifos** (único ataque de dano de Força, 4,5m), (2) passiva **Sussurros Reveladores** (`+1d4` **uma única vez por rodada no total**), (3) reação **Repreensão do Instrutor** (sem dano, gatilho em qualquer magia incluindo truques a até 9m, salvaguarda de Sabedoria), e os 3 itens de controle acionáveis na ficha (**Desafio Mental**, **Estudar Agarrado** e **Dissipar Fragmento**).

---

### US-037 — Posicionamento, Iniciativa Multi-Cena e Ciclo de Vida Automático

Como Mestre gerenciando cenas simultâneas no Foundry VTT,
quero que o constructo apareça no espaço desocupado mais próximo do criador, entre na iniciativa logo após o turno dele, respeite o limite global de 1 uso por rodada de **Sussurros Reveladores** e desapareça automaticamente quando as condições da tabela forem atingidas,
para que o combate flua sem atrito e sem vazamento de estado entre cenas ou rodadas.

#### AC-040 — Posicionamento adjacente livre e iniciativa imediatamente após o criador

- **Dado** a posição do token do criador, o grid da cena com eventuais tokens ocupando quadrados vizinhos e o combate associado ao token (`token.combatant?.combat`),
- **Quando** o sistema calcula o ponto de invocação (`findNearestUnoccupiedGridPosition`) e a iniciativa do constructo (`computeSummonInitiative`),
- **Então** escolhe a célula desocupada mais próxima do criador sem sobrepor outro token quando houver espaço livre, e define a iniciativa como `creatorInitiative - 0.01` no combate do próprio token (nunca dependendo de `game.combat` global).

#### AC-041 — Controle global por rodada de Sussurros Reveladores e gatilhos de desaparecimento

- **Dado** um constructo ativo vinculado a um criador e um combate em andamento,
- **Quando** avalia se **Sussurros Reveladores** pode aplicar `+1d4` (`canTriggerRevealingWhispers`) e se o constructo deve ser dissipado (`shouldDismissKnowledgeRevolt`),
- **Então** **Sussurros Reveladores** só permite disparo se o constructo não estiver agarrado nem incapacitado, o alvo for o criador e a rodada atual do combate ainda não tiver consumido o bônus global (impedindo ataques extras ou outros inimigos de somarem `+1d4` na mesma rodada); e o desaparecimento dispara quando os PV do constructo chegarem a `0`, os PV do criador chegarem a `0`, o criador ficar `incapacitated`, ou o combate encerrar.

---

### US-038 — Macro, Botão no Card da Tabela e Ator-Molde Reutilizável

Como Mestre,
quero invocar o constructo com 1 clique por meio de uma Macro auto-criada ou de um botão injetado no card da tabela **Revolta do Conhecimento**, mantendo um único Ator-Molde na barra de Atores,
para que a invocação seja instantânea e o mundo permaneça organizado.

#### AC-042 — Auto-provisionamento idempotente, spawn desvinculado e Active Effect de desvantagem em INT

- **Dado** um mundo Foundry com GM ativo,
- **Quando** `ensureKnowledgeRevoltAssets` e `summonKnowledgeRevolt` são executados para um token criador,
- **Então** existe no máximo um Ator-Molde (`Fragmento Revolto (Molde)`) e uma Macro (`Invocar Revolta do Conhecimento`) sem duplicatas, o token invocado é desvinculado (`actorLink: false`, `0.5×0.5`) com ficha/itens escalados, o criador recebe automaticamente um Active Effect impondo desvantagem em testes de habilidade de Inteligência enquanto o constructo viver, e `dismissKnowledgeRevolt` remove o token/combatente e limpa os efeitos do criador.

---

### US-039 — Interações de Chat via Despachante Unificado (`P-013`)

Como jogador ou Mestre durante o encontro com o constructo,
quero acionar pelo chat o **Desafio Mental (Ação Bônus · INT CD 13 + PB)** e o **Estudo Agarrado (Ação Bônus · Investigação CD 13 + PB)** respeitando automaticamente o motor de rolagem configurado no Midi-QoL,
para que a resolução mecânica e narrativa seja fluida e consistente com o restante da Torre.

#### AC-043 — Suporte a testes d20 individuais no RollDispatcher (`mtb`, `rer` e `native`)

- **Dado** o despachante central `src/features/roll-dispatcher/`,
- **Quando** uma feature solicita um teste individual de atributo (`ability: "int"`) ou perícia (`skill: "inv"`) via `requestSingleCheck` com CD, vantagem/desvantagem e `rollMode`,
- **Então** o despachante consulta `resolveConfiguredRollEngine` (Midi-QoL `playerRollSaves`), monta e executa corretamente no motor ativo (`MonksTokenBar.requestRoll`, `EpicRolls5e.requestRoll` ou fallback nativo `actor.rollAbilityTest` / `actor.rollSkill`), normalizando o total e preservando `cancelled` quando cancelado.

#### AC-044 — Resolução do Desafio Mental e do Estudo Agarrado

- **Dado** um constructo ativo com seu card de chat interativo,
- **Quando** o criador vence o **Desafio Mental** (`total >= 13 + PB`), ou um agarrador vence o **Estudo Agarrado** (`total >= 13 + PB` com o constructo sob condição `grappled`),
- **Então** o sucesso no Desafio Mental dissipa o constructo e remove a desvantagem em INT do criador; o sucesso no Estudo Agarrado notifica o Mestre para revelar 1 fragmento de memória/segredo e aplica o bônus tático leve (aliado concede efeito temporário de Vantagem no próximo Desafio Mental do criador, anulando a desvantagem em INT; inimigo recebe em sussurro ao Mestre um resumo tático real do criador contendo espaços de magia, resistências e maior/menor salvaguarda).

#### AC-046 — Card de invocação secreto para o GM e ações de controle persistentes na ficha da criatura

- **Dado** a invocação de um `Fragmento Revolto de <Criador>` durante uma sessão de RPG com muitas mensagens de chat,
- **Quando** o constructo é invocado e o GM interage diretamente com os itens de controle na ficha do constructo (**Desafio Mental**, **Estudar Agarrado** e **Dissipar Fragmento**),
- **Então** o card inicial `.et-knowledge-revolt-card` é enviado estritamente como sussurro secreto para os GMs (`whisper: getWhisperRecipients("GM")`), e clicar em qualquer uma das 3 features de controle na ficha intercepta o uso do item e executa a respectiva ação (`handleMentalChallenge`, `handleStudyGrappled` ou `dismissKnowledgeRevolt`) com a mesma fidelidade dos botões do chat.

---

### US-040 — Conformidade Arquitetural, Visual e Canônica (`P-003`, `P-011`, `P-013`, `P-014`)

Como mantenedor do módulo Endless Tower,
quero que toda a feature siga Vertical Slices com lógica pura, contratos do Celestial Chronicle Design System, despacho de rolagem unificado e barreira anti-spoiler do cânone,
para que a auditoria constitucional permaneça 100% íntegra.

#### AC-045 — Guardrails de arquitetura, design system, despacho e anti-spoiler canônico

- **Dado** a implementação completa em `src/features/knowledge-revolt/`, `src/features/roll-dispatcher/`, `src/features/design-system/agentic-tokens.ts` e `styles/design-system/chat.css`,
- **Quando** a suíte de testes constitucionais (`tests/principles.test.ts`) e os testes da feature são executados,
- **Então** `rules.ts` não referencia globais do Foundry (`P-003`), `.et-knowledge-revolt-card` cumpre o contrato `chat-feature-card` sem cores hex hardcoded nem `style=` inline (`P-011`), nenhuma chamada direta a `EpicRolls5e`/`MonksTokenBar` ocorre fora de `roll-dispatcher` (`P-013`), e todas as strings voltadas ao Foundry em `config.ts` estão em PT-BR diegético sem termos `gm_truth` (`P-014`).

## Fora de escopo

- Alteração direta do arquivo JSON histórico da tabela crítica `data/tables/critical/fvtt-RollTable-falha-magica-1F8deqwydI5uOFXI.json` (o botão de invocação é injetado dinamicamente no hook de renderização do chat).
- Geração de arte customizada `.webp` nesta entrega (o usuário optou por usar ícone padrão do Foundry editável no Ator-Molde ou nas *Module Settings*).
- Alteração ou criação de documentos em `vendor/canon/`.

## Suposições

| ID | Suposição | Status | Resolução |
|---|---|---|---|
| ASM-033 | O constructo usa tamanho Miúdo (`tiny`, `0.5×0.5`) com voo pairado `30` ft, nome `Fragmento Revolto de <Criador>`, ataque único `Chicote de Glifos` (`msak`, alcance `15` ft, dano de Força) e Perfil A de escalonamento (INT ofensivo, SAB defensivo). | confirmada | Acordado diretamente com o usuário na entrevista `/grill-me` em `2026-12-14`. |
| ASM-034 | As duas features táticas são sem dano direto: **Sussurros Reveladores** (`+1d4` **apenas no primeiro ataque da rodada no total** contra o criador enquanto o constructo não estiver agarrado/incapacitado) e **Repreensão do Instrutor** (Reação a qualquer magia incluindo truques a 9m, salvaguarda de SAB para não perder Reações até o início do próximo turno). | confirmada | Confirmado e refinado pelo usuário em `2026-12-14`. |
| ASM-035 | O ícone inicial do Ator-Molde usa um ícone padrão nativo do Foundry (configurável nas *Module Settings* e editável diretamente no Ator-Molde), e o Ator-Molde + Macro são auto-provisionados de forma idempotente pelo GM. | confirmada | Escolhido pelo usuário na pergunta 11 da entrevista em `2026-12-14`. |

## Perguntas em aberto

Nenhuma.

## Documentos relacionados

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)
