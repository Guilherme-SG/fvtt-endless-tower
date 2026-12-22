<!-- onp-spec:documentation-contract=v1 -->

# Spec: Sistema de Acampamento (`camping-system`)

> feature: camping-system
> status: implementada

## Contexto

Oferecer um sistema completo, interativo e persistente por campanha para conduzir acampamentos e descansos longos em grupo no Foundry VTT (baseado em *GiffyGlyph's Darker Dungeons*), integrado ao `roll-dispatcher` do Midi-QoL, ao Celestial Chronicle Design System e aos itens de inspiração do mundo Endless Tower.

## Histórias

### US-041 — Acesso pelo Painel de Jogadores e Gestão Multi-Campanha Persistente

Como Mestre que conduz múltiplas campanhas (inclusive com jogadores repetidos) no mesmo World,
quero iniciar, pausar, retomar e proteger contra missclick o acampamento de cada campanha a partir de um botão claro no painel `#players`,
para que quedas de internet/energia ou trocas de campanha nunca façam perder o progresso de um acampamento em andamento nem vazem sessões entre campanhas.

#### AC-047 — Seleção explícita de campanha, guarda contra missclick e auto-pausa entre campanhas

- **Dado** um registro de campanhas e sessões (`campCampaigns`, `campSessions`) onde a Campanha A já possui uma sessão salva (ativa ou pausada),
- **Quando** o Mestre inicia uma sessão para uma campanha nova (Campanha B) ou tenta iniciar um novo acampamento selecionando novamente a Campanha A,
- **Então** iniciar a Campanha B pausa automaticamente a sessão da Campanha A mantendo todos os seus dados intactos, enquanto tentar iniciar outra sessão na Campanha A aciona um alerta de confirmação contra missclick permitindo escolher entre retomar o acampamento existente ou substituí-lo.

#### AC-048 — Isolamento de visibilidade entre campanhas e botão no `#players`

- **Dado** que existem sessões salvas de múltiplas campanhas (inclusive com jogadores repetidos) e apenas no máximo uma sessão está com status `active`,
- **Quando** a interface verifica qual sessão é visível para um cliente jogador ou GM e injeta o botão abaixo de *Request Trade* no painel `#players`,
- **Então** o GM sempre vê o botão de Acampamento (destacado quando há sessão ativa), e o jogador só vê o botão e a sessão quando há uma sessão `active` cujo participante pertence a ele (`OWNER`), nunca expondo sessões pausadas de outra campanha.

---

### US-042 — Montagem do Acampamento (*Making Camp*) ou Pulo para Locais Seguros

Como Mestre avaliando o local onde o grupo descansa,
quero escolher entre pular a montagem (estalagem/local pacificado -> CD 5) ou iniciar a Montagem com CD 10/15/20 em lobby flexível,
para que a qualidade do acampamento defina dinamicamente a dificuldade das atividades da noite.

#### AC-049 — Cálculo do CD de Atividades a partir da Montagem ou Pulo

- **Dado** uma sessão iniciada em modo `"skip"` ou em modo de dificuldade `"10"`, `"15"` ou `"20"` com participantes escolhendo `Survival` (`STR`/`INT`/`WIS`), perícias alternativas (`Athletics`, `Nature`, `Animal Handling`) sem trava rígida e flag opcional de falta de equipamento (desvantagem),
- **Quando** o acampamento pula a montagem ou conclui a fase de Montagem contabilizando falhas e magias aprovadas de sucesso automático (como *Create Bonfire*),
- **Então** pular a montagem avança direto para a Vigília com `activityDc = 5`, e concluir a Montagem ajusta `activityDc` para `5` (`0` falhas líquidas), `10` (`1` falha líquida) ou `15` (`2+` falhas líquidas).

---

### US-043 — Lobby e Teste de Vigília (*The Lookout*)

Como grupo decidindo quem montará guarda durante o descanso,
quero marcar em um lobby compartilhado quem ficará de vigília e aguardar o GM liberar a rolagem de `INT (Survival)`,
para que os jogadores possam usar preparativos antes do teste e quem falhar receba penalidade de vigilância durante a noite.

#### AC-050 — Seleção de vigias, espera pelo GM e penalidade automática por falha

- **Dado** participantes no lobby de Vigília onde parte do grupo confirma estar de vigília (com suporte a avanço forçado pelo GM),
- **Quando** o GM clica em "Iniciar Vigília" (ou avança direto para Atividades se nenhum vigia for escalado),
- **Então** os vigias pendentes rolam `INT (Survival)` via `roll-dispatcher` contra o `activityDc` (com vantagem se houver equipamento/magia ou *Alarm*, e sucesso automático se houver *Leomund's Tiny Hut*), marcando quem falhar com desvantagem para testes de `Perception` na noite e mantendo os vigias excluídos das atividades da Fase 3.

---

### US-044 — Atividades de Acampamento, Atividade Improvisada e Atributos Alternativos

Como jogador que não ficou de vigília,
quero escolher entre as 9 atividades (incluindo *Atividade Improvisada*) com seleção em 1 clique de atributo alternativo e lobby coordenado pelo GM,
para que o grupo evite duplicidades, resolva disputas como *Play a Game* e teste ideias criativas sem fricção.

#### AC-051 — Resolução das 9 atividades, *Play a Game* e *Atividade Improvisada*

- **Dado** participantes na fase de Atividades escolhendo *Cook Food*, *Brew Drinks*, *Play Music*, *Tell a Story*, *Repair an Item*, *Craft an Item*, *Play a Game*, *Relax in Solitude* ou *Atividade Improvisada* (com checkbox do GM indicando se vale inspiração),
- **Quando** o GM inicia as atividades e os resultados das rolagens são processados contra `activityDc`,
- **Então** *Cook Food* e *Brew Drinks* exibem os cards PT-BR com rolagem `1d4 + 1` quando aplicável, *Play Music* e *Tell a Story* validam alvo aliado diferente de si mesmo e do vigia, *Play a Game* dá vitória ao(s) maior(es) resultado(s) com 2+ jogadores ou testa contra `activityDc` com 1 jogador, e *Atividade Improvisada* concede inspiração somente se passar e o GM tiver habilitado o checkbox.

#### AC-052 — Atributo alternativo em 1 clique integrado ao `roll-dispatcher` (`P-013`)

- **Dado** um participante com atributo alternativo selecionado (por exemplo `Survival` usando `STR` ou `Performance` usando `CHA`) e configurado em qualquer motor do Midi-QoL (`mtb`, `rer` ou `native`),
- **Quando** o sistema despacha os testes pelo `requestGroupCheckRoll` do `roll-dispatcher` e registra o override de atributo para o ator,
- **Então** o payload é roteado pelo motor ativo configurado no Midi-QoL sem chamadas diretas a `EpicRolls5e`/`MonksTokenBar` fora do despachante, e o hook `dnd5e.preRollSkill`/`dnd5e.preRollTool` aplica automaticamente o atributo alternativo escolhido durante a rolagem.

---

### US-045 — Dado de Inspiração do Descanso e Bênçãos (*O Show Tem Que Continuar* e *Solitude*)

Como jogador recompensado por inspiração durante o acampamento,
quero receber automaticamente o *Dado de Inspiração do Descanso* (ou sua versão *Abençoada* conforme minhas bênçãos) com carga e efeito prontos na ficha,
para que não seja necessário gerenciar compêndio e cargas manualmente nem perder o benefício ao concluir o descanso longo.

#### AC-053 — Aplicação de bênçãos e entrega/recarga/preservação do Dado de Inspiração do Descanso

- **Dado** um participante que possui ou não *O Show Tem Que Continuar* ou *Solitude*, e um ator que pode ou não já possuir o item normal (`Dado de Inspiração do Descanso`) ou abençoado (`Dado de Inspiração do Descanso Abençoado`) na ficha,
- **Quando** uma atividade bem-sucedida gera inspiração (incluindo *Play Music* com *O Show Tem Que Continuar*, *Play a Game* com *O Show Tem Que Continuar* e *Relax in Solitude* com *Solitude*), ou quando o GM aciona `longRest()` ao encerrar o acampamento,
- **Então** em *Play Music* com *O Show Tem Que Continuar* o aliado escolhido recebe o Dado Normal E o portador recebe o Dado Abençoado, em *Relax in Solitude* com *Solitude* o portador rola com vantagem e recebe o Dado Abençoado, o item correto é distinguido por nome/compendiumSource (nunca apenas por `identifier`), adicionado ou recarregado para `uses.spent = 0` com `ActiveEffect` ativo, e preservado após `actor.longRest()`.

---

### US-046 — Magias Úteis e Uso Criativo

Como jogador ou Mestre usando magias para ajudar o acampamento,
quero marcar presets clássicos (*Alarm*, *Create Bonfire*, *Leomund's Tiny Hut*, etc.) ou sugerir usos criativos com controle do GM,
para que os efeitos mecânicos e narrativos apareçam contabilizados no momento certo sem automatizar a conjuração.

#### AC-054 — Marcação instantânea de presets e aprovação pelo GM de usos criativos

- **Dado** a gaveta de Magias & Preparativos durante o acampamento,
- **Quando** um jogador ou GM ativa uma magia preset da lista ou adiciona uma magia/uso criativo com efeito mecânico sugerido,
- **Então** os presets entram contabilizados imediatamente (podendo ser desmarcados pelo GM) e detectam se há portador na party, usos puramente narrativos ou adicionados pelo GM já entram aprovados, e usos criativos sugeridos por jogador com efeito mecânico ficam pendentes até aprovação em 1 clique pelo GM.

---

### US-047 — Painel da Noite do GM (Emboscadas, Alarmes Falsos e Encerramento)

Como Mestre após as atividades do grupo,
quero manter um painel exclusivo aberto para disparar quantas Emboscadas e Alarmes Falsos desejar e encerrar o acampamento com resumo e descanso longo opcional,
para que os jogadores não recebam spoilers visuais enquanto conduzo os incidentes da noite.

#### AC-055 — Emboscadas, Alarmes Falsos, cancelamento de vantagem/desvantagem e modo oculto

- **Dado** o Painel da Noite com vigias selecionáveis (todos ou individual para turnos), campo de CD editável (ou captura da Furtividade de token selecionado) e toggle de rolagem Pública/Oculta (`blindroll`),
- **Quando** o GM dispara uma Emboscada ou um Alarme Falso,
- **Então** cada vigia selecionado aplica desvantagem caso tenha falhado na Vigília e vantagem caso haja *Alarm*/*Mordenkainen's Faithful Hound* (cancelando-se pelas regras 5e quando ambos ocorrem), em modo oculto o prompt não revela se o evento é Emboscada ou Alarme Falso, e o card de resultado reflete detecção/surpresa ou alarme falso/sono perturbado.

#### AC-056 — Encerramento do acampamento, resumo no chat e Descanso Longo opcional

- **Dado** um acampamento no Painel da Noite com histórico de eventos, atividades e inspirações concedidas,
- **Quando** o GM aciona "Encerrar Acampamento" (com ou sem a opção de aplicar Descanso Longo nos participantes),
- **Então** um card de Resumo do Acampamento é postado no chat, a sessão da campanha atual é encerrada e limpa sem afetar sessões pausadas de outras campanhas, e se o descanso longo for aplicado os Dados de Inspiração ganhos nesta sessão permanecem ativos após `longRest()`.

---

### US-048 — Desfazer, Overrides do GM e Recuperação de Quedas (`F5`)

Como Mestre ou jogador lidando com cliques errados ou desconexões no meio de uma fase,
quero cancelar meu "Pronto", permitir que o GM reverta fases/resultados/participantes e retomar rolagens parciais após reconexão,
para que nenhum erro humano ou queda de conexão trave a mesa.

#### AC-057 — Cancelar Pronto, voltar fase, editar resultado e gerenciar participantes

- **Dado** uma sessão em qualquer fase interativa com resultados ou escolhas registradas,
- **Quando** um jogador clica em "Editar / Cancelar Pronto" antes do disparo, ou o GM usa "Voltar Fase", "Alternar Sucesso/Falha", "Refazer Rolagem" ou adiciona/remove um participante,
- **Então** as escolhas voltam a ficar editáveis, voltar de `activities` para `lookout` revoga os Dados de Inspiração concedidos naquela etapa, alternar resultado atualiza o CD/concessão ou revogação de item na ficha de forma idempotente, e participantes adicionados/removidos refletem imediatamente no lobby.

#### AC-058 — Reidratação pós-`F5` e continuação de rolagens parciais

- **Dado** uma sessão salva onde parte dos participantes já possui `rollTotal` preenchido antes de uma queda ou recarregamento de página,
- **Quando** o GM retoma a sessão ou os clientes recarregam (`ready`),
- **Então** as janelas dos clientes pertencentes à campanha ativa reabrem na fase correta e o próximo disparo de rolagem solicita o teste apenas para os participantes ainda pendentes (`rollTotal === null`).

---

### US-049 — Conformidade com Design System (`P-011`) e Idioma PT-BR/EN (`P-012`)

Como mantenedor do módulo Endless Tower,
quero garantir que toda a UI e cards de chat respeitem os contratos e tokens do Celestial Chronicle Design System e a política de textos em PT-BR (com magias e testes em Inglês),
para manter consistência visual e legibilidade em toda a aplicação.

#### AC-059 — Contratos de Design System (`.et-camping-chat-card`, `.et-camp-*`) e textos PT-BR/EN

- **Dado** os arquivos `src/features/camping/config.ts`, `src/features/camping/rules.ts`, `styles/design-system/chat.css`, `styles/design-system/camping.css` e `src/features/design-system/agentic-tokens.ts`,
- **Quando** a suíte verifica os contratos visuais e textuais,
- **Então** `.et-camping-chat-card` está registrado no contrato `chat-feature-card` (com `background: transparent; border: none; padding: 0.5rem 0.75rem;`), não há cores hexadecimais hardcoded nem `style=` inline, e os textos voltados ao jogador em `UI_TEXT` estão em PT-BR preservando nomes de magias e perícias/atributos D&D 5e em Inglês.

## Fora de escopo

- Fase de *Getting Some Sleep* (CON Save) e manipulação automática de PV, Dados de Vida ou inventário de rações/água.
- Automação de conjuração de magias.
- Alteração de documentos históricos em `.spec/features/midi-roll-system-unification/`, `.spec/features/endless-tower-design-system/` ou `.spec/features/combat-maneuvers/`.

## Suposições

| ID | Suposição | Status | Resolução |
|---|---|---|---|
| ASM-041 | O GM identifica explicitamente a campanha ao iniciar um acampamento (selectbox + textfield) porque campanhas distintas podem repetir os mesmos jogadores. | confirmada | Confirmada pelo cliente via `ask_question` em `2026-12-03` (adendo sobre jogadores repetidos e guarda contra missclick). |
| ASM-042 | Todas as rolagens d20 do acampamento (exceto utilitárias `1d4 + 1` de cards de cozinha/bebidas) passam exclusivamente por `src/features/roll-dispatcher/`. | confirmada | Alinhada com `P-013` e aprovada pelo cliente via `ask_question` em `2026-12-03`. |
| ASM-043 | Os itens do compêndio `world.endless-tower-items` mantêm seus UUIDs atuais (`9S93XkjlgEB4E8kt`, `OTMFafUt9FENxDDh`, `tNIIffvJDHG1BwhN`, `5YlxvEZJwiwxdjwI`) e seus efeitos DAE (`longRest`), exigindo match por nome/`compendiumSource` e reaplicação pós-`longRest()`. | confirmada | Verificado via Foundry MCP `get-compendium-item` em `2026-12-03` e aprovado em Q7/Q11. |

## Perguntas em aberto

Nenhuma.

## Documentos relacionados

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)
