import type { CheckRollType, Dnd5eAbilityKey } from "../roll-dispatcher";

export const SETTING_CAMPAIGNS = "campCampaigns";
export const SETTING_SESSIONS = "campSessions";

export const SOCKET_CAMP_SYNC = "CAMP_SYNC";
export const SOCKET_CAMP_PLAYER_ACTION = "CAMP_PLAYER_ACTION";
export const SOCKET_CAMP_OPEN = "CAMP_OPEN";
export const SOCKET_CAMP_CLOSE = "CAMP_CLOSE";

export const INSPIRATION_DIE_UUID = "Compendium.world.endless-tower-items.Item.9S93XkjlgEB4E8kt";
export const INSPIRATION_DIE_NAME = "Dado de Inspiração do Descanso";

export const BLESSED_INSPIRATION_DIE_UUID = "Compendium.world.endless-tower-items.Item.OTMFafUt9FENxDDh";
export const BLESSED_INSPIRATION_DIE_NAME = "Dado de Inspiração do Descanso Abençoado";

export const BLESSING_SHOW_UUID = "Compendium.world.endless-tower-items.Item.tNIIffvJDHG1BwhN";
export const BLESSING_SHOW_NAME = "O Show Tem Que Continuar";

export const BLESSING_SOLITUDE_UUID = "Compendium.world.endless-tower-items.Item.5YlxvEZJwiwxdjwI";
export const BLESSING_SOLITUDE_NAME = "Solitude";

export const ACTIVITY_DC_PERFECT = 5;
export const ACTIVITY_DC_DECENT = 10;
export const ACTIVITY_DC_SHODDY = 15;

export const BONUS_DICE_FORMULA = "1d4 + 1";
export const CAMP_BANNER_DURATION_MS = 3800;

export const ABILITY_KEYS: readonly Dnd5eAbilityKey[] = [
  "str",
  "dex",
  "con",
  "int",
  "wis",
  "cha",
] as const;

export const ABILITY_LABELS: Record<Dnd5eAbilityKey, string> = {
  str: "STR",
  dex: "DEX",
  con: "CON",
  int: "INT",
  wis: "WIS",
  cha: "CHA",
};

export const MAKING_CAMP_ALLOWED_ABILITIES: readonly Dnd5eAbilityKey[] = [
  "str",
  "int",
  "wis",
] as const;

export const MAKING_CAMP_QUICK_SKILLS = [
  { key: "sur", label: "Survival", defaultAbility: "wis" as Dnd5eAbilityKey, isPrimary: true },
  { key: "ath", label: "Athletics", defaultAbility: "str" as Dnd5eAbilityKey, isPrimary: false },
  { key: "nat", label: "Nature", defaultAbility: "int" as Dnd5eAbilityKey, isPrimary: false },
  {
    key: "ani",
    label: "Animal Handling",
    defaultAbility: "wis" as Dnd5eAbilityKey,
    isPrimary: false,
  },
] as const;

export const DND5E_SKILLS: ReadonlyArray<{
  key: string;
  label: string;
  defaultAbility: Dnd5eAbilityKey;
}> = [
  { key: "acr", label: "Acrobatics", defaultAbility: "dex" },
  { key: "ani", label: "Animal Handling", defaultAbility: "wis" },
  { key: "arc", label: "Arcana", defaultAbility: "int" },
  { key: "ath", label: "Athletics", defaultAbility: "str" },
  { key: "dec", label: "Deception", defaultAbility: "cha" },
  { key: "his", label: "History", defaultAbility: "int" },
  { key: "ins", label: "Insight", defaultAbility: "wis" },
  { key: "itm", label: "Intimidation", defaultAbility: "cha" },
  { key: "inv", label: "Investigation", defaultAbility: "int" },
  { key: "med", label: "Medicine", defaultAbility: "wis" },
  { key: "nat", label: "Nature", defaultAbility: "int" },
  { key: "prc", label: "Perception", defaultAbility: "wis" },
  { key: "prf", label: "Performance", defaultAbility: "cha" },
  { key: "per", label: "Persuasion", defaultAbility: "cha" },
  { key: "rel", label: "Religion", defaultAbility: "int" },
  { key: "slt", label: "Sleight of Hand", defaultAbility: "dex" },
  { key: "ste", label: "Stealth", defaultAbility: "dex" },
  { key: "sur", label: "Survival", defaultAbility: "wis" },
] as const;

export const CAMPING_DIFFICULTY_OPTIONS = [
  {
    value: "skip" as const,
    dc: 5,
    label: "Pular Montagem (Local Seguro — CD 5)",
    description: "Estalagem, casa de NPC segura ou local pacificado (montagem bem-sucedida automaticamente).",
  },
  {
    value: "10" as const,
    dc: 10,
    label: "CD 10 — Terreno Seguro e Clima Limpo",
    description: "Solo firme e seco fácil de encontrar / tempo limpo.",
  },
  {
    value: "15" as const,
    dc: 15,
    label: "CD 15 — Local Difícil / Clima Ruim",
    description: "Acampamento exige esforço para encontrar / chuva, neve leve, neblina densa.",
  },
  {
    value: "20" as const,
    dc: 20,
    label: "CD 20 — Abrigo Precário / Clima Terrível",
    description: "Difícil achar local seguro / chuva pesada, tempestade feroz, vento uivante.",
  },
] as const;

export const CAMPING_GEAR_KEYWORDS = [
  "bedroll",
  "saco de dormir",
  "tent",
  "tenda",
  "barraca",
] as const;

export const CAMP_ACTIVITY_DEFINITIONS = [
  {
    id: "cook-food" as const,
    title: "Cozinhar",
    icon: "fa-solid fa-fire-burner",
    defaultRollType: "skill" as CheckRollType,
    defaultKey: "sur",
    defaultAbility: "wis" as Dnd5eAbilityKey,
    testLabel: "WIS (Survival)",
    summary: "Prepara rações ou uma refeição restauradora para o grupo.",
    requiresTargetAlly: false,
    grantsInspiration: false,
    supportsSubOption: true,
    supportsCustomRoll: false,
  },
  {
    id: "brew-drinks" as const,
    title: "Preparar Bebidas",
    icon: "fa-solid fa-flask",
    defaultRollType: "skill" as CheckRollType,
    defaultKey: "sur",
    defaultAbility: "wis" as Dnd5eAbilityKey,
    testLabel: "WIS (Survival)",
    summary: "Destila água, bálsamo curativo ou bebida restauradora.",
    requiresTargetAlly: false,
    grantsInspiration: false,
    supportsSubOption: true,
    supportsCustomRoll: false,
  },
  {
    id: "play-music" as const,
    title: "Tocar Música",
    icon: "fa-solid fa-music",
    defaultRollType: "skill" as CheckRollType,
    defaultKey: "prf",
    defaultAbility: "dex" as Dnd5eAbilityKey,
    testLabel: "DEX (Performance)",
    summary: "Inspira um aliado (não você nem o vigia) com Dado de Inspiração do Descanso.",
    requiresTargetAlly: true,
    grantsInspiration: true,
    supportsSubOption: false,
    supportsCustomRoll: false,
  },
  {
    id: "tell-story" as const,
    title: "Contar uma História",
    icon: "fa-solid fa-book-open",
    defaultRollType: "skill" as CheckRollType,
    defaultKey: "prf",
    defaultAbility: "cha" as Dnd5eAbilityKey,
    testLabel: "CHA (Performance)",
    summary: "Inspira um aliado (não você nem o vigia) com Dado de Inspiração do Descanso.",
    requiresTargetAlly: true,
    grantsInspiration: true,
    supportsSubOption: false,
    supportsCustomRoll: false,
  },
  {
    id: "repair-item" as const,
    title: "Reparar um Item",
    icon: "fa-solid fa-hammer",
    defaultRollType: "tool" as CheckRollType,
    defaultKey: "int",
    defaultAbility: "int" as Dnd5eAbilityKey,
    testLabel: "INT (Tool)",
    summary: "Repara equipamento danificado e remove 1 marca de desgaste.",
    requiresTargetAlly: false,
    grantsInspiration: false,
    supportsSubOption: false,
    supportsCustomRoll: false,
  },
  {
    id: "craft-item" as const,
    title: "Criar um Item",
    icon: "fa-solid fa-compass-drafting",
    defaultRollType: "tool" as CheckRollType,
    defaultKey: "int",
    defaultAbility: "int" as Dnd5eAbilityKey,
    testLabel: "Check de Criação",
    summary: "Produz itens simples (ataduras, flechas, unguentos) com ferramentas.",
    requiresTargetAlly: false,
    grantsInspiration: false,
    supportsSubOption: false,
    supportsCustomRoll: true,
  },
  {
    id: "playGame" as const,
    title: "Jogar um Jogo",
    icon: "fa-solid fa-dice",
    defaultRollType: "ability" as CheckRollType,
    defaultKey: "int",
    defaultAbility: "int" as Dnd5eAbilityKey,
    testLabel: "INT (Gaming Set)",
    summary: "2+ jogadores: maior resultado vence (1 jogador: contra CD). Vencedor ganha Dado.",
    requiresTargetAlly: false,
    grantsInspiration: true,
    supportsSubOption: false,
    supportsCustomRoll: false,
  },
  {
    id: "relax-solitude" as const,
    title: "Relaxar em Solitude",
    icon: "fa-solid fa-leaf",
    defaultRollType: "ability" as CheckRollType,
    defaultKey: "wis",
    defaultAbility: "wis" as Dnd5eAbilityKey,
    testLabel: "WIS Check",
    summary: "Lê, medita ou descansa em paz para ganhar Dado de Inspiração do Descanso.",
    requiresTargetAlly: false,
    grantsInspiration: true,
    supportsSubOption: false,
    supportsCustomRoll: false,
  },
  {
    id: "improvised" as const,
    title: "Atividade Improvisada",
    icon: "fa-solid fa-wand-sparkles",
    defaultRollType: "skill" as CheckRollType,
    defaultKey: "sur",
    defaultAbility: "wis" as Dnd5eAbilityKey,
    testLabel: "Teste Combinado",
    summary: "Ideia livre aprovada pelo Mestre usando qualquer perícia, atributo ou ferramenta.",
    requiresTargetAlly: false,
    grantsInspiration: false,
    supportsSubOption: false,
    supportsCustomRoll: true,
  },
] as const;

export const COOK_SUB_OPTIONS = [
  {
    value: "create-rations" as const,
    label: "Criar Rações (1d4 + 1 rações preservadas)",
    rollsBonusDice: true,
  },
  {
    value: "stretch-rations" as const,
    label: "Esticar Rações (todos recuperam 1d4 + 1 PV)",
    rollsBonusDice: true,
  },
  {
    value: "hot-meal" as const,
    label: "Refeição Quente (todos recuperam +1 Dado de Vida)",
    rollsBonusDice: false,
  },
] as const;

export const BREW_SUB_OPTIONS = [
  {
    value: "create-rations" as const,
    label: "Criar Rações de Água (1d4 + 1 rações)",
    rollsBonusDice: true,
  },
  {
    value: "balm" as const,
    label: "Preparar Bálsamo (todos recuperam 1d4 + 1 PV)",
    rollsBonusDice: true,
  },
  {
    value: "restorative" as const,
    label: "Preparar Restaurador (todos recuperam +1 Dado de Vida)",
    rollsBonusDice: false,
  },
] as const;

export const CAMP_SPELL_PRESETS = [
  {
    id: "create-bonfire",
    name: "Create Bonfire",
    effectType: "makingCampAutoSuccess" as const,
    phaseHint: "making-camp" as const,
    description: "Gera 1 sucesso automático (reduz 1 falha) na Montagem do Acampamento.",
  },
  {
    id: "alarm",
    name: "Alarm",
    effectType: "lookoutAndPerceptionAdvantage" as const,
    phaseHint: "lookout" as const,
    description: "Concede vantagem ao vigia na Vigília e nos testes de Perception contra intrusos.",
  },
  {
    id: "faithful-hound",
    name: "Mordenkainen's Faithful Hound",
    effectType: "perceptionAdvantage" as const,
    phaseHint: "night" as const,
    description: "Concede vantagem nos testes de Perception para detectar intrusos na noite.",
  },
  {
    id: "tiny-hut",
    name: "Leomund's Tiny Hut",
    effectType: "lookoutAutoSuccess" as const,
    phaseHint: "lookout" as const,
    description: "Concede sucesso automático ao vigia na checagem de Vigília.",
  },
  {
    id: "create-food-water",
    name: "Create Food & Water",
    effectType: "narrative" as const,
    phaseHint: "activities" as const,
    description: "Alivia até 3 de fome e 3 de sede de até 15 criaturas (1x/dia).",
  },
  {
    id: "create-destroy-water",
    name: "Create or Destroy Water",
    effectType: "narrative" as const,
    phaseHint: "activities" as const,
    description: "Enche até 5 cantis (25 rações de água, +5 por nível acima do 1º).",
  },
  {
    id: "goodberry",
    name: "Goodberry",
    effectType: "narrative" as const,
    phaseHint: "activities" as const,
    description: "Cada fruta cura 1 PV e 1 de fome (1x/dia por criatura).",
  },
  {
    id: "heroes-feast",
    name: "Heroes' Feast",
    effectType: "narrative" as const,
    phaseHint: "activities" as const,
    description: "Cura 6 de fome e 6 de sede de até 12 criaturas (1x/dia).",
  },
] as const;

export const CREATIVE_SPELL_EFFECT_OPTIONS = [
  { value: "narrative" as const, label: "Apenas registro narrativo / recurso de mesa" },
  {
    value: "makingCampAutoSuccess" as const,
    label: "Montagem: -1 falha (sucesso automático)",
  },
  {
    value: "lookoutAdvantage" as const,
    label: "Vigília: Vantagem no teste INT (Survival)",
  },
  {
    value: "lookoutAutoSuccess" as const,
    label: "Vigília: Sucesso automático na checagem",
  },
  {
    value: "perceptionAdvantage" as const,
    label: "Noite: Vantagem em Perception contra intrusos",
  },
  {
    value: "selfRollAdvantage" as const,
    label: "Vantagem no teste do personagem alvo",
  },
] as const;

export const UI_TEXT = {
  moduleBrand: "Acampamento da Torre",
  playersButtonDefault: "Acampamento",
  playersButtonActive: "Acampamento Ativo",
  windowTitle: "Ritual de Acampamento",
  speakerAlias: "Crônica do Acampamento",

  // Banners
  bannerCampStartTitle: "ACAMPAMENTO",
  bannerCampStartSubtitle: "O grupo se prepara para repor as energias",
  bannerCampStartCrest:
    '<span class="et-rune-sparkle">✦</span> <i class="fa-solid fa-campfire"></i> <span class="et-rune-sparkle">✦</span>',
  bannerAmbushTitle: "EMBOSCADA NA NOITE",
  bannerAmbushSubtitleDetected: "A vigília percebeu ameaças se aproximando nas sombras",
  bannerAmbushSubtitleSurprised: "Intrusos cercaram o acampamento antes que a guarda reagisse",

  // Campaign manager & setup
  managerTitle: "Gerenciar Acampamentos por Campanha",
  managerHelp:
    "Cada campanha mantém no máximo um acampamento salvo. Iniciar ou retomar outra campanha pausa automaticamente a anterior sem perder nenhum dado.",
  savedSessionsTitle: "Acampamentos Salvos",
  noSavedSessions: "Nenhum acampamento salvo no momento.",
  newCampTitle: "Iniciar Novo Acampamento",
  campaignSelectLabel: "Campanha",
  campaignNewOption: "+ Nova campanha...",
  campaignNamePlaceholder: "Digite o nome da nova campanha",
  difficultyLabel: "Dificuldade da Montagem",
  participantsLabel: "Participantes da Cena / Grupo",
  selectSceneOnlyBtn: "Apenas na Cena",
  selectAllParticipantsBtn: "Marcar Todos",
  clearParticipantsBtn: "Limpar",
  startCampButton: "Iniciar Acampamento",
  cancelButton: "Cancelar",
  resumeButton: "Retomar",
  pauseButton: "Pausar",
  discardButton: "Descartar",
  sessionsToolbarBtn: "Campanhas",
  deleteCampaignBtn: "Excluir",
  deleteCampaignTooltip: "Excluir campanha selecionada",
  deleteCampaignConfirmTitle: "Excluir campanha?",
  deleteCampaignConfirmBody: (name: string, hasSession: boolean) =>
    hasSession
      ? `A campanha "${name}" possui um acampamento salvo em andamento. Excluir a campanha também descartará esse acampamento permanentemente.`
      : `Tem certeza que deseja excluir a campanha "${name}"? Ela será removida da lista de campanhas.`,
  deleteCampaignConfirmBtn: "Confirmar Exclusão",

  // Missclick warning
  missclickTitle: "Esta campanha já possui um acampamento salvo!",
  missclickBody: (campaignName: string, phaseLabel: string, updatedLabel: string) =>
    `A campanha "${campaignName}" já tem um acampamento em andamento (fase: ${phaseLabel}, atualizado em ${updatedLabel}). Você deseja retomá-lo ou substituí-lo?`,
  missclickResumeBtn: "Retomar Acampamento Existente",
  missclickReplaceBtn: "Substituir por Novo",

  // Phases
  stepMakingCamp: "1. Montagem",
  stepLookout: "2. Vigília",
  stepActivities: "3. Atividades",
  stepNight: "4. Noite",
  phaseLabelMakingCamp: "Montagem",
  phaseLabelLookout: "Vigília",
  phaseLabelActivities: "Atividades",
  phaseLabelNight: "Painel da Noite",
  dcBadgeLabel: (dc: number) => `CD ${dc}`,
  makingCampDcBadgeLabel: (dc: number) => `Montagem CD ${dc}`,
  activityDcBadgeLabel: (dc: number) => `Atividades CD ${dc}`,

  // Status pills
  statusActive: "Ativo",
  statusPaused: "Pausado",
  statusReady: "Pronto",
  statusPending: "Escolhendo",
  statusRolledPass: (total: number) => `Sucesso (${total})`,
  statusRolledFail: (total: number) => `Falha (${total})`,
  statusAutoPass: "Auto-Sucesso",
  statusLookoutYes: "De Vigília",
  statusLookoutNo: "Descansando",
  statusWaitingGm: "Esperando Gamemaster...",
  offSceneBadge: "Fora da cena",

  // Phase 1: Making Camp
  makingCampTitle: "Fase 1 — Montagem do Acampamento",
  makingCampHelp:
    "Escolha Survival (STR/INT/WIS) ou uma perícia alternativa (Athletics, Nature, Animal Handling) e confirme Pronto. 0 falhas = CD 5 · 1 falha = CD 10 · 2+ falhas = CD 15.",
  makingCampSkillLabel: "Perícia / Atributo",
  makingCampNoGearLabel: "Sem saco de dormir/tenda (Desvantagem)",
  startMakingCampRollsBtn: "Montar Acampamento",
  forceAdvanceMakingCampBtn: "Avançar Forçadamente",

  // Phase 2: Lookout
  lookoutTitle: "Fase 2 — Escolha da Vigília",
  lookoutHelp:
    "Marque quem ficará de vigília. Vigias rolam INT (Survival) contra o CD do acampamento e não realizam atividades na Fase 3. Aproveite para preparar magias antes do GM iniciar.",
  lookoutToggleYes: "Ficar de Vigília",
  lookoutToggleNo: "Não Ficar de Vigília",
  lookoutBonusGearLabel: "Equipamento/armadilha de alerta (Vantagem)",
  lookoutCountLabel: (count: number) => (count === 1 ? "1 vigia marcado" : `${count} vigias marcados`),
  startLookoutRollsBtn: "Iniciar Vigília",
  skipLookoutToActivitiesBtn: "Avançar sem Vigia",

  // Phase 3: Activities
  activitiesTitle: "Fase 3 — Atividades de Acampamento",
  activitiesHelp:
    "Escolha sua atividade de acampamento e, se necessário, troque o atributo do teste em 1 clique. Os vigias descansam enquanto o grupo atua.",
  lookoutExcludedNotice: "Você está de vigília neste descanso e não realiza atividades extras.",
  lookoutExcludedStripTitle: "Em Vigília (sem atividades extras)",
  abilityOverrideLabel: "Atributo do teste (1 clique):",
  targetAllyLabel: "Aliado a inspirar (não você nem vigia):",
  selectToolLabel: "Ferramenta / Teste:",
  improvisedDescPlaceholder: "Descreva sua ideia combinada com o Mestre...",
  improvisedRollTypeLabel: "Tipo de teste:",
  improvisedRollKeyLabel: "Perícia / Atributo:",
  improvisedGrantInspLabel: "Concede Dado de Inspiração se passar (GM)",
  startActivitiesRollsBtn: "Iniciar Atividades",
  forceAdvanceActivitiesBtn: "Avançar Forçadamente",
  continueToNightBtn: "Ir para Painel da Noite",

  // Lobby & GM undo/controls
  confirmReadyBtn: "Pronto",
  cancelReadyBtn: "Editar / Cancelar Pronto",
  gmUndoPhaseBtn: "Voltar Fase",
  gmManageParticipantsBtn: "+/- Participantes",
  gmTogglePassBtn: "Alternar Sucesso/Falha",
  gmRerollBtn: "Refazer",
  gmForceReadyBtn: "Marcar Pronto (GM)",
  gmRemoveParticipantBtn: "Remover",
  gmAddParticipantLabel: "Adicionar participante da cena:",
  gmAddParticipantBtn: "Adicionar",

  // Spells drawer
  spellsDrawerToggle: "Magias & Preparativos",
  spellsPendingSuffix: (count: number) => (count === 1 ? " + 1 pendente" : ` + ${count} pendentes`),
  spellsPresetPartyOwned: "Na ficha do grupo",
  spellsCreativeTitle: "+ Magia / Uso Criativo",
  spellsCreativeNamePlaceholder: "Nome da magia ou uso criativo...",
  spellsCreativeTargetAny: "Alvo: Geral do acampamento",
  spellsCreativeAddBtn: "Registrar",
  spellsPendingApproval: "Aguardando aprovação do GM",
  spellsApproveBtn: "Aprovar",
  spellsRejectBtn: "Remover",

  // Phase 4: Night Panel
  nightPanelTitle: "Painel da Noite — Vigília e Incidentes (Exclusivo do GM)",
  nightPanelHelp:
    "Os jogadores não veem esta tela. Dispare quantas Emboscadas ou Alarmes Falsos desejar antes de encerrar o acampamento.",
  nightLookoutSelectLabel: "Vigias que farão o teste de Perception:",
  nightAllLookouts: "Todos os vigias",
  nightNoLookoutsWarn:
    "Nenhum vigia foi escalado. Selecione um participante acima caso precise rolar Perception de emergência.",
  nightAmbushTitle: "Emboscada",
  nightAmbushDcLabel: "CD de Stealth dos Inimigos",
  nightPullStealthBtn: "Rolar Stealth dos Tokens Selecionados",
  nightTriggerAmbushBtn: "Disparar Emboscada",
  nightStealthGroupFlavor: (count: number, singleName?: string) =>
    count === 1 && singleName ? `Stealth — ${singleName}` : `Stealth do Grupo (${count} inimigos)`,
  infoStealthGroupResult: (lowest: number, count: number) =>
    count === 1
      ? `Stealth do inimigo: ${lowest} → CD da Emboscada atualizada.`
      : `Stealth do grupo (${count} inimigos): menor resultado = ${lowest} → CD da Emboscada atualizada.`,
  nightFalseAlertTitle: "Alarme Falso",
  nightFalseAlertDcLabel: "CD do Alarme Falso",
  nightTriggerFalseAlertBtn: "Disparar Alarme Falso",
  nightBlindToggleLabel: "Rolagem Oculta (Blind — sem revelar motivo aos jogadores)",
  nightPromptNeutralFlavor: "Teste de Vigilância — WIS (Perception)",
  nightEventsLogTitle: "Eventos da Noite",
  nightApplyLongRestLabel: "Aplicar Descanso Longo (D&D 5e) nos participantes ao encerrar",
  endCampBtn: "Encerrar Acampamento",

  // Notifications & warnings
  warnCampaignNameRequired: "Selecione uma campanha ou informe o nome da nova campanha.",
  warnNoParticipantsSelected: "Selecione pelo menos um participante para iniciar o acampamento.",
  warnSelectAllyRequired: "Escolha o aliado que receberá a inspiração antes de confirmar Pronto.",
  warnNoSelectedCanvasToken: "Selecione um ou mais tokens inimigos no mapa para rolar Stealth.",
  warnRollCancelled: "A rolagem foi cancelada. Você pode tentar novamente quando desejar.",
  infoCampPaused: (name: string) => `Acampamento "${name}" pausado e salvo com segurança.`,
  infoCampEnded: (name: string) => `Acampamento "${name}" encerrado.`,
  infoCampaignDeleted: (name: string) => `Campanha "${name}" excluída.`,

  // Chat cards
  chatMakingCampTitle: "Montagem do Acampamento",
  chatMakingCampResultSummary: (failures: number, dc: number, bonfireBonus: number) => {
    const failWord = failures === 1 ? "falha" : "falhas";
    const bonusWord = bonfireBonus === 1 ? "falha reduzida" : "falhas reduzidas";
    const bonusText =
      bonfireBonus > 0 ? ` (${bonfireBonus} ${bonusWord} por magia de acampamento)` : "";
    return `Resultado: ${failures} ${failWord}${bonusText} → Atividades com CD ${dc}.`;
  },
  chatLookoutTitle: "Resultado da Vigília",
  chatLookoutSuccessDetail: "Pontos fracos protegidos com sucesso.",
  chatLookoutFailureDetail: "Desvantagem em testes de Perception contra intrusos durante a noite.",
  chatLookoutAutoDetail: "Protegido magicamente (Leomund's Tiny Hut / efeito aprovado).",
  chatActivitiesTitle: "Atividades do Acampamento",
  chatAmbushTitle: "Emboscada na Noite!",
  chatFalseAlertTitle: "Ruídos nas Sombras (Alarme Falso)",
  chatAmbushSuccess: "Os vigias detectaram os intrusos a tempo de acordar o grupo!",
  chatAmbushFailure: "A guarda falhou — o grupo foi pego desprevenido e surpreendido!",
  chatFalseAlertSuccess: "O vigia percebeu que era apenas um alarme falso e manteve o descanso.",
  chatFalseAlertFailure: "O vigia acordou o grupo sem necessidade; o sono foi perturbado.",
  chatSummaryTitle: "Resumo do Amanhecer — Fim do Acampamento",
  chatSummaryStats: (participants: number, events: number) =>
    `${participants} ${participants === 1 ? "participante" : "participantes"} · ${events} ${events === 1 ? "incidente noturno" : "incidentes noturnos"}`,
  chatAwardBadgeNormal: "Inspiração",
  chatAwardBadgeBlessed: "Abençoado",
  chatBonusRollLine: (label: string, total: number) => `${label}: +${total} (${BONUS_DICE_FORMULA})`,
  chatInspirationAwarded: (actorName: string, isBlessed: boolean) =>
    `${actorName} recebeu ${isBlessed ? BLESSED_INSPIRATION_DIE_NAME : INSPIRATION_DIE_NAME}`,
  chatLongRestApplied: "Descanso Longo do D&D 5e aplicado aos participantes (Dados de Inspiração preservados).",
} as const;
