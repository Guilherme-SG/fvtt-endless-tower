<!-- onp-spec:documentation-contract=v1 -->

# Pesquisa técnica: Revolta do Conhecimento (`knowledge-revolt`)

> feature: knowledge-revolt
> status: revisado

[PRD](prd.md) · [ADR](adr.md) · [TDD](design.md) · [Spec](spec.md) · [Tarefas](tasks.md)

## Pergunta e hipótese

- **Pergunta**: Qual é a melhor forma de materializar a entrada 15 da tabela **Falha Mágica** (*Revolta do Conhecimento*) no Foundry VTT v13 + D&D 5e v5.2.5 com escalonamento dinâmico por INT/SAB, automação de ciclo de vida e compatibilidade com Midi-QoL, Monk's Token Bar, Epic Rolls 5e e os princípios constitucionais do projeto?
- **Hipótese falsificável**: Utilizando um Ator-Molde único com tokens desvinculados atualizados no spawn, hooks multi-cena com flags em `Combat`/`Token` e estendendo `roll-dispatcher` com `requestSingleCheck` (baseado em `MonksTokenBar.requestRoll` e `EpicRolls5e.requestRoll`), obtemos automação completa sem duplicação de atores e com 100% de aderência a `P-003`, `P-006`, `P-011`, `P-013` e `P-014`.

## Concorrentes e alternativas

| Produto / alternativa | Comportamento observado | Fonte primária | Data da consulta | Limitações |
|---|---|---|---|---|
| Invocação manual via Foundry Summons / sidebar | Exige editar manualmente PV, CA, ataque e CD do ator a cada invocação | `WORLD.md` (Foundry Summons 2.5.2) | `2026-12-14` | Alto atrito em combate; não aplica efeito de desvantagem em INT nem limpa no fim. |
| Macro solta fora do código TypeScript | Script apenas no banco do Foundry | Inspeção do repositório (`src/main.ts`) | `2026-12-14` | Não versionada, não testável em Vitest (`P-001`/`P-003`) e sujeita a regressão. |
| Vertical Slice `knowledge-revolt` + extensão `roll-dispatcher` (Adotada) | Motor puro testável, API pública chamada por Macro fina auto-provisionada e integração nativa de hooks | `src/features/roll-dispatcher/`, `monks-tokenbar-api.js`, `data/tables/critical/` | `2026-12-14` | Requer coordenação de impacto aditivo em `roll-dispatcher` e `design-system`. |

## Evidências e dados

Inspeção direta do repositório e dos módulos instalados em `2026-12-14`:

1. **Tabela Crítica (`data/tables/critical/fvtt-RollTable-falha-magica-1F8deqwydI5uOFXI.json#L378-L396`)**:
   - Nome exato: `"Revolta do Conhecimento"`.
   - Regras canônicas da tabela: aparece no espaço desocupado mais próximo; tipo constructo; hostil ao criador; age imediatamente no fim do turno do criador; desvantagem em testes de habilidade de Inteligência enquanto viva; desaparece a 0 PV dela ou do criador, criador `incapacitated`, ou Ação Bônus com teste de INT (`CD 13 + PB`); se agarrada, quem agarra pode usar Ação Bônus para Investigação (`CD 13 + PB`) para estudar os conhecimentos.
2. **Monk's Token Bar (`D:\FoundryVTT\Data\modules\monks-tokenbar\monks-tokenbar-api.js#L33-L56` e `apps/savingthrow.js#L41-L580`)**:
   - `MonksTokenBar.requestRoll(tokens, options)` aceita `tokens = [{ id: tokenId, advantage, disadvantage }]` e `options = { request: [{ type: "ability" | "skill", key }], dc, showdc, silent: true, fastForward: false, flavor, rollMode, callback }`.
   - Assim como `requestContestedRoll`, verifica `if (!game.user.isGM && !setting("allow-roll")) return;` — justificando o mesmo padrão de relay socket para o GM ativo já validado em `roll-dispatcher`.
3. **Cânone (`vendor/canon/canon/`)**:
   - `DOCUMENTO_DE_ARQUITETURA.md` (Axioma 18 — Cisalhamento Topológico em falha crítica arcana), `TAXONOMIA_ENTIDADES.md` (§4.4 — Constructo de malha fechada sem Alma), `TRATADO_ENGENHARIA_HARMONICA.md` (§4.5 — Dano de Força por cisalhamento de fase), `TRATADO_FILOSOFIA_KAORUN.md` (§2.2 — Mente como subgrafo cognitivo). Todo o vocabulário `gm_truth` permanece restrito à documentação técnica (`P-014`).

## Viabilidade matemática e estatística

Verificação determinística da curva de escalonamento **Perfil A** (comparada ao poder de conjuradores típicos de D&D 5e):
- **Nível 3 (PB +2)** · Mago INT 16 (+3) / SAB 12 (+1): CA 12, 12 PV (~55% dos PV do mago), Chicote `+5` com `2d6+3` Força (média 10), Repreensão CD 13, Desafio CD 15.
- **Nível 5 (PB +3)** · Mago INT 18 (+4) / SAB 12 (+1): CA 12, 18 PV (~50% dos PV do mago), Chicote `+7` com `2d6+4` Força (média 11), Repreensão CD 15, Desafio CD 16.
- **Nível 5 (PB +3)** · Clérigo INT 10 (+0) / SAB 18 (+4): CA 15, 27 PV (~65% dos PV do clérigo), Chicote `+3` com `2d6` Força (média 7), Repreensão CD 11, Desafio CD 16.
- **Nível 10 (PB +4)** · Mago INT 20 (+5) / SAB 14 (+2): CA 13, 36 PV (~55% dos PV do mago), Chicote `+9` com `3d6+5` Força (média 15,5), Repreensão CD 17, Desafio CD 17.
- Em todos os cenários, o constructo cai em 1–3 ataques focados, permanece estritamente mais fraco que seu criador e mantém FOR 4 / DES 12 para ser confiavelmente agarrável.

## Proposta e alternativas ao pedido

Recomendação adotada: implementar `src/features/knowledge-revolt/` com Perfil A, **Chicote de Glifos (4,5m)**, **Sussurros Reveladores (`+1d4` 1x/rodada global)**, **Repreensão do Instrutor (Reação sem dano contra qualquer magia a 9m)**, extensão `requestSingleCheck` no `roll-dispatcher` e auto-provisionamento de Ator-Molde + Macro.

## Decisão e experimento

- Decisão aprovada pelo usuário em `2026-12-14` com ajuste explícito do limite global de 1 uso/rodada em **Sussurros Reveladores**.
- Validação determinística planejada via `tests/knowledge-revolt.test.ts`, `tests/roll-dispatcher.test.ts` e `tests/principles.test.ts`.
