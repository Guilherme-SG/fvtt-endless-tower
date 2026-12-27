# Roadmap Técnico — Estudo das Sessões (`endless-tower`)

Consolidação priorizada de **todas as evidências coletadas** em **Komaro (Eps 1–42 + S43–S50)** e **Last Hope (S5–S7)**, filtrada pelas calibrações do GM e separando claramente:
- **A.** Correções em código/comportamento existente do `endless-tower`
- **B.** Features novas do módulo (prioridade **P0 → P1 → P2**)
- **C.** Ajustes diretos no Foundry / fichas / módulos de terceiros *(não-módulo)*
- **D.** Itens explicitamente fora de escopo

> **Fluxo de implementação:** trabalhar cada item em **chat/worktree própria**, um por vez, seguindo `.agents/rules/onp-spec-gate.md` (`onp-spec new` → análise de impacto → plano curto → Vertical Slice em `src/features/<feature>/` → `npm test`, `npm run build`, `onp-spec verify`, `onp-spec audit --ci`).

---

## A. Correções em Features / Workflows Existentes (Prioridade Imediata)

| Item | Evidência nos vídeos | Status / Ação sugerida |
| :--- | :--- | :--- |
| **`Abraçado pelo Destino`** | Ep 16, Ep 18, Ep 30, Ep 37. | ✅ **Resolvido** pelo GM em `abracado-pelo-destino.ts` e testado com os jogadores. |
| **Typo `"habildade"`** | S49 (`8:38–9:12`) — **`data/quotes.json:359`**. | ✅ **Corrigido** (`"habildade"` → `"habilidade"`). |
| **Falso `Critical Miss` no Ep 37** | Ep 37 (`2:40:15` popup de *Critical Miss* num `17` vs. CA 14–15). *(Ep 30 descartado: foi o próprio GM que anunciou a falha.)* | 🔍 **Investigar origem:** mensagem sobre a cabeça vem de módulo terceiro (`automated-animations`, `sequencer`, `midi-qol` ou `dice-so-nice`). |
| **Sincronização / Versionamento de Itens Homebrew (`compendium-sync`)** | S49 (`1:32:46`), S47, LH S5 (~8 min perdidos), Eps 3–35. | Expandir o padrão de `syncJumpOnAllActors` / `syncManeuversOnAllActors` para **todos os recursos homebrew**, permitindo **definir qual versão cada ficha mantém** (ex.: atualização seletiva / pinagem de versão). |

---

## B. Features Novas do Módulo (Roadmap Priorizado)

### P0 — Maior Impacto Real (Apareceram em dezenas de sessões)

1. **Diagnóstico de Áudio YouTube (`yt-audio-guard`)**
   - *Evidência:* **17+ sessões** (S50, S46, LH S6, Eps 8, 11, 12, 14, 16, 18, 19, 20, 21, 23, 25, 28, 29, 30, 31, 33, 40, 41, 42). Quedas por *"Vídeo indisponível"*, **YouTube Shorts quebrando o player e forçando F5** (Ep 31), prompt de login (Ep 20), playlist truncando (Ep 25).
   - *Escopo:* (1) **Validador pré-sessão** (testar URLs/playlists contra restrições de embed e bloquear *Shorts*); (2) **Watchdog ao vivo** que detecta falha em qualquer cliente e avisa o GM discretamente.

2. **Envio de Imagens/GIFs no Chat v13-safe + Lightbox (`chat-media`)**
   - *Evidência:* LH S7, LH S5 + print do input v13, Eps 7, 8 (`1:37:22` zoom), 9, 10, 12, 14, 19, 24, 28, 33, 35, 36, 39, 41, **42 (`24:42–29:29` download infinito de ~5 min!)**.
   - *Escopo:* Botão discreto na barra superior do chat v13 + drag'n drop / colar link sem travar o chat + **clique para ampliar (`ImagePopout`)**.

3. **`scene-health-guard` (Guardião de Tokens & Cena)**
   - *Evidência:* S50 (~14m30s perdidos), LH S5, Eps 12, 14, **39 (`1:55:19` Glauber duplicado)**, **41 (`1:14:16` `"Tem dois eu"`, `21:01` `Backspace` deletou Princesa)**, **27 (`21:53` `Delete` apagou token)**.
   - *Escopo:* Detectar tokens de PC duplicados ou fora da área jogável (padding/backrooms) e alertar o GM com atalhos de localizar/remover. *(Sem alertas de combate aberto.)*

4. **Ajuda Visual de Presença por Cena (`scene-presence`)**
   - *Evidência:* **20+ sessões** (S50, S49, S47, S46, LH S5–S7, Eps 2, 3, 6, 7, 9, 10, 13, 15, 16, 19, 20, 22, 24, 27, 28, 32, 36, 40, 42).
   - *Escopo:* Indicador visual limpo de **quem está em qual cena** (sem forçar sincronia automática, respeitando divisão intencional de cenas!).

### P1 — Alto Valor de Mesa

5. **Ready Check *"Partida Encontrada"* + Indicador AFK (`ready-check`)**
   - *Evidência:* **18+ sessões** (praticamente 100% das gravações). Inclui encerramento manual antecipado pelo GM (jogador ausente/espectador) e toggle rápido de **AFK / Voltei**.

6. **Visibilidade de Aliados com `Stealthy` (`stealthy-allies`)**
   - *Evidência:* S50, S43, LH S5, Eps 21, 24, 29 (`49:13`, `54:31`), 30.
   - *Escopo:* Manter aliados cooperativos visíveis entre si sob `Stealthy`, com opção granular para se esconder da party inteira ou de um subconjunto específico.

7. **Auto-marcar `Defeated` ao zerar HP (`auto-defeated`)**
   - *Evidência:* LH S5, Ep 13 (esqueleto vivo deletado por engano), Ep 29, Ep 31 (morto confundido com dormindo), Ep 37.
   - *Escopo:* Primeiro checar se core v13 / *Midi-QoL* resolve por configuração; se não, implementar hook mínimo no módulo.

8. **Distribuidor/Sync de Itens de Compêndio (`compendium-sync`)**
   - *Evidência:* Ver seção A acima (*Rito de Sintonização Divina*, *Dado de Inspiração do Descanso*, etc.).

### P2 — Qualidade de Vida & Ferramentas Sob Demanda

9. **Lembrete Discreto de Reação via Whisper (`reaction-whisper`)** — S50, S43, Ep 21 (`*Shield*`), Ep 37 (`timeout 0`). **Sem popup, sem meta-spoiler** (whisper só para o dono da feature quando aliado de mesma disposição rolar).
10. **Filtro de *Wild Shape* por CR / Nível do Druida (`wildshape-filter`)** — pedido do GM + **Ep 38 (`59:45–1:06:29` ~7 min travado com duplicatas SRD 5.1 vs MM14)** + Ep 39.
11. **Observer Temporário (`temp-observer`)** — LH S5–S6 + **Ep 42 (`2:00:56` usado manualmente para Princesa assistir Aurora)**, com revogação fácil/automática ao reunir o grupo.
12. **Gestão Prática de Tochas + Script de *Dancing Lights* (`light-tools`)** — LH S6, Eps 2, 6, 11, 36.
13. **Terreno Difícil Prático e Contextual (`difficult-terrain`)** — LH S5, Eps 4, 20 (`2:44:49`), 39 (`Fog Cloud` improvisado com paredes).
14. **Swarm / Squad Scaling Token (`squad-scaling`)** — pedido do GM (S49/S50).

### Bônus de Feedback Narrativo → UX Leve (Opcional)
- **Mini-card visual de "Pistas Ativas / Próximo Passo" (3–4 bullets):** resolve diretamente a dificuldade recorrente da mesa em reter nomes/fios entre sessões (Eps 3, 5, 6, 12, 18, 19, 40) sem textão.
- **Proteção contra `Delete`/`Backspace` acidental em tokens de PC:** evita as deleções vistas nos Eps 27 e 41.

---

## C. Ajustes Diretos no Foundry / Fichas / Módulos (Não-Módulo)

- **`Emanation` do Glauber (S43, S49, S50, Ep 38):** revisar workflow do Midi-QoL (dano antes do save, botão travado, acerto em mortos/aliados, dano duplicado).
- **`Esforço Além do Limite` da Aurora (S43, Ep 39):** automatizar autossacrifício de HP, evitar autocura e disparar concentração.
- **`Coração Iluminado` (Eps 27, 38) & `Spell Points` (Eps 37, 38):** revisar item/módulo morto e bug de sumiço ao zerar.
- **`Uncanny Dodge` (LH S5) & `Agonizing Blast` (LH S5):** corrigir divisão de dano e `@mod` no *Eldritch Blast*.
- **Itens não identificados apagando *ranges* de armas (Eps 29 → 31):** auditar flag `identified` nas armas da party.
- **Rotação automática de tokens (`"viradinha"` / `"dando mortal"`, Eps 26, 40):** travar *Lock Artwork Rotation* nos protótipos ou revisar módulo causador.
- **Barras de HP aliadas ocultas (S43, Ep 13) & HP inimigo vazado (Ep 39):** revisar *Display Bars* nos protótipos.
- **Permissão de ficha de inimigos (Ep 38 `2:31:28`) & *Cold Weather Clothing* tipado como *Loot* (Ep 23).**
- **Configuração de módulos terceiros:** *See Invisibility* detection mode (LH S6), *Shillelagh* / *Cloud Rune* / *Enlarge* / *Auto-untarget* / *Times Up* (LH S6).

---

## D. Fora de Escopo (Confirmado pelo GM)
- Lembrete de voo/elevação, automação de dinheiro/loot, cheat sheet de idiomas (`Party Overview` já cobre), daltonismo (`blindsight` P&B é RP), tracker de veículo (ficha nativa existe), proteção automática de AoE em aliados, *Acampamento Ativo* (já criado pós-S50), Legendary Actions, elevação negativa, crash isolado de `Dispel Magic`.
