<!-- onp-spec:documentation-contract=v1 -->

# PRD: Revolta do Conhecimento (`knowledge-revolt`)

> feature: knowledge-revolt
> status: revisado

[ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md) · [Pesquisa](research.md)

## Pedido original do cliente

> Na tabela de criticos de falha magica (Revolta do Conhecimento): construir o constructo escalado (INT ofensivo, SAB defensivo, Miudo com voo pairar 9m, Chicote de Glifos 4.5m dano de Forca, Sussurros Reveladores +1d4 no primeiro ataque da rodada contra o criador, Repreensao do Instrutor reacao sem dano contra qualquer magia a 9m), macro e automacao completa no Foundry.

- **Origem e data**: Entrevista `/grill-me` e aprovação direta do usuário em `2026-12-14` (com esclarecimento explícito sobre o limite global de 1 uso por rodada de **Sussurros Reveladores**).

## Problema, público e contexto

Na tabela de Falha Crítica Mágica (`data/tables/critical/fvtt-RollTable-falha-magica-1F8deqwydI5uOFXI.json`, resultado 15 — **Revolta do Conhecimento**), o texto indica que *"O Mestre possui as estatísticas da criatura"*, mas ainda não existe ficha, fórmula de escalonamento, macro de invocação nem automação de ciclo de vida no Foundry VTT.

**Interpretação técnica (separada do pedido literal)**:
- O constructo precisa escalar dinamicamente com o criador (Inteligência → ofensiva, Sabedoria → defensiva), mantendo-se estritamente mais fraco que ele e ágil de resolver em mesa (dura ~1–2 turnos, incômodo tático sem virar mini-chefe massante).
- Como a tabela prevê desvantagem contínua em testes de Inteligência, Desafio Mental (Ação Bônus · INT CD `13 + PB`) e Estudo Agarrado (Ação Bônus · Investigação CD `13 + PB`), a automação completa reduz o atrito de mesa e reaproveita o despachante central `roll-dispatcher` (`P-013`).

**Público-alvo**:
- **Mestre (GM)**: invoca o constructo em 1 clique via Macro ou botão no card da tabela, sem criar múltiplos atores duplicados no mundo.
- **Jogadores**: interagem de forma tática (agarrar, silenciar sussurros, estudar fragmentos ou resolver o desafio mental pelo chat).

## Resultados desejados e métricas

- **Resultado para o cliente**: Invocação em 1 clique do `Fragmento Revolto de <Criador>` com ficha escalada pronta para Midi-QoL, iniciativa sincronizada no combate da cena, efeito de desvantagem em INT no criador e limpeza automática ao encerrar.
- **Linha de base observada (`2026-12-14`)**: 0 automação e nenhuma ficha pronta para o resultado 15 de Falha Mágica.
- **Meta de curto prazo**: 100% dos critérios `AC-038`..`AC-045` provados em Vitest, 0 violações constitucionais (`P-003`, `P-011`, `P-013`, `P-014`) e `onp-spec audit --ci` com exit code `0`.

## Requisitos e prioridades

| Requisito | Palavras do cliente / origem | Prioridade | Critérios na spec |
|---|---|---|---|
| Ficha escalada (INT ofensivo, SAB defensivo, Perfil A) | "Inteligencia escalasse seus atributos ofensivos e Sabedoria os defensivos... Perfil A" (`ask_question` Q3) | Alta | `AC-038` |
| Tamanho Miúdo + Voo pairar 9m + Nome dinâmico | "Miúdo (Tiny) com voo pairado (Hover, 9m/30ft)... Fragmento Revolto de <Criador>" (`ask_question` Q1, Q2) | Alta | `AC-038` |
| Ataque único Força (4,5m) + 2 Features táticas sem dano | "Chicote de Glifos (4,5m)... Sussurros Reveladores só dá +1d4 pro primeiro ataque feito na rodada... Repreensão do Instrutor (qualquer magia inclui truques, save SAB)" (`ask_question` Q4–Q8 + aprovação) | Alta | `AC-039`, `AC-041` |
| Automação completa + Macro + Ator-Molde reutilizável | "Automação Completa... Usar ícone padrão do Foundry por enquanto + auto-criar o Ator-Molde e a Macro" (`ask_question` Q9, Q11) | Alta | `AC-040`, `AC-041`, `AC-042` |
| Interações de chat via `roll-dispatcher` (`P-013`) + Estudo Agarrado | "Narrativo + Bônus Tático Leve" (`ask_question` Q10) | Alta | `AC-043`, `AC-044` |
| Conformidade Design System (`P-011`) e Cânone (`P-014`) | Regras constitucionais do projeto | Alta | `AC-045` |

## Escopo e exclusões

### No escopo
- Novo Vertical Slice `src/features/knowledge-revolt/` (`config.ts`, `rules.ts`, `adapter.ts`, `index.ts`) e exposição na API pública em `src/main.ts`.
- Extensão aditiva `requestSingleCheck` em `src/features/roll-dispatcher/` para testes individuais d20 (`ability` e `skill`) sob `mtb`, `rer` e `native`.
- Registro do card `.et-knowledge-revolt-card` em `src/features/design-system/agentic-tokens.ts` e `styles/design-system/chat.css`.
- Auto-provisionamento idempotente do Ator-Molde (`Fragmento Revolto (Molde)`) e da Macro (`Invocar Revolta do Conhecimento`).

### Exclusões explícitas
- Edição do JSON da tabela crítica `data/tables/critical/fvtt-RollTable-falha-magica-1F8deqwydI5uOFXI.json`.
- Geração de arte `.webp` customizada nesta entrega.
- Alteração de arquivos em `vendor/canon/` ou documentos históricos de `.spec/features/*`.

## Regras de produto e domínios

- **Domínios afetados (interferência estritamente aditiva)**:
  1. `midi-roll-system-unification` (`src/features/roll-dispatcher/*`, `src/main.ts`, `tests/roll-dispatcher.test.ts`, `tests/principles.test.ts`): adiciona `requestSingleCheck` sem alterar assinatura nem comportamento de `requestContestedSkillRoll`.
  2. `endless-tower-design-system` (`src/features/design-system/agentic-tokens.ts`, `styles/design-system/chat.css`): registra o seletor `.et-knowledge-revolt-card` no contrato `chat-feature-card` seguindo 100% os tokens existentes.
  3. `combat-maneuvers` (`src/main.ts`): compartilha o arquivo de registro de entrada do módulo, sem alterar nenhuma linha ou comportamento de manobras.

## Dependências, riscos e suposições

- **Dependências**: Foundry VTT v13, D&D 5e v5.2.5, `midi-qol` (opcional para hook de ataque e configuração de rolagem), `dfreds-convenient-effects`, `sequencer` (opcional).
- **Suposições**: `ASM-033`, `ASM-034`, `ASM-035` registradas em [Spec](spec.md#suposições).

## Validação com o cliente

- Entrevista `/grill-me` (11 decisões) concluída e aprovada em `2026-12-14`, incluindo refinamento explícito do limite global de 1 uso por rodada em **Sussurros Reveladores** (`+1d4` apenas no primeiro ataque feito na rodada contra o criador).
