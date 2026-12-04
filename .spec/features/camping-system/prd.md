<!-- onp-spec:documentation-contract=v1 -->

# PRD: camping system

> feature: camping-system
> status: revisado

[ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)

## Pedido original do cliente

> Feature de acampamento baseada em GiffyGlyph Darker Dungeons com multi-campanha persistente, escolha de dificuldade ou pular montagem, vigilia em lobby, atividades de acampamento e improvisada, atributos alternativos com baixa friccao, magias uteis e uso criativo, Dado de Inspiracao do Descanso e versao Abencoada (O Show Tem Que Continuar e Solitude), emboscadas e alarmes falsos no painel do GM, desfazer/reconexao e integracao com roll-dispatcher e Design System.

### Complementos literais do cliente durante o alinhamento (`2026-12-03`)

- **Idioma híbrido**: *"quero que todos os textos dessa mecanica sejam em PT-BR para facilitar a leitura (nomes de spells e testes pode manter em ingles, pois os jogadores vão identificar mais fácil assim)."*
- **Multi-campanha e quedas**: *"Considerando que eu mestro multiplas campanhas no mesmo World e que, por qualquer motivo que seja, uma sessão pode acabar durante o acampamento, precisamos de uma estrategia para retomar o estado do acampamento se algo acontecer. Por exemplo, a minha internet/luz ou de outro jogador pode cair e não voltar até o dia seguinte, a sessão terá encerrado sem concluir o acampamento, e pode chegar a vez da outra campanha, não posso perder o acampamento antigo."*
- **Identificação explícita de campanha**: *"não será possível confirmar qual é a campanha pelos jogadores presentes, pois eu tenho campanhas com jogadores repetidos. Considerando que só haverá 1 único acampamento ativo por campanha, ao iniciar um acampamento o sistema pode pedir ao GM qual é a campanha (selectbox + textfield para campanha não registrada; o GM é tolerante com esta pequena burocracia), se o GM está tentando iniciar um acampamento para uma campanha que já tem, informe ele, e peça confirmação (pode ser missclick)"*
- **Bênção *O Show Tem Que Continuar* em *Tocar Música***: *"O aliado escolhido recebe o Dado Normal e o próprio portador TAMBÉM recebe o Dado Abençoado"*

## Problema, público e contexto

- **Público**: Mestre (GM) e jogadores de múltiplas campanhas de D&D 5e executadas no mesmo World do Foundry VTT v13 (*Endless Tower*).
- **Problema**: Descansos longos em campo carecem de estrutura interativa para montagem de acampamento, escolha coordenada de vigias, atividades criativas/sociais recompensadas com o *Dado de Inspiração do Descanso* (e versão Abençoada pelas bênçãos do mundo), registro flexível de magias úteis e resolução de emboscadas/alarmes falsos pelo GM — tudo respeitando o motor de rolagem ativo no Midi-QoL (`mtb` / `rer` / `native`), o Celestial Chronicle Design System e a sobrevivência entre quedas e alternância de campanhas.

## Resultados desejados e métricas

- **Loop jogável fluido**: Reduzir fricção em escolhas de habilidade/atributo alternativo (1 clique no lobby) e evitar colisões de tela de rolagem (*Epic Rolls 5e*) por meio de lobbies visíveis com disparo coordenado pelo GM.
- **Zero perda de estado multi-campanha**: 100% dos estados de acampamento (incluindo resultados parciais de rolagens em andamento) persistidos em World Settings por `campaignId`, permitindo pausar automaticamente uma campanha interrompida ao iniciar/retomar outra mesmo com jogadores repetidos.
- **Conformidade técnica**: 100% dos critérios `AC-038`..`AC-050` aprovados no Vitest e `onp-spec audit --ci` com exit code `0`.
- **Lacuna de telemetria**: Não há telemetria prévia de tempo de mesa antes da entrega; métricas de duração em sessão real devem ser observadas após implantação.

## Requisitos e prioridades

| Requisito | Palavras do cliente / origem | Prioridade | Critérios na spec |
|---|---|---|---|
| Multi-campanha persistente e guarda contra missclick | Pedido explícito (`2026-12-03`) sobre quedas de luz/internet e jogadores repetidos | P0 | `AC-038`, `AC-039`, `AC-049` |
| Setup do GM + botão no `#players` | Print da UI do GM + decisão Q2 (abaixo de *Request Trade*) | P0 | `AC-038`, `AC-050` |
| Montagem do acampamento (CD 10/15/20 ou Pular -> CD 5) | Regras GiffyGlyph p. 78 + Q1 + Q3 | P0 | `AC-040` |
| Vigília em lobby (`INT Survival`, desvantagem em falha) | Regras GiffyGlyph p. 78 + Q1 | P0 | `AC-041` |
| Atividades + Improvisada + atributos alternativos 1 clique | Regras GiffyGlyph p. 79 + Q5, Q8, Q9 | P0 | `AC-042`, `AC-043` |
| Dado de Inspiração do Descanso, Abençoado e Bênçãos | Compêndio `world.endless-tower-items` + Q6, Q7 | P0 | `AC-044` |
| Magias úteis e Uso Criativo | Regras GiffyGlyph p. 82 + Q10 | P1 | `AC-045` |
| Painel da Noite (Emboscadas & Alarmes Falsos) e Encerramento | Regras GiffyGlyph p. 81 + Q4, Q11 | P0 | `AC-046`, `AC-047` |
| Desfazer, overrides do GM, reconexão F5 e retomada parcial | Pedido original + Q10 | P0 | `AC-048`, `AC-049` |
| Despacho unificado (`roll-dispatcher`), Design System e PT-BR/EN | Constituição `P-003`, `P-011`, `P-012`, `P-013` + Q12 | P0 | `AC-043`, `AC-050` |

## Escopo e exclusões

### No escopo
- Fluxo em 4 estágios operacionais: **Montagem** (opcional/pulável) -> **Vigília** -> **Atividades** -> **Painel da Noite (GM)** -> **Encerramento**.
- Integração completa via `src/features/roll-dispatcher/` (`mtb`, `rer`, `native`) com suporte a testes de grupo e sobrescrita transparente de atributo alternativo.
- Entrega/recarga automática e segura do *Dado de Inspiração do Descanso* e *Abençoado* (preservando o `ActiveEffect` mesmo quando o GM acionar o Descanso Longo do D&D 5e ao encerrar).

### Fora de escopo (Exclusões explícitas)
- Fase de *Getting Some Sleep* (salvaguarda de CON) e recuperação automática de PV, Dados de Vida ou consumo automático de rações nas fichas (Q1 e Q5).
- Automação de conjuração ou gasto automático de espaços de magia nas fichas (Q10).
- Travamento rígido da variante de perícias alternativas na Montagem (Q3).

## Regras de produto e domínios

- **Constituição (`P-001`..`P-013`)**: Vertical Slice obrigatória (`P-003`), contrato `.et-camping-chat-card` e zero hex hardcoded (`P-011`), código em Inglês / jogador em PT-BR mantendo nomes de magias e testes em Inglês (`P-012`), zero chamadas diretas a `EpicRolls5e`/`MonksTokenBar` fora de `roll-dispatcher` (`P-013`).
- **Domínios anteriores impactados** (documentos históricos preservados intactos conforme `preservacao.md`):
  - `midi-roll-system-unification` (`src/features/roll-dispatcher/`): estendido com `requestGroupCheckRoll` e interceptação de atributo alternativo.
  - `endless-tower-design-system` (`src/features/design-system/agentic-tokens.ts`, `styles/design-system/chat.css`): registro do seletor `.et-camping-chat-card`.

## Dependências, riscos e suposições

- Dependência de runtime opcional de `midi-qol`, `monks-tokenbar` e `epic-rolls-5e`, com fallback garantido para rolagem nativa D&D 5e (`actor.rollSkill` / `rollAbilityCheck` / `rollToolCheck`).
- Dependência do compêndio `world.endless-tower-items` para os UUIDs dos dados de inspiração (`9S93XkjlgEB4E8kt`, `OTMFafUt9FENxDDh`), com fallback de busca por nome no mundo caso o compêndio não esteja acessível em testes.

## Validação com o cliente

Todas as 12 decisões do `/grill-me`, o adendo PT-BR/EN, o fluxo multi-campanha explícito com proteção contra missclick e a extensão dos domínios `roll-dispatcher` e `design-system` foram confirmados pelo cliente via `ask_question` em `2026-12-03` (`"Sim — criar a especificação completa (onp-spec --grande: PRD, ADR, TDD, Research, Spec, Tasks, Impacto) e já implementar, testar e validar tudo até passar no audit --ci"`).

## Documentos relacionados

[ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)
