---
trigger: always_on
---
# Alinhamento Canônico e Barreira Anti-Spoiler (`vendor/canon` vs. Frontend Foundry)

Este módulo (`endless-tower`) é o **frontend no Foundry VTT** do cenário Endless Tower; o submódulo `vendor/canon/` é o **backend canônico (somente leitura)**. Toda mecânica, texto, bênção, efeito, tabela e interação diegética deve refletir com fidelidade a ontologia, a cosmologia e a camada narrativa definidas no cânone.

1. **Fronteira de Escrita (Somente Leitura em `vendor/canon/`)**:
   - Nunca edite, crie ou commite arquivos diretamente dentro de `vendor/canon/` a partir deste repositório. Toda evolução de lore acontece no repositório `endless-tower-canon` e chega aqui via `npm run canon:sync`.

2. **Quando Sincronizar e Consultar (`npm run canon:sync`)**:
   - **Obrigatório em toda tarefa diegética**: antes de especificar, projetar ou alterar qualquer feature de jogo, bênção, efeito, tabela rolável, citação (`data/quotes.json`), texto narrativo em `UI_TEXT`, áudio/VFX temático ou mecânica homebrew, rode `npm run canon:sync` e leia os documentos relevantes em `vendor/canon/`.
   - **Dispensado em tarefas puramente técnicas**: ajustes de CSS/tokens, scripts de build, testes ou refatorações de infraestrutura que não alterem mecânica nem textos diegéticos.

3. **Escopo de Consulta (`canon/` vs. `campanhas/`)**:
   - **Base universal padrão**: consulte `vendor/canon/canon/` (arquitetura, tratados, taxonomia e `LOREBOOK_KAORUN.md`) e `vendor/canon/ferramentas/` (`GUIA_DO_MESTRE_KAORUN.md`, `GUIA_CRONOLOGIA_ANDARES.md`).
   - **Camada de campanha**: consulte `vendor/canon/campanhas/` apenas quando a feature for direcionada a uma campanha, personagem ou arco específico, ou quando o usuário indicar explicitamente qual campanha está em foco.

4. **Barreira Anti-Spoiler (`gm_truth` vs. Camada Mortal — `@principle:P-014`)**:
   - Respeite o campo `visibility` do YAML Frontmatter dos arquivos do cânone (`gm_truth`, `hybrid`, `mortal_lore`).
   - **Bastidores técnicos (`gm_truth` permitido)**: você DEVE usar a física causal e os tratados `gm_truth` (ex.: *Kuramoto-Rips, Ictus, Vietoris-Rips, Antífase, Hodge, Kryptólise, Grau Zero, Tenacidade λ₂*) para projetar mecânicas coerentes, comentar código e fundamentar ADRs/TDDs em `.spec/`.
   - **Superfícies do Foundry (`gm_truth` PROIBIDO)**: toda string visível no Foundry — `UI_TEXT`, mensagens de chat, banners, tooltips, `data/quotes.json`, `data/tables/`, inclusive hints de *Module Settings* e sussurros ao GM, salvo pedido explícito do usuário — DEVE usar exclusivamente a **camada mortal/diegética** (`LOREBOOK_KAORUN.md` / `mortal_lore`) ou terminologia neutra de regras D&D 5e.
   - **Zero Jargão de TI em Textos Diegéticos**: textos narrativos e descritivos do mundo nunca devem usar termos de computação (*glitch, algoritmo, servidor, backend, código, renderização, overflow*), exceto em mensagens puramente técnicas de fallback/erro de UI ou dicas fora de personagem.

5. **Feedback Loop Bloqueante (`Lore Gap Brief`)**:
   - **Nunca invente** cosmologia, entidades, andares, fenômenos ou regras diegéticas não ancorados em `vendor/canon/`.
   - Ao identificar uma lacuna no cânone necessária para uma feature diegética, **pause a implementação da parte diegética** e entregue ao usuário um **`Lore Gap Brief`** contendo:
     1. **O que falta:** a mecânica, conceito ou texto que não possui cobertura no cânone.
     2. **Onde toca em `vendor/canon/`:** arquivos e seções impactados (separando `canon/` vs. `campanhas/`).
     3. **Sugestões coerentes:** 2–3 propostas alinhadas aos axiomas, diferenciando a causa (`gm_truth`) da percepção mortal (`mortal_lore` / `hybrid`).
   - Aguarde o usuário atualizar `endless-tower-canon` e sincronize com `npm run canon:sync` antes de retomar a implementação.

6. **Validação Obrigatória**:
   - Ao criar ou alterar `UI_TEXT`, citações ou tabelas, rode `npm test` para validar o `@principle:P-014`.
