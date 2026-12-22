export const KNOWLEDGE_REVOLT_TEMPLATE_FLAG = "knowledgeRevoltTemplate";
export const KNOWLEDGE_REVOLT_MACRO_FLAG = "knowledgeRevoltMacro";
export const KNOWLEDGE_REVOLT_INSTANCE_FLAG = "knowledgeRevolt";
export const KNOWLEDGE_REVOLT_INT_DISADV_FLAG = "knowledgeRevoltIntDisadvantage";
export const KNOWLEDGE_REVOLT_STUDY_ADV_FLAG = "knowledgeRevoltStudyAdvantage";
export const KNOWLEDGE_REVOLT_WHISPERS_ROUND_FLAG = "knowledgeRevoltWhispersRound";
export const KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG = "knowledgeRevoltControlAction";

export const SETTING_TOKEN_IMG = "knowledgeRevoltTokenImg";
export const SETTING_SUMMON_SOUND = "knowledgeRevoltSummonSound";
export const SETTING_ENABLE_VFX = "knowledgeRevoltEnableVfx";

export const DEFAULT_TEMPLATE_ACTOR_IMG = "icons/sundries/books/book-embossed-bound-brown.webp";
export const DEFAULT_MACRO_IMG = "icons/sundries/books/book-open-purple.webp";
export const DEFAULT_ATTACK_ICON = "icons/magic/symbols/runes-carved-stone-purple.webp";
export const DEFAULT_WHISPERS_ICON = "icons/magic/perception/eye-ringed-glow-angry-teal.webp";
export const DEFAULT_REBUKE_ICON = "icons/magic/control/debuff-energy-snare-purple-pink.webp";
export const DEFAULT_INT_DISADV_ICON = "icons/magic/control/fear-fright-mask-orange.webp";
export const DEFAULT_STUDY_ADV_ICON = "icons/magic/perception/orb-crystal-ball-scrying-blue.webp";
export const DEFAULT_CHALLENGE_CONTROL_ICON = "icons/magic/control/hypnosis-mesmerism-eye.webp";
export const DEFAULT_STUDY_CONTROL_ICON = "icons/sundries/books/book-open-purple.webp";
export const DEFAULT_DISMISS_CONTROL_ICON = "icons/magic/unholy/orb-beam-pink.webp";
export const DEFAULT_SUMMON_SOUND = "sounds/doors/magic/wall-open.ogg";

export const ROLL_TABLE_ENTRY_TITLE = "Revolta do Conhecimento";

export const DEFAULT_GRID_SIZE = 100;
export const DEFAULT_FEET_PER_GRID = 5;

export const CONSTRUCT_BASE_ABILITIES = {
  str: 4,
  dex: 12,
  con: 10,
  cha: 6,
  minMentalScore: 8,
} as const;

export const CONSTRUCT_SCALING = {
  baseAc: 11,
  minHp: 8,
  hpPerLevel: 3,
  hpPerWisMod: 3,
  minAttackBonus: 2,
  damageDieFaces: 6,
  baseReactionDc: 8,
  baseChallengeDc: 13,
  reachFt: 15,
  flySpeedFt: 30,
  auraRangeFt: 30,
  tokenScale: 0.5,
  initiativeOffset: 0.01,
  whispersBonusFormula: "1d4",
} as const;

export const CONSTRUCT_DAMAGE_IMMUNITIES = ["poison"] as const;
export const CONSTRUCT_CONDITION_IMMUNITIES = [
  "poisoned",
  "exhaustion",
  "petrified",
  "paralyzed",
  "charmed",
  "frightened",
] as const;

export const KNOWLEDGE_REVOLT_MACRO_COMMAND = [
  "// Endless Tower — Invocar Revolta do Conhecimento",
  "const api = game.modules.get('endless-tower')?.api;",
  "if (!api?.summonKnowledgeRevolt) {",
  "  ui.notifications.error('Módulo Endless Tower não está ativo.');",
  "} else {",
  "  await api.summonKnowledgeRevolt();",
  "}",
].join("\n");

export const UI_TEXT = {
  templateActorName: "Fragmento Revolto (Molde)",
  macroName: "Invocar Revolta do Conhecimento",
  speakerAlias: "Revolta do Conhecimento",
  constructName: (creatorName: string) => `Fragmento Revolto de ${creatorName}`,
  cardBadge: "✧ REVOLTA DO CONHECIMENTO",
  cardSubtitle: (creatorName: string) => `Constructo Miúdo · Fragmentos da mente de ${creatorName}`,
  cardLore:
    "Páginas rasgadas e runas luminosas orbitam um núcleo de tinta arcana, recitando em voz áspera os fragmentos escapados da mente do conjurador.",
  statAcLabel: "CA",
  statHpLabel: "PV",
  statSpeedLabel: "Voo 9m (pairar)",
  statAttackLabel: (bonus: number, formula: string) => `Chicote +${bonus} (${formula} Força)`,
  statRebukeLabel: (dc: number) => `Repreensão CD ${dc}`,
  statChallengeLabel: (dc: number) => `Desafio / Estudo CD ${dc}`,
  cardReminderDisadv:
    "Enquanto este constructo existir, o criador sofre desvantagem em testes de habilidade de Inteligência.",
  cardReminderWhispers:
    "Sussurros Reveladores: uma única vez por rodada no total, o primeiro ataque de um inimigo a até 9m contra o criador soma +1d4 (desativado se o constructo estiver agarrado ou incapacitado).",
  btnSummonFromTable: "Invocar Fragmento Revolto",
  btnMentalChallenge: (dc: number) => `Desafio Mental (INT CD ${dc})`,
  btnStudyGrappled: (dc: number) => `Estudar Agarrado (INV CD ${dc})`,
  btnDismiss: "Dissipar",
  attackItemName: "Chicote de Glifos",
  attackItemDescription: (reachFt: number, bonus: number, formula: string) =>
    `<p><em>Ataque Mágico Corpo a Corpo:</em> +${bonus} para atingir, alcance ${reachFt} pés (4,5m), um alvo. <em>Acerto:</em> ${formula} de dano de força.</p><p>O fragmento projeta laços de tinta luminosa e runas afiadas sem sofrer penalidade quando está agarrado em corpo a corpo.</p>`,
  whispersItemName: "Sussurros Reveladores",
  whispersItemDescription:
    "<p>Enquanto o fragmento <strong>não estiver agarrado nem incapacitado</strong>, ele balbucia em voz alta táticas, hesitações e fraquezas retiradas da mente do criador.</p><p><strong>Uma única vez por rodada no total</strong>, o primeiro ataque realizado contra o criador por um inimigo a até 9 metros (30 pés) que possa ouvir o fragmento recebe <strong>+1d4</strong> na jogada de ataque. Ataques extras e ataques de outros inimigos na mesma rodada não recebem este bônus.</p>",
  rebukeItemName: "Repreensão do Instrutor",
  rebukeItemCondition: "Quando uma criatura hostil a até 9m conjura uma magia (incluindo truques)",
  rebukeItemDescription: (dc: number) =>
    `<p><em>Reação:</em> Quando uma criatura hostil ao constructo a até 9 metros (30 pés) conjura qualquer magia (incluindo truques), o fragmento aponta o menor vacilo de forma opressiva como um instrutor severo.</p><p>O alvo deve realizar uma <strong>salvaguarda de Sabedoria CD ${dc}</strong>. Em caso de falha, o alvo não sofre dano, mas <strong>não pode realizar Reações até o início do próximo turno dele</strong>.</p>`,
  controlChallengeItemName: (dc: number) => `Desafio Mental (INT CD ${dc})`,
  controlChallengeItemDescription: (dc: number) =>
    `<p><em>Ação Bônus do criador:</em> Solicita o teste de Inteligência (CD ${dc}, com desvantagem salvo se compensada por estudo aliado) para reordenar a própria mente e dissipar este constructo.</p>`,
  controlStudyItemName: (dc: number) => `Estudar Agarrado (INV CD ${dc})`,
  controlStudyItemDescription: (dc: number) =>
    `<p><em>Ação Bônus de quem está agarrando:</em> Quando este constructo estiver sob a condição <strong>Agarrado</strong>, solicita um teste de Inteligência (Investigação) CD ${dc} para estudar os fragmentos de conhecimento da mente do criador.</p>`,
  controlDismissItemName: "Dissipar Fragmento",
  controlDismissItemDescription:
    "<p>Encerra manualmente a manifestação deste Fragmento Revolto, removendo o token, o combatente e a penalidade de Inteligência do criador.</p>",
  dialogSelectStudierTitle: "Estudar Fragmento Revolto",
  dialogSelectStudierLabel: "Selecione a criatura que está agarrando e estudando o constructo:",
  dialogStudyConfirmBtn: "Rolar Investigação",
  intDisadvEffectName: (constructName: string) => `Mente Fragmentada (${constructName})`,
  intDisadvEffectDescription:
    "Ecos do seu próprio saber escaparam da sua mente. Você tem desvantagem em testes de habilidade de Inteligência enquanto o Fragmento Revolto existir.",
  studyAdvEffectName: "Clareza Recuperada (Desafio Mental)",
  studyAdvEffectDescription:
    "Um aliado estudou o Fragmento Revolto e ajudou você a reorganizar suas ideias: você tem vantagem no próximo Desafio Mental para dissipar o constructo (cancelando a desvantagem em Inteligência).",
  dialogSelectCreatorTitle: "Invocar Revolta do Conhecimento",
  dialogSelectCreatorLabel: "Selecione o conjurador (criador do fragmento):",
  dialogConfirmBtn: "Invocar Constructo",
  dialogCancelBtn: "Cancelar",
  gmOnlyWarn: "Apenas o Mestre pode invocar ou dissipar o Fragmento Revolto.",
  noSceneWarn: "Nenhuma cena ativa encontrada para invocar o constructo.",
  noCreatorWarn: "Selecione o token do conjurador ou escolha um personagem válido na cena.",
  alreadyDismissedInfo: "Este Fragmento Revolto já foi dissipado.",
  permissionChallengeWarn:
    "Apenas o Mestre ou o dono do conjurador pode realizar o Desafio Mental.",
  permissionStudyWarn:
    "Selecione o token que está agarrando o constructo (ou peça ao Mestre) para estudá-lo.",
  notGrappledWarn:
    "O constructo precisa estar com a condição Agarrado para que seus fragmentos sejam estudados.",
  summonedNotify: (constructName: string, ac: number, hp: number) =>
    `${constructName} manifestou-se em campo (CA ${ac}, ${hp} PV).`,
  whispersConsumedChat: (attackerName: string, creatorName: string, bonusTotal: number) =>
    `<strong>Sussurros Reveladores:</strong> O fragmento entrega uma brecha de ${creatorName}! O primeiro ataque da rodada (${attackerName}) recebe <strong>+${bonusTotal} (1d4)</strong> na jogada de ataque.`,
  mentalChallengeFlavor: (creatorName: string, dc: number) =>
    `Desafio Mental — ${creatorName} tenta reordenar a própria mente (INT CD ${dc})`,
  mentalChallengeSuccessChat: (creatorName: string, total: number, dc: number) =>
    `<strong>Desafio Mental bem-sucedido (${total} vs CD ${dc}):</strong> ${creatorName} reconquista o domínio dos próprios pensamentos. O Fragmento Revolto se desfaz em tinta silenciosa.`,
  mentalChallengeFailureChat: (creatorName: string, total: number, dc: number) =>
    `<strong>Desafio Mental falhou (${total} vs CD ${dc}):</strong> Os ecos ainda escapam do controle de ${creatorName} e o Fragmento Revolto permanece ativo.`,
  studyFlavor: (studierName: string, constructName: string, dc: number) =>
    `Estudar Fragmentos — ${studierName} analisa ${constructName} (Investigação CD ${dc})`,
  studySuccessAllyChat: (studierName: string, creatorName: string, total: number, dc: number) =>
    `<strong>Estudo bem-sucedido (${total} vs CD ${dc}):</strong> ${studierName} lê um fragmento de memória de ${creatorName} (o Mestre narra o segredo revelado) e ajuda a recompor o foco: <strong>${creatorName} ganha Vantagem no próximo Desafio Mental</strong> (anulando a desvantagem em INT).`,
  studySuccessEnemyChat: (studierName: string, creatorName: string, total: number, dc: number) =>
    `<strong>Estudo bem-sucedido (${total} vs CD ${dc}):</strong> ${studierName} extrai um fragmento de memória e uma brecha tática real da mente de ${creatorName}! (Resumo enviado em sigilo ao Mestre.)`,
  studyEnemyIntelWhisperHeader: (studierName: string, creatorName: string) =>
    `<strong>Conhecimento Extraído por ${studierName} sobre ${creatorName}:</strong>`,
  studyFailureChat: (studierName: string, total: number, dc: number) =>
    `<strong>Estudo falhou (${total} vs CD ${dc}):</strong> As páginas se agitam em desordem e ${studierName} não consegue decifrar o conteúdo nesta tentativa.`,
  dismissReasonConstructZeroHp: "os pontos de vida do constructo chegaram a 0",
  dismissReasonCreatorZeroHp: "os pontos de vida do criador chegaram a 0",
  dismissReasonCreatorIncapacitated: "o criador ficou Incapacitado",
  dismissReasonMentalChallenge: "o criador venceu o Desafio Mental",
  dismissReasonCombatEnded: "o combate foi encerrado",
  dismissReasonManual: "dissipado manualmente",
  dismissedChat: (constructName: string, reason: string) =>
    `<strong>${constructName}</strong> desaparece em páginas silenciosas (${reason}). A penalidade de Inteligência do criador foi removida.`,
  settingTokenImgName: "Revolta do Conhecimento: Ícone Padrão",
  settingTokenImgHint:
    "Imagem usada ao criar o Ator-Molde do Fragmento Revolto (pode ser alterada também diretamente na ficha do molde).",
  settingSummonSoundName: "Revolta do Conhecimento: Áudio de Invocação",
  settingSummonSoundHint: "Efeito sonoro reproduzido ao manifestar o Fragmento Revolto.",
  settingEnableVfxName: "Revolta do Conhecimento: Efeitos Visuais/Sonoros",
  settingEnableVfxHint:
    "Ativa efeitos visuais e sonoros via Sequencer ao invocar ou dissipar o Fragmento Revolto.",
  intelNoSlots: "Nenhum espaço de magia restante",
  intelNoResistances: "Nenhuma registrada",
  intelSlotsLabel: "Espaços de Magia",
  intelResistancesLabel: "Resistências / Imunidades",
  intelSavesLabel: "Salvaguardas (Maior / Menor)",
} as const;
