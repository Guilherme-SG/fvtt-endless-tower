<!-- onp-spec:documentation-contract=v1 -->

# ADR: Arquitetura do Constructo e Automação da Revolta do Conhecimento

> feature: knowledge-revolt
> status: revisado

[PRD](prd.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)

## Identificação e contexto

- **Decisão**: ADR-003 — Implementar a feature `knowledge-revolt` como Vertical Slice em `src/features/knowledge-revolt/` com Ator-Molde único reutilizável, tokens desvinculados escalados dinamicamente, injeção não-destrutiva de botão no card da tabela crítica e extensão aditiva `requestSingleCheck` no `roll-dispatcher`.
- **Responsáveis**: Guilherme-SG & Antigravity Agent.
- **Data**: `2026-12-14`.
- **Domínio**: Falhas críticas mágicas (`critical-encounter`), despacho de rolagens (`roll-dispatcher`), Design System (`endless-tower-design-system`) e automação de encontros no Foundry VTT v13.
- **Requisitos atendidos**: `US-036`..`US-040`, `AC-038`..`AC-045`.

## Restrições e regras anteriores

- **Restrições preservadas**:
  - `P-001` (provas executáveis), `P-003` (Vertical Slices + `rules.ts` puro), `P-006` (integridade das tabelas críticas JSON), `P-011` (governança W3C DTCG / anti-box-in-box / zero hex hardcoded), `P-012` (código em inglês, `UI_TEXT` em PT-BR), `P-013` (despacho d20 exclusivo via `roll-dispatcher`), `P-014` (barreira anti-spoiler canônica).
  - Contratos existentes de `combat-maneuvers`, `endless-tower-design-system` e `midi-roll-system-unification` preservados integralmente (nenhuma decisão anterior é substituída ou quebrada).

## Alternativas consideradas

| Alternativa | Benefício | Custo / Risco | Reversibilidade | Decisão |
|---|---|---|---|---|
| Criar um novo World Actor a cada invocação | Ficha separada na sidebar | Polui a lista de Atores e dificulta trocar a arte padrão | Média | Rejeitada |
| Editar o JSON da tabela crítica para embutir botão HTML | Dispensa listener de `renderChatMessageHTML` | Altera dado histórico da tabela (`P-006`) e não atualiza mundos já importados | Média | Rejeitada |
| Chamar `actor.rollAbilityTest` direto em `knowledge-revolt` | Menos código inicial | Viola `@principle:P-013` e ignora alternância `mtb`/`rer` do Midi-QoL | Alta | Rejeitada |
| **Ator-Molde único + Token desvinculado + `requestSingleCheck` no `roll-dispatcher` (Adotada)** | Sidebar limpa, arte editável em 1 lugar, aderência integral a `P-003`/`P-006`/`P-011`/`P-013`/`P-014` | Exige extensão aditiva de `roll-dispatcher` | Alta | **Aceita** |

## Decisão e justificativa

1. Criar `src/features/knowledge-revolt/{config.ts,rules.ts,adapter.ts,index.ts}` encapsulando cálculo puro (Perfil A: INT ofensivo, SAB defensivo), posicionamento adjacente livre, controle global de 1 uso/rodada de **Sussurros Reveladores** e monitoramento de desaparecimento.
2. Auto-provisionar no cliente GM um único Ator-Molde (`Fragmento Revolto (Molde)`) identificado por flag do módulo e uma única Macro (`Invocar Revolta do Conhecimento`) que delega à API pública `summonKnowledgeRevolt()`.
3. Injetar dinamicamente o botão de invocação no card da tabela **Revolta do Conhecimento** via hook de renderização de chat, preservando o JSON original da tabela.
4. Estender `src/features/roll-dispatcher/` de forma aditiva com `requestSingleCheck` (`ability` e `skill` em `mtb`, `rer` e `native`) para executar **Desafio Mental** e **Estudar Agarrado** conforme `P-013`.
5. Registrar `.et-knowledge-revolt-card` no contrato `chat-feature-card` (`agentic-tokens.ts` + `styles/design-system/chat.css`) respeitando `P-011`.

## Consequências e riscos

- **Ganhos**: Experiência de 1 clique na mesa, zero poluição de Atores, controle fiel da regra de `+1d4` (1x/rodada global), compatibilidade multi-cena e alinhamento automático com o motor de rolagem ativo no Midi-QoL.
- **Riscos**: Diferenças entre `actor.rollAbilityCheck` (dnd5e v5) e `actor.rollAbilityTest` (v3/v4) no fallback nativo — mitigado com detecção defensiva no adaptador do `roll-dispatcher`.

## Validade, revisão e substituição

Válida enquanto o módulo operar em Foundry VTT v13 + D&D 5e v5.x. Não substitui nenhuma ADR anterior; apenas estende aditivamente `ADR-002` (`roll-dispatcher`) para suportar testes individuais d20 além de disputas contestadas.

## Respostas e aprovação

- Design completo da criatura, regras táticas e escopo de automação aprovados pelo usuário em `2026-12-14` após entrevista `/grill-me` (11 decisões + refinamento do limite global de **Sussurros Reveladores**).
- Aprovação explícita dos impactos aditivos em domínios anteriores registrada via `ask_question` antes da execução das tarefas.
