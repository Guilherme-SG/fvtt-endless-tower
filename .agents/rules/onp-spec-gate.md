---
trigger: always_on
---
# Fluxo Obrigatório: Spec-Driven (onp-spec)

1. Em todo chat deste projeto, antes de criar, alterar ou refatorar qualquer feature ou UI, carregue `.agents/skills/onp-spec-driven/SKILL.md`, consulte `.spec/constituicao.md` e verifique `node .agents/skills/onp-spec-driven/scripts/onp-spec.mjs licoes list`.
2. Siga o fluxo completo do `onp-spec-driven`: crie ou atualize a especificação (`onp-spec new <feature> [--grande]`), realize a análise de impacto (`onp-spec impacto <feature>`) e obtenha decisão explícita quando afetar domínios anteriores, preservando documentos históricos intactos (`.agents/skills/onp-spec-driven/references/preservacao.md`).
3. Nunca escreva código de implementação sem antes apresentar um plano curto listando arquivos afetados, contratos de componente envolvidos e testes a rodar (`@spec:AC-xxx` e `@principle:P-xxx`).
4. Toda alteração de código só é considerada concluída após executar no terminal com exit code 0: `npm test`, `npm run build`, `node .agents/skills/onp-spec-driven/scripts/onp-spec.mjs verify <feature>` e `node .agents/skills/onp-spec-driven/scripts/onp-spec.mjs audit --ci`.
