import {
  ABILITY_LABELS,
  ACTIVITY_DC_DECENT,
  ACTIVITY_DC_PERFECT,
  ACTIVITY_DC_SHODDY,
  BLESSED_INSPIRATION_DIE_NAME,
  BREW_SUB_OPTIONS,
  CAMPING_GEAR_KEYWORDS,
  CAMP_ACTIVITY_DEFINITIONS,
  CAMP_SPELL_PRESETS,
  COOK_SUB_OPTIONS,
  INSPIRATION_DIE_NAME,
  UI_TEXT,
} from "./config";
import type {
  CheckRollType,
  Dnd5eAbilityKey,
  SingleCheckParticipant,
  SingleCheckResult,
} from "../roll-dispatcher";

export type CampPhase = "making-camp" | "lookout" | "activities" | "night";

export type CampDifficultyMode = "skip" | "10" | "15" | "20";

export type CampSessionStatus = "active" | "paused";

export type CampSpellEffectType =
  | "narrative"
  | "makingCampAutoSuccess"
  | "lookoutAdvantage"
  | "lookoutAndPerceptionAdvantage"
  | "lookoutAutoSuccess"
  | "perceptionAdvantage"
  | "selfRollAdvantage";

export type CampActivityId = (typeof CAMP_ACTIVITY_DEFINITIONS)[number]["id"];
export type CookSubOption = (typeof COOK_SUB_OPTIONS)[number]["value"];
export type BrewSubOption = (typeof BREW_SUB_OPTIONS)[number]["value"];

export interface CampCampaign {
  id: string;
  name: string;
  createdAt: number;
  lastPlayedAt: number;
}

export interface CampToolOption {
  key: string;
  label: string;
  slug: string;
}

export interface CampMakingCampChoice {
  rollType: CheckRollType;
  skillKey: string;
  ability: Dnd5eAbilityKey;
  lacksCampingGear: boolean;
  ready: boolean;
  rollTotal: number | null;
  passed: boolean | null;
}

export interface CampActivityChoice {
  activityId: CampActivityId;
  subOption?: CookSubOption | BrewSubOption;
  abilityOverride: Dnd5eAbilityKey;
  customRollType?: CheckRollType;
  customRollKey?: string;
  toolKey?: string;
  toolSlug?: string;
  targetAllyActorId?: string;
  improvisedDescription?: string;
  improvisedGrantsInspiration?: boolean;
  ready: boolean;
  rollTotal: number | null;
  passed: boolean | null;
  bonusRollTotal?: number | null;
}

export interface CampParticipant {
  id: string;
  actorId: string;
  actorUuid: string;
  tokenId: string;
  name: string;
  img: string;
  hasShowMustGoOn: boolean;
  hasSolitude: boolean;
  availableTools: CampToolOption[];
  knownSpellNames: string[];
  makingCamp: CampMakingCampChoice;
  isLookout: boolean;
  lookoutReady: boolean;
  lookoutHasGearOrMagic: boolean;
  lookoutRollTotal: number | null;
  lookoutPassed: boolean | null;
  lookoutFailed: boolean;
  lookoutAutoPassed: boolean;
  activity: CampActivityChoice;
}

export interface CampSpellEntry {
  id: string;
  presetId?: string;
  name: string;
  effectType: CampSpellEffectType;
  targetActorId?: string;
  addedByName: string;
  approved: boolean;
  phaseHint: CampPhase;
}

export interface CampNightEvent {
  id: string;
  kind: "ambush" | "false-alert";
  dc: number;
  blind: boolean;
  timestamp: number;
  results: Array<{
    participantId: string;
    actorId: string;
    name: string;
    total: number;
    passed: boolean;
  }>;
  overallPassed: boolean;
}

export interface CampAwardRecord {
  actorId: string;
  actorName: string;
  variant: "normal" | "blessed";
  sourceParticipantId: string;
  activityId: CampActivityId;
}

export interface CampSession {
  id: string;
  campaignId: string;
  campaignName: string;
  sceneId: string;
  resumedAcrossScene: boolean;
  status: CampSessionStatus;
  phase: CampPhase;
  makingCampDc: number;
  makingCampSkipped: boolean;
  activityDc: number;
  participants: CampParticipant[];
  spells: CampSpellEntry[];
  nightEvents: CampNightEvent[];
  awardedInspiration: CampAwardRecord[];
  createdAt: number;
  updatedAt: number;
}

export interface CreateCampParticipantInput {
  actorId: string;
  actorUuid: string;
  tokenId: string;
  name: string;
  img: string;
  hasShowMustGoOn?: boolean;
  hasSolitude?: boolean;
  lacksCampingGear?: boolean;
  availableTools?: CampToolOption[];
  knownSpellNames?: string[];
}

export type CampPlayerAction =
  | {
      type: "setMakingCampChoice";
      participantId: string;
      rollType: CheckRollType;
      skillKey: string;
      ability: Dnd5eAbilityKey;
      lacksCampingGear: boolean;
    }
  | { type: "setMakingCampReady"; participantId: string; ready: boolean }
  | {
      type: "setLookoutChoice";
      participantId: string;
      isLookout: boolean;
      lookoutHasGearOrMagic: boolean;
    }
  | { type: "setLookoutReady"; participantId: string; ready: boolean }
  | {
      type: "setActivityChoice";
      participantId: string;
      patch: Partial<CampActivityChoice>;
    }
  | { type: "setActivityReady"; participantId: string; ready: boolean }
  | {
      type: "togglePresetSpell";
      presetId: string;
      addedByName: string;
      isGM: boolean;
    }
  | {
      type: "addCreativeSpell";
      spellId: string;
      name: string;
      effectType: CampSpellEffectType;
      targetActorId?: string;
      addedByName: string;
      isGM: boolean;
      phaseHint: CampPhase;
    };

/**
 * Escapes HTML special characters for safe template rendering.
 */
export function escapeHtml(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Normalizes a campaign name into a stable slug identifier.
 */
export function slugifyCampaignName(name: string): string {
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "campanha";
}

/**
 * Registers or returns an existing campaign in the persistent campaign map.
 */
export function registerCampaign(
  campaigns: Record<string, CampCampaign>,
  rawName: string,
  now = Date.now()
): { campaigns: Record<string, CampCampaign>; campaign: CampCampaign } {
  const trimmed = rawName.trim();
  const baseSlug = slugifyCampaignName(trimmed);
  const existingByName = Object.values(campaigns).find(
    (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase()
  );

  if (existingByName) {
    const updated: CampCampaign = { ...existingByName, lastPlayedAt: now };
    return {
      campaigns: { ...campaigns, [updated.id]: updated },
      campaign: updated,
    };
  }

  let candidateId = baseSlug;
  let counter = 2;
  while (campaigns[candidateId]) {
    candidateId = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const created: CampCampaign = {
    id: candidateId,
    name: trimmed,
    createdAt: now,
    lastPlayedAt: now,
  };

  return {
    campaigns: { ...campaigns, [created.id]: created },
    campaign: created,
  };
}

/**
 * Finds any saved camping session belonging to a given campaignId.
 */
export function findSessionByCampaign(
  sessions: Record<string, CampSession>,
  campaignId: string
): CampSession | null {
  return sessions[campaignId] ?? null;
}

/**
 * Checks whether an actor's item names include standard camping gear (bedroll or tent).
 */
export function hasCampingGear(itemNames: string[]): boolean {
  return itemNames.some((rawName) => {
    const lower = rawName.toLowerCase();
    return CAMPING_GEAR_KEYWORDS.some((kw) => lower.includes(kw));
  });
}

/**
 * Builds an initialized CampParticipant object with default choices for all phases.
 */
export function createCampParticipant(input: CreateCampParticipantInput): CampParticipant {
  return {
    id: input.actorId,
    actorId: input.actorId,
    actorUuid: input.actorUuid,
    tokenId: input.tokenId,
    name: input.name,
    img: input.img,
    hasShowMustGoOn: Boolean(input.hasShowMustGoOn),
    hasSolitude: Boolean(input.hasSolitude),
    availableTools: [...(input.availableTools ?? [])],
    knownSpellNames: [...(input.knownSpellNames ?? [])],
    makingCamp: {
      rollType: "skill",
      skillKey: "sur",
      ability: "wis",
      lacksCampingGear: Boolean(input.lacksCampingGear),
      ready: false,
      rollTotal: null,
      passed: null,
    },
    isLookout: false,
    lookoutReady: false,
    lookoutHasGearOrMagic: false,
    lookoutRollTotal: null,
    lookoutPassed: null,
    lookoutFailed: false,
    lookoutAutoPassed: false,
    activity: {
      activityId: "relax-solitude",
      abilityOverride: "wis",
      ready: false,
      rollTotal: null,
      passed: null,
      bonusRollTotal: null,
    },
  };
}

/**
 * Creates a brand-new CampSession for the selected campaign and difficulty mode.
 */
export function createCampSession(params: {
  id: string;
  campaignId: string;
  campaignName: string;
  sceneId: string;
  difficulty: CampDifficultyMode;
  participants: CampParticipant[];
  now?: number;
}): CampSession {
  const now = params.now ?? Date.now();
  const isSkipped = params.difficulty === "skip";
  return {
    id: params.id,
    campaignId: params.campaignId,
    campaignName: params.campaignName,
    sceneId: params.sceneId,
    resumedAcrossScene: false,
    status: "active",
    phase: isSkipped ? "lookout" : "making-camp",
    makingCampDc: isSkipped ? ACTIVITY_DC_PERFECT : Number(params.difficulty),
    makingCampSkipped: isSkipped,
    activityDc: ACTIVITY_DC_PERFECT,
    participants: params.participants,
    spells: [],
    nightEvents: [],
    awardedInspiration: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Activates a new session for its campaign while automatically pausing any other active campaign.
 */
export function activateNewSession(
  sessions: Record<string, CampSession>,
  newSession: CampSession,
  now = Date.now()
): Record<string, CampSession> {
  const next: Record<string, CampSession> = {};
  for (const [key, session] of Object.entries(sessions)) {
    if (key === newSession.campaignId) continue;
    next[key] =
      session.status === "active"
        ? { ...session, status: "paused", updatedAt: now }
        : session;
  }
  next[newSession.campaignId] = { ...newSession, status: "active", updatedAt: now };
  return next;
}

/**
 * Resumes a paused campaign session, pausing any currently active campaign without data loss.
 */
export function resumeSession(
  sessions: Record<string, CampSession>,
  campaignId: string,
  currentSceneId?: string,
  now = Date.now()
): Record<string, CampSession> {
  const target = sessions[campaignId];
  if (!target) return sessions;

  const next: Record<string, CampSession> = {};
  for (const [key, session] of Object.entries(sessions)) {
    if (key === campaignId) {
      next[key] = {
        ...session,
        status: "active",
        resumedAcrossScene: Boolean(currentSceneId && currentSceneId !== session.sceneId),
        sceneId: currentSceneId || session.sceneId,
        updatedAt: now,
      };
    } else if (session.status === "active") {
      next[key] = { ...session, status: "paused", updatedAt: now };
    } else {
      next[key] = session;
    }
  }
  return next;
}

/**
 * Pauses a campaign session while preserving all progress.
 */
export function pauseSession(
  sessions: Record<string, CampSession>,
  campaignId: string,
  now = Date.now()
): Record<string, CampSession> {
  const target = sessions[campaignId];
  if (!target) return sessions;
  return {
    ...sessions,
    [campaignId]: { ...target, status: "paused", updatedAt: now },
  };
}

/**
 * Removes a campaign session cleanly without affecting any other campaign.
 */
export function removeSession(
  sessions: Record<string, CampSession>,
  campaignId: string
): Record<string, CampSession> {
  const next = { ...sessions };
  delete next[campaignId];
  return next;
}

/**
 * Permanently removes a campaign from the campaign registry along with any associated camp session.
 */
export function deleteCampaignAndSession(
  campaigns: Record<string, CampCampaign>,
  sessions: Record<string, CampSession>,
  campaignId: string
): {
  campaigns: Record<string, CampCampaign>;
  sessions: Record<string, CampSession>;
  removedWasActive: boolean;
} {
  const removedWasActive = sessions[campaignId]?.status === "active";
  const nextCampaigns = { ...campaigns };
  delete nextCampaigns[campaignId];
  const nextSessions = removeSession(sessions, campaignId);
  return {
    campaigns: nextCampaigns,
    sessions: nextSessions,
    removedWasActive,
  };
}

/**
 * Resolves the single active session visible to a connected client, isolating paused campaigns
 * and preventing cross-campaign leaks even when players participate in multiple campaigns.
 */
export function resolveVisibleSessionForClient(
  sessions: Record<string, CampSession>,
  context: {
    isGM: boolean;
    ownedActorIds: string[];
    viewedSceneId?: string;
  }
): CampSession | null {
  const activeSessions = Object.values(sessions).filter((s) => s.status === "active");
  if (activeSessions.length === 0) return null;

  const active = activeSessions.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (context.isGM) return active;

  const ownsParticipant = active.participants.some((p) =>
    context.ownedActorIds.includes(p.actorId)
  );
  if (!ownsParticipant) return null;

  if (
    context.viewedSceneId &&
    active.sceneId &&
    !active.resumedAcrossScene &&
    context.viewedSceneId !== active.sceneId
  ) {
    return null;
  }

  return active;
}

/**
 * Counts approved spells matching a specific mechanical effect type.
 */
export function countApprovedSpellEffects(
  spells: CampSpellEntry[],
  effectType: CampSpellEffectType,
  targetActorId?: string
): number {
  return spells.filter((s) => {
    if (!s.approved) return false;
    if (s.effectType !== effectType) return false;
    if (targetActorId && s.targetActorId && s.targetActorId !== targetActorId) return false;
    return true;
  }).length;
}

/**
 * Checks if any approved spell grants a given effect (including combined lookout+perception).
 */
export function hasApprovedLookoutOrPerceptionAdvantage(
  spells: CampSpellEntry[],
  scope: "lookout" | "perception",
  targetActorId?: string
): boolean {
  return spells.some((s) => {
    if (!s.approved) return false;
    if (targetActorId && s.targetActorId && s.targetActorId !== targetActorId) return false;
    if (s.effectType === "lookoutAndPerceptionAdvantage") return true;
    if (scope === "lookout" && s.effectType === "lookoutAdvantage") return true;
    if (scope === "perception" && s.effectType === "perceptionAdvantage") return true;
    return false;
  });
}

/**
 * Calculates the Camp Activity DC from raw Making Camp failures and auto-success spell count.
 */
export function calculateActivityDcFromFailures(
  rawFailures: number,
  autoSuccessCount: number
): number {
  const netFailures = Math.max(0, rawFailures - Math.max(0, autoSuccessCount));
  if (netFailures === 0) return ACTIVITY_DC_PERFECT;
  if (netFailures === 1) return ACTIVITY_DC_DECENT;
  return ACTIVITY_DC_SHODDY;
}

/**
 * Builds pending roll descriptors for Making Camp, skipping participants who already rolled.
 */
export function buildMakingCampRollParticipants(session: CampSession): SingleCheckParticipant[] {
  return session.participants
    .filter((p) => p.makingCamp.rollTotal === null)
    .map((p) => {
      const hasAdv =
        countApprovedSpellEffects(session.spells, "selfRollAdvantage", p.actorId) > 0;
      const hasDis = p.makingCamp.lacksCampingGear;
      return {
        actorUuid: p.actorUuid,
        tokenId: p.tokenId,
        actorName: p.name,
        rollType: p.makingCamp.rollType,
        key: p.makingCamp.skillKey,
        abilityOverride: p.makingCamp.ability,
        advantage: hasAdv && !hasDis,
        disadvantage: hasDis && !hasAdv,
      };
    });
}

/**
 * Applies Making Camp roll results to the session and computes the resulting Activity DC.
 */
export function applyMakingCampResults(
  session: CampSession,
  results: SingleCheckResult[],
  now = Date.now()
): CampSession {
  const byActorUuid = new Map(results.map((r) => [r.actorUuid, r]));

  const updatedParticipants = session.participants.map((p) => {
    const res = byActorUuid.get(p.actorUuid);
    if (!res) return p;
    return {
      ...p,
      makingCamp: {
        ...p.makingCamp,
        ready: true,
        rollTotal: res.total,
        passed: res.total >= session.makingCampDc,
      },
    };
  });

  const rawFailures = updatedParticipants.filter((p) => p.makingCamp.passed === false).length;
  const autoSuccessCount = countApprovedSpellEffects(session.spells, "makingCampAutoSuccess");
  const activityDc = calculateActivityDcFromFailures(rawFailures, autoSuccessCount);

  return {
    ...session,
    participants: updatedParticipants,
    activityDc,
    updatedAt: now,
  };
}

/**
 * Returns participants assigned to Lookout duty.
 */
export function getLookoutParticipants(session: CampSession): CampParticipant[] {
  return session.participants.filter((p) => p.isLookout);
}

/**
 * Returns participants NOT assigned to Lookout duty (eligible for Camp Activities).
 */
export function getNonLookoutParticipants(session: CampSession): CampParticipant[] {
  return session.participants.filter((p) => !p.isLookout);
}

/**
 * Resolves Lookout check modifiers for a given lookout participant.
 */
export function resolveLookoutRollModifiers(
  participant: CampParticipant,
  spells: CampSpellEntry[]
): { autoSuccess: boolean; advantage: boolean } {
  const autoSuccess =
    countApprovedSpellEffects(spells, "lookoutAutoSuccess", participant.actorId) > 0;
  const spellAdv = hasApprovedLookoutOrPerceptionAdvantage(
    spells,
    "lookout",
    participant.actorId
  );
  return {
    autoSuccess,
    advantage: Boolean(participant.lookoutHasGearOrMagic || spellAdv),
  };
}

/**
 * Builds pending INT (Survival) roll descriptors for Lookouts without auto-success or prior roll.
 */
export function buildLookoutRollParticipants(session: CampSession): SingleCheckParticipant[] {
  return getLookoutParticipants(session)
    .filter((p) => {
      const mods = resolveLookoutRollModifiers(p, session.spells);
      return !mods.autoSuccess && p.lookoutRollTotal === null;
    })
    .map((p) => {
      const mods = resolveLookoutRollModifiers(p, session.spells);
      return {
        actorUuid: p.actorUuid,
        tokenId: p.tokenId,
        actorName: p.name,
        rollType: "skill",
        key: "sur",
        abilityOverride: "int",
        advantage: mods.advantage,
        disadvantage: false,
      };
    });
}

/**
 * Applies Lookout check results (including auto-success spells like Leomund's Tiny Hut).
 */
export function applyLookoutResults(
  session: CampSession,
  results: SingleCheckResult[],
  now = Date.now()
): CampSession {
  const byActorUuid = new Map(results.map((r) => [r.actorUuid, r]));

  const updatedParticipants = session.participants.map((p) => {
    if (!p.isLookout) {
      return {
        ...p,
        lookoutRollTotal: null,
        lookoutPassed: null,
        lookoutFailed: false,
        lookoutAutoPassed: false,
      };
    }

    const mods = resolveLookoutRollModifiers(p, session.spells);
    if (mods.autoSuccess) {
      return {
        ...p,
        lookoutReady: true,
        lookoutAutoPassed: true,
        lookoutPassed: true,
        lookoutFailed: false,
      };
    }

    const res = byActorUuid.get(p.actorUuid);
    if (!res) return p;

    const passed = res.total >= session.activityDc;
    return {
      ...p,
      lookoutReady: true,
      lookoutAutoPassed: false,
      lookoutRollTotal: res.total,
      lookoutPassed: passed,
      lookoutFailed: !passed,
    };
  });

  return {
    ...session,
    participants: updatedParticipants,
    updatedAt: now,
  };
}

/**
 * Returns allies eligible to receive inspiration from Play Music or Tell a Story
 * (excludes the performer and any lookout).
 */
export function getEligibleInspirationAllies(
  session: CampSession,
  performerActorId: string
): CampParticipant[] {
  return session.participants.filter(
    (p) => p.actorId !== performerActorId && !p.isLookout
  );
}

/**
 * Resolves the exact d20 check specification (including blessings and 1-click ability overrides)
 * for a participant's chosen Camp Activity.
 */
export function resolveActivityCheckSpec(
  participant: CampParticipant,
  spells: CampSpellEntry[]
): SingleCheckParticipant {
  const act = participant.activity;
  const ability = act.abilityOverride;
  let rollType: CheckRollType = "ability";
  let key: string = ability;
  let toolSlug: string | undefined;
  let advantage =
    countApprovedSpellEffects(spells, "selfRollAdvantage", participant.actorId) > 0;

  switch (act.activityId) {
    case "cook-food":
    case "brew-drinks":
      rollType = "skill";
      key = "sur";
      break;
    case "play-music":
      rollType = "skill";
      key = "prf";
      if (participant.hasShowMustGoOn && ability === "cha") {
        advantage = true;
      }
      break;
    case "tell-story":
      rollType = "skill";
      key = "prf";
      if (participant.hasShowMustGoOn && ability === "cha") {
        advantage = true;
      }
      break;
    case "repair-item":
      if (act.toolKey) {
        rollType = "tool";
        key = act.toolKey;
        toolSlug = act.toolSlug;
      } else {
        rollType = "ability";
        key = ability;
      }
      break;
    case "playGame":
      if (act.toolKey) {
        rollType = "tool";
        key = act.toolKey;
        toolSlug = act.toolSlug;
      } else {
        rollType = "ability";
        key = ability;
      }
      if (participant.hasShowMustGoOn) {
        advantage = true;
      }
      break;
    case "relax-solitude":
      rollType = "ability";
      key = ability;
      if (participant.hasSolitude) {
        advantage = true;
      }
      break;
    case "craft-item":
    case "improvised":
      rollType = act.customRollType ?? "skill";
      key = act.customRollKey || (rollType === "ability" ? ability : "sur");
      toolSlug = act.toolSlug;
      break;
  }

  return {
    actorUuid: participant.actorUuid,
    tokenId: participant.tokenId,
    actorName: participant.name,
    rollType,
    key,
    abilityOverride: ability,
    toolSlug,
    advantage,
    disadvantage: false,
  };
}

/**
 * Builds pending activity roll descriptors for non-lookout participants without a roll total.
 */
export function buildActivitiesRollParticipants(session: CampSession): SingleCheckParticipant[] {
  return getNonLookoutParticipants(session)
    .filter((p) => p.activity.rollTotal === null)
    .map((p) => resolveActivityCheckSpec(p, session.spells));
}

/**
 * Applies activity roll results, resolves Play a Game rankings, and computes all
 * Inspiration Die awards (Normal vs Blessed) factoring in blessings and ally targets.
 */
export function applyActivityResultsAndResolveAwards(
  session: CampSession,
  results: SingleCheckResult[],
  bonusRollsByParticipantId: Record<string, number> = {},
  now = Date.now()
): { session: CampSession; awards: CampAwardRecord[] } {
  const byActorUuid = new Map(results.map((r) => [r.actorUuid, r]));

  let updatedParticipants = session.participants.map((p) => {
    if (p.isLookout) return p;
    const res = byActorUuid.get(p.actorUuid);
    const total = res ? res.total : p.activity.rollTotal;
    const bonusTotal =
      bonusRollsByParticipantId[p.id] !== undefined
        ? bonusRollsByParticipantId[p.id]
        : p.activity.bonusRollTotal ?? null;

    if (total === null) return p;

    const passed = res
      ? p.activity.activityId === "playGame"
        ? p.activity.passed
        : total >= session.activityDc
      : p.activity.passed !== null
        ? p.activity.passed
        : p.activity.activityId === "playGame"
          ? p.activity.passed
          : total >= session.activityDc;

    return {
      ...p,
      activity: {
        ...p.activity,
        ready: true,
        rollTotal: total,
        passed,
        bonusRollTotal: bonusTotal,
      },
    };
  });

  // Resolve Play a Game winners (2+ players: highest wins with shared ties; 1 player: vs activityDc)
  // Only recompute when at least one playGame participant was freshly rolled or still lacks an outcome,
  // preserving manual GM toggles after returning via Voltar Fase.
  const gameParticipants = updatedParticipants.filter(
    (p) => !p.isLookout && p.activity.activityId === "playGame" && p.activity.rollTotal !== null
  );
  const shouldRecomputePlayGame = gameParticipants.some(
    (gp) => byActorUuid.has(gp.actorUuid) || gp.activity.passed === null
  );
  if (shouldRecomputePlayGame && gameParticipants.length === 1) {
    const solo = gameParticipants[0];
    const soloWon = (solo.activity.rollTotal ?? 0) >= session.activityDc;
    updatedParticipants = updatedParticipants.map((p) =>
      p.id === solo.id ? { ...p, activity: { ...p.activity, passed: soloWon } } : p
    );
  } else if (shouldRecomputePlayGame && gameParticipants.length >= 2) {
    const maxScore = Math.max(...gameParticipants.map((p) => p.activity.rollTotal ?? -Infinity));
    updatedParticipants = updatedParticipants.map((p) => {
      if (p.isLookout || p.activity.activityId !== "playGame" || p.activity.rollTotal === null) {
        return p;
      }
      return {
        ...p,
        activity: {
          ...p.activity,
          passed: p.activity.rollTotal === maxScore,
        },
      };
    });
  }

  const nextSession: CampSession = {
    ...session,
    participants: updatedParticipants,
    updatedAt: now,
  };

  const awards = computeInspirationAwardsFromSession(nextSession);
  nextSession.awardedInspiration = awards;

  return { session: nextSession, awards };
}

/**
 * Purely computes the full list of Inspiration Die awards earned by participants in Phase 3.
 */
export function computeInspirationAwardsFromSession(session: CampSession): CampAwardRecord[] {
  const awards: CampAwardRecord[] = [];
  const participantByActorId = new Map(session.participants.map((p) => [p.actorId, p]));

  for (const p of session.participants) {
    if (p.isLookout || p.activity.passed !== true) continue;

    switch (p.activity.activityId) {
      case "play-music": {
        const ally = p.activity.targetAllyActorId
          ? participantByActorId.get(p.activity.targetAllyActorId)
          : null;
        if (ally && ally.actorId !== p.actorId && !ally.isLookout) {
          awards.push({
            actorId: ally.actorId,
            actorName: ally.name,
            variant: "normal",
            sourceParticipantId: p.id,
            activityId: "play-music",
          });
        }
        if (p.hasShowMustGoOn) {
          awards.push({
            actorId: p.actorId,
            actorName: p.name,
            variant: "blessed",
            sourceParticipantId: p.id,
            activityId: "play-music",
          });
        }
        break;
      }
      case "tell-story": {
        const ally = p.activity.targetAllyActorId
          ? participantByActorId.get(p.activity.targetAllyActorId)
          : null;
        if (ally && ally.actorId !== p.actorId && !ally.isLookout) {
          awards.push({
            actorId: ally.actorId,
            actorName: ally.name,
            variant: "normal",
            sourceParticipantId: p.id,
            activityId: "tell-story",
          });
        }
        break;
      }
      case "playGame":
        awards.push({
          actorId: p.actorId,
          actorName: p.name,
          variant: p.hasShowMustGoOn ? "blessed" : "normal",
          sourceParticipantId: p.id,
          activityId: "playGame",
        });
        break;
      case "relax-solitude":
        awards.push({
          actorId: p.actorId,
          actorName: p.name,
          variant: p.hasSolitude ? "blessed" : "normal",
          sourceParticipantId: p.id,
          activityId: "relax-solitude",
        });
        break;
      case "improvised":
        if (p.activity.improvisedGrantsInspiration) {
          awards.push({
            actorId: p.actorId,
            actorName: p.name,
            variant: "normal",
            sourceParticipantId: p.id,
            activityId: "improvised",
          });
        }
        break;
      default:
        break;
    }
  }

  return awards;
}

/**
 * Diffs previous vs next Inspiration Die awards to compute exact grants and revocations.
 */
export function diffAwardRecords(
  previousAwards: CampAwardRecord[],
  nextAwards: CampAwardRecord[]
): {
  toGrant: CampAwardRecord[];
  toRevoke: CampAwardRecord[];
} {
  const keyOf = (a: CampAwardRecord) => `${a.actorId}::${a.variant}`;
  const prevMap = new Map<string, CampAwardRecord>();
  const nextMap = new Map<string, CampAwardRecord>();

  for (const a of previousAwards) prevMap.set(keyOf(a), a);
  for (const a of nextAwards) nextMap.set(keyOf(a), a);

  const toGrant: CampAwardRecord[] = [];
  const toRevoke: CampAwardRecord[] = [];

  for (const [k, a] of nextMap.entries()) {
    if (!prevMap.has(k)) toGrant.push(a);
  }
  for (const [k, a] of prevMap.entries()) {
    if (!nextMap.has(k)) toRevoke.push(a);
  }

  return { toGrant, toRevoke };
}

/**
 * Resolves Night Perception advantage/disadvantage applying 5e advantage/disadvantage cancellation.
 */
export function resolveNightPerceptionModifiers(
  participant: CampParticipant,
  spells: CampSpellEntry[]
): { advantage: boolean; disadvantage: boolean } {
  const hasAdv = hasApprovedLookoutOrPerceptionAdvantage(
    spells,
    "perception",
    participant.actorId
  );
  const hasDis = Boolean(participant.lookoutFailed);
  if (hasAdv && hasDis) {
    return { advantage: false, disadvantage: false };
  }
  return { advantage: hasAdv, disadvantage: hasDis };
}

/**
 * Builds Night Perception roll requests for selected lookouts.
 */
export function buildNightPerceptionParticipants(
  session: CampSession,
  selectedParticipantIds: string[]
): SingleCheckParticipant[] {
  return session.participants
    .filter((p) => selectedParticipantIds.includes(p.id))
    .map((p) => {
      const mods = resolveNightPerceptionModifiers(p, session.spells);
      return {
        actorUuid: p.actorUuid,
        tokenId: p.tokenId,
        actorName: p.name,
        rollType: "skill",
        key: "prc",
        abilityOverride: "wis",
        advantage: mods.advantage,
        disadvantage: mods.disadvantage,
      };
    });
}

/**
 * Records a Night Watch incident (Ambush or False Alert) into the session log.
 */
export function recordNightEvent(
  session: CampSession,
  event: CampNightEvent,
  now = Date.now()
): CampSession {
  return {
    ...session,
    nightEvents: [...session.nightEvents, event],
    updatedAt: now,
  };
}

/**
 * Detects which preset spell IDs are present in the party's spellbooks.
 */
export function detectPartyPresetSpells(allPartySpellNames: string[]): string[] {
  const lowerNames = allPartySpellNames.map((n) => n.toLowerCase());
  const detected: string[] = [];

  for (const preset of CAMP_SPELL_PRESETS) {
    const presetLower = preset.name.toLowerCase();
    const shortName = presetLower.replace(/^mordenkainen's\s+|^leomund's\s+/, "");
    const found = lowerNames.some(
      (n) => n === presetLower || n.includes(presetLower) || n.includes(shortName)
    );
    if (found) detected.push(preset.id);
  }
  return detected;
}

/**
 * Toggles a preset spell entry in the session (GM can uncheck any entry; players toggle freely).
 */
export function togglePresetSpell(
  session: CampSession,
  presetId: string,
  addedByName: string,
  isGM: boolean,
  now = Date.now()
): CampSession {
  const preset = CAMP_SPELL_PRESETS.find((p) => p.id === presetId);
  if (!preset) return session;

  const existing = session.spells.find((s) => s.presetId === presetId);
  if (existing) {
    if (!isGM && existing.addedByName !== addedByName) {
      return session;
    }
    return {
      ...session,
      spells: session.spells.filter((s) => s.presetId !== presetId),
      updatedAt: now,
    };
  }

  const entry: CampSpellEntry = {
    id: `preset-${presetId}`,
    presetId: preset.id,
    name: preset.name,
    effectType: preset.effectType,
    addedByName,
    approved: true,
    phaseHint: preset.phaseHint,
  };

  return {
    ...session,
    spells: [...session.spells, entry],
    updatedAt: now,
  };
}

/**
 * Adds a creative spell or preparation entry; mechanical effects suggested by players require GM approval.
 */
export function addCreativeSpell(
  session: CampSession,
  params: {
    id: string;
    name: string;
    effectType: CampSpellEffectType;
    targetActorId?: string;
    addedByName: string;
    isGM: boolean;
    phaseHint: CampPhase;
  },
  now = Date.now()
): CampSession {
  const trimmedName = params.name.trim();
  if (!trimmedName) return session;

  const autoApproved = params.isGM || params.effectType === "narrative";
  const entry: CampSpellEntry = {
    id: params.id,
    name: trimmedName,
    effectType: params.effectType,
    targetActorId: params.targetActorId || undefined,
    addedByName: params.addedByName,
    approved: autoApproved,
    phaseHint: params.phaseHint,
  };

  return {
    ...session,
    spells: [...session.spells, entry],
    updatedAt: now,
  };
}

/**
 * Approves or rejects/removes a spell entry (GM action).
 */
export function approveOrRejectCreativeSpell(
  session: CampSession,
  spellEntryId: string,
  approve: boolean,
  now = Date.now()
): CampSession {
  if (!approve) {
    return {
      ...session,
      spells: session.spells.filter((s) => s.id !== spellEntryId),
      updatedAt: now,
    };
  }
  return {
    ...session,
    spells: session.spells.map((s) =>
      s.id === spellEntryId ? { ...s, approved: true } : s
    ),
    updatedAt: now,
  };
}

/**
 * Applies a player action to the session purely and returns the updated session.
 */
export function applyPlayerActionToSession(
  session: CampSession,
  action: CampPlayerAction,
  now = Date.now()
): CampSession {
  switch (action.type) {
    case "setMakingCampChoice":
      return {
        ...session,
        participants: session.participants.map((p) =>
          p.id === action.participantId
            ? {
                ...p,
                makingCamp: {
                  ...p.makingCamp,
                  rollType: action.rollType,
                  skillKey: action.skillKey,
                  ability: action.ability,
                  lacksCampingGear: action.lacksCampingGear,
                },
              }
            : p
        ),
        updatedAt: now,
      };
    case "setMakingCampReady":
      return {
        ...session,
        participants: session.participants.map((p) =>
          p.id === action.participantId
            ? { ...p, makingCamp: { ...p.makingCamp, ready: action.ready } }
            : p
        ),
        updatedAt: now,
      };
    case "setLookoutChoice":
      return {
        ...session,
        participants: session.participants.map((p) =>
          p.id === action.participantId
            ? {
                ...p,
                isLookout: action.isLookout,
                lookoutHasGearOrMagic: action.lookoutHasGearOrMagic,
              }
            : p
        ),
        updatedAt: now,
      };
    case "setLookoutReady":
      return {
        ...session,
        participants: session.participants.map((p) =>
          p.id === action.participantId ? { ...p, lookoutReady: action.ready } : p
        ),
        updatedAt: now,
      };
    case "setActivityChoice":
      return {
        ...session,
        participants: session.participants.map((p) =>
          p.id === action.participantId
            ? { ...p, activity: { ...p.activity, ...action.patch } }
            : p
        ),
        updatedAt: now,
      };
    case "setActivityReady":
      return {
        ...session,
        participants: session.participants.map((p) =>
          p.id === action.participantId ? { ...p, activity: { ...p.activity, ready: action.ready } } : p
        ),
        updatedAt: now,
      };
    case "togglePresetSpell":
      return togglePresetSpell(session, action.presetId, action.addedByName, action.isGM, now);
    case "addCreativeSpell":
      return addCreativeSpell(
        session,
        {
          id: action.spellId,
          name: action.name,
          effectType: action.effectType,
          targetActorId: action.targetActorId,
          addedByName: action.addedByName,
          isGM: action.isGM,
          phaseHint: action.phaseHint,
        },
        now
      );
  }
}

/**
 * Reverts the session to the previous phase, returning any Inspiration awards that must be revoked.
 */
export function revertToPreviousPhase(
  session: CampSession,
  now = Date.now()
): { session: CampSession; awardsToRevoke: CampAwardRecord[] } {
  if (session.phase === "night") {
    return {
      session: {
        ...session,
        phase: "activities",
        updatedAt: now,
      },
      awardsToRevoke: [],
    };
  }

  if (session.phase === "activities") {
    const awardsToRevoke = [...session.awardedInspiration];
    return {
      session: {
        ...session,
        phase: "lookout",
        awardedInspiration: [],
        participants: session.participants.map((p) => ({
          ...p,
          lookoutReady: false,
          lookoutRollTotal: null,
          lookoutPassed: null,
          lookoutFailed: false,
          lookoutAutoPassed: false,
          activity: {
            ...p.activity,
            ready: false,
            rollTotal: null,
            passed: null,
            bonusRollTotal: null,
          },
        })),
        updatedAt: now,
      },
      awardsToRevoke,
    };
  }

  if (session.phase === "lookout" && !session.makingCampSkipped) {
    return {
      session: {
        ...session,
        phase: "making-camp",
        participants: session.participants.map((p) => ({
          ...p,
          makingCamp: {
            ...p.makingCamp,
            ready: false,
            rollTotal: null,
            passed: null,
          },
          lookoutReady: false,
          lookoutRollTotal: null,
          lookoutPassed: null,
          lookoutFailed: false,
          lookoutAutoPassed: false,
        })),
        updatedAt: now,
      },
      awardsToRevoke: [],
    };
  }

  return { session, awardsToRevoke: [] };
}

/**
 * Manually toggles a participant's pass/fail outcome in the active phase and recalculates DCs or awards.
 */
export function toggleParticipantOutcomeManually(
  session: CampSession,
  phase: CampPhase,
  participantId: string,
  now = Date.now()
): {
  session: CampSession;
  awardsToGrant: CampAwardRecord[];
  awardsToRevoke: CampAwardRecord[];
} {
  if (phase === "making-camp") {
    const updatedParticipants = session.participants.map((p) =>
      p.id === participantId
        ? {
            ...p,
            makingCamp: {
              ...p.makingCamp,
              passed: p.makingCamp.passed === true ? false : true,
            },
          }
        : p
    );
    const rawFailures = updatedParticipants.filter((p) => p.makingCamp.passed === false).length;
    const autoSuccessCount = countApprovedSpellEffects(session.spells, "makingCampAutoSuccess");
    const activityDc = calculateActivityDcFromFailures(rawFailures, autoSuccessCount);
    return {
      session: { ...session, participants: updatedParticipants, activityDc, updatedAt: now },
      awardsToGrant: [],
      awardsToRevoke: [],
    };
  }

  if (phase === "lookout") {
    const updatedParticipants = session.participants.map((p) => {
      if (p.id !== participantId || !p.isLookout) return p;
      const nextPassed = p.lookoutPassed === true ? false : true;
      return {
        ...p,
        lookoutPassed: nextPassed,
        lookoutFailed: !nextPassed,
      };
    });
    return {
      session: { ...session, participants: updatedParticipants, updatedAt: now },
      awardsToGrant: [],
      awardsToRevoke: [],
    };
  }

  if (phase === "activities") {
    const previousAwards = [...session.awardedInspiration];
    const updatedParticipants = session.participants.map((p) => {
      if (p.id !== participantId || p.isLookout) return p;
      const nextPassed = p.activity.passed === true ? false : true;
      return {
        ...p,
        activity: {
          ...p.activity,
          passed: nextPassed,
        },
      };
    });
    const draft: CampSession = { ...session, participants: updatedParticipants, updatedAt: now };
    const nextAwards = computeInspirationAwardsFromSession(draft);
    draft.awardedInspiration = nextAwards;
    const { toGrant, toRevoke } = diffAwardRecords(previousAwards, nextAwards);
    return { session: draft, awardsToGrant: toGrant, awardsToRevoke: toRevoke };
  }

  return { session, awardsToGrant: [], awardsToRevoke: [] };
}

/**
 * Clears a single participant's roll result so the GM can re-roll only that character.
 */
export function resetParticipantRoll(
  session: CampSession,
  phase: CampPhase,
  participantId: string,
  now = Date.now()
): {
  session: CampSession;
  awardsToGrant: CampAwardRecord[];
  awardsToRevoke: CampAwardRecord[];
} {
  if (phase === "making-camp") {
    return {
      session: {
        ...session,
        participants: session.participants.map((p) =>
          p.id === participantId
            ? { ...p, makingCamp: { ...p.makingCamp, ready: false, rollTotal: null, passed: null } }
            : p
        ),
        updatedAt: now,
      },
      awardsToGrant: [],
      awardsToRevoke: [],
    };
  }

  if (phase === "lookout") {
    return {
      session: {
        ...session,
        participants: session.participants.map((p) =>
          p.id === participantId
            ? {
                ...p,
                lookoutReady: false,
                lookoutRollTotal: null,
                lookoutPassed: null,
                lookoutFailed: false,
                lookoutAutoPassed: false,
              }
            : p
        ),
        updatedAt: now,
      },
      awardsToGrant: [],
      awardsToRevoke: [],
    };
  }

  if (phase === "activities") {
    const previousAwards = [...session.awardedInspiration];
    const updatedParticipants = session.participants.map((p) =>
      p.id === participantId
        ? {
            ...p,
            activity: {
              ...p.activity,
              ready: false,
              rollTotal: null,
              passed: null,
              bonusRollTotal: null,
            },
          }
        : p
    );
    const draft: CampSession = { ...session, participants: updatedParticipants, updatedAt: now };
    const nextAwards = computeInspirationAwardsFromSession(draft);
    draft.awardedInspiration = nextAwards;
    const { toGrant, toRevoke } = diffAwardRecords(previousAwards, nextAwards);
    return { session: draft, awardsToGrant: toGrant, awardsToRevoke: toRevoke };
  }

  return { session, awardsToGrant: [], awardsToRevoke: [] };
}

/**
 * Adds a participant to an ongoing session if not already present.
 */
export function addParticipantToSession(
  session: CampSession,
  participant: CampParticipant,
  now = Date.now()
): CampSession {
  if (session.participants.some((p) => p.actorId === participant.actorId)) {
    return session;
  }
  return {
    ...session,
    participants: [...session.participants, participant],
    updatedAt: now,
  };
}

/**
 * Removes a participant from an ongoing session and cleans up stale ally targets/awards.
 */
export function removeParticipantFromSession(
  session: CampSession,
  participantId: string,
  now = Date.now()
): { session: CampSession; awardsToRevoke: CampAwardRecord[] } {
  const previousAwards = [...session.awardedInspiration];
  const remaining = session.participants
    .filter((p) => p.id !== participantId)
    .map((p) =>
      p.activity.targetAllyActorId === participantId
        ? { ...p, activity: { ...p.activity, targetAllyActorId: undefined } }
        : p
    );
  const draft: CampSession = { ...session, participants: remaining, updatedAt: now };
  const nextAwards = computeInspirationAwardsFromSession(draft);
  draft.awardedInspiration = nextAwards;
  const { toRevoke } = diffAwardRecords(previousAwards, nextAwards);
  return { session: draft, awardsToRevoke: toRevoke };
}

/**
 * Formats a concise human-readable PT-BR label for a roll check (keeping D&D 5e terms in English).
 */
export function formatActivityRollLabel(spec: SingleCheckParticipant): string {
  const ability = ABILITY_LABELS[spec.abilityOverride ?? "wis"];
  if (spec.rollType === "skill") {
    return `${ability} (${spec.key.toUpperCase()})`;
  }
  if (spec.rollType === "tool") {
    return `${ability} (Tool)`;
  }
  return `${ability} Check`;
}

/**
 * Builds the chat card HTML summarizing the Making Camp phase (Anti-Box-in-Box P-011).
 */
export function buildMakingCampCardHtml(session: CampSession): string {
  const rawFailures = session.participants.filter((p) => p.makingCamp.passed === false).length;
  const autoSuccessCount = countApprovedSpellEffects(session.spells, "makingCampAutoSuccess");
  const netFailures = Math.max(0, rawFailures - autoSuccessCount);
  const badgeClass =
    session.activityDc <= 5 ? "is-success" : session.activityDc <= 10 ? "is-warning" : "is-failure";

  const rows = session.participants
    .map((p) => {
      const pass = p.makingCamp.passed === true;
      const badge = pass ? "is-success" : "is-failure";
      const statusText = pass
        ? UI_TEXT.statusRolledPass(p.makingCamp.rollTotal ?? 0)
        : UI_TEXT.statusRolledFail(p.makingCamp.rollTotal ?? 0);
      return `<li class="et-camp-chat-row">
        <span><strong>${escapeHtml(p.name)}</strong> (${escapeHtml(p.makingCamp.skillKey.toUpperCase())} / ${escapeHtml(ABILITY_LABELS[p.makingCamp.ability])})</span>
        <span class="et-camp-chat-badge ${badge}">${escapeHtml(statusText)}</span>
      </li>`;
    })
    .join("");

  return `
    <div class="et-camping-chat-card">
      <div class="et-card-header">
        <h3 class="et-card-title"><i class="fa-solid fa-campground"></i> ${escapeHtml(UI_TEXT.chatMakingCampTitle)}</h3>
        <span class="et-camp-chat-badge ${badgeClass}">${escapeHtml(UI_TEXT.activityDcBadgeLabel(session.activityDc))}</span>
      </div>
      <div class="et-card-roll-result">${escapeHtml(UI_TEXT.chatMakingCampResultSummary(netFailures, session.activityDc, Math.min(rawFailures, autoSuccessCount)))}</div>
      <div class="et-card-body">
        <ul class="et-camp-chat-list">${rows}</ul>
      </div>
      <div class="et-card-footer">${escapeHtml(session.campaignName)} · ${escapeHtml(UI_TEXT.makingCampDcBadgeLabel(session.makingCampDc))}</div>
    </div>
  `;
}

/**
 * Builds the chat card HTML summarizing the Lookout phase.
 */
export function buildLookoutCardHtml(session: CampSession): string {
  const lookouts = getLookoutParticipants(session);
  const rows = lookouts
    .map((p) => {
      if (p.lookoutAutoPassed) {
        return `<li class="et-camp-chat-row">
          <div>
            <strong>${escapeHtml(p.name)}</strong>
            <span class="et-camp-chat-detail">${escapeHtml(UI_TEXT.chatLookoutAutoDetail)}</span>
          </div>
          <span class="et-camp-chat-badge is-success">${escapeHtml(UI_TEXT.statusAutoPass)}</span>
        </li>`;
      }
      const pass = p.lookoutPassed === true;
      const detail = pass ? UI_TEXT.chatLookoutSuccessDetail : UI_TEXT.chatLookoutFailureDetail;
      const badge = pass ? "is-success" : "is-failure";
      const statusText = pass
        ? UI_TEXT.statusRolledPass(p.lookoutRollTotal ?? 0)
        : UI_TEXT.statusRolledFail(p.lookoutRollTotal ?? 0);
      return `<li class="et-camp-chat-row">
        <div>
          <strong>${escapeHtml(p.name)}</strong>
          <span class="et-camp-chat-detail">${escapeHtml(detail)}</span>
        </div>
        <span class="et-camp-chat-badge ${badge}">${escapeHtml(statusText)}</span>
      </li>`;
    })
    .join("");

  return `
    <div class="et-camping-chat-card">
      <div class="et-card-header">
        <h3 class="et-card-title"><i class="fa-solid fa-eye"></i> ${escapeHtml(UI_TEXT.chatLookoutTitle)}</h3>
        <span class="et-camp-chat-badge">${escapeHtml(UI_TEXT.dcBadgeLabel(session.activityDc))}</span>
      </div>
      <div class="et-card-body">
        <ul class="et-camp-chat-list">${rows}</ul>
      </div>
      <div class="et-card-footer">${escapeHtml(session.campaignName)}</div>
    </div>
  `;
}

/**
 * Builds the chat card HTML summarizing Camp Activities, 1d4+1 rolls, and Inspiration awards.
 */
export function buildActivitiesCardHtml(
  session: CampSession,
  awards: CampAwardRecord[]
): string {
  const actors = getNonLookoutParticipants(session);
  const rows = actors
    .map((p) => {
      const def = CAMP_ACTIVITY_DEFINITIONS.find((d) => d.id === p.activity.activityId);
      const actTitle = def?.title ?? p.activity.activityId;
      const pass = p.activity.passed === true;
      const badge = pass ? "is-success" : "is-failure";
      const statusText = pass
        ? UI_TEXT.statusRolledPass(p.activity.rollTotal ?? 0)
        : UI_TEXT.statusRolledFail(p.activity.rollTotal ?? 0);

      let extraLine = "";
      if (p.activity.activityId === "improvised" && p.activity.improvisedDescription) {
        extraLine = p.activity.improvisedDescription;
      } else if (pass && p.activity.subOption) {
        const subLabel =
          COOK_SUB_OPTIONS.find((s) => s.value === p.activity.subOption)?.label ??
          BREW_SUB_OPTIONS.find((s) => s.value === p.activity.subOption)?.label ??
          "";
        extraLine =
          p.activity.bonusRollTotal !== null && p.activity.bonusRollTotal !== undefined
            ? `${subLabel} → ${UI_TEXT.chatBonusRollLine("Resultado", p.activity.bonusRollTotal)}`
            : subLabel;
      }

      const participantAwards = awards.filter((a) => a.sourceParticipantId === p.id);
      const awardHtml = participantAwards
        .map(
          (a) =>
            `<span class="et-camp-chat-detail et-camp-chat-award ${a.variant === "blessed" ? "is-blessed" : ""}">✦ ${escapeHtml(UI_TEXT.chatInspirationAwarded(a.actorName, a.variant === "blessed"))}</span>`
        )
        .join("");

      return `<li class="et-camp-chat-row">
        <div>
          <strong>${escapeHtml(p.name)}</strong> — ${escapeHtml(actTitle)}
          ${extraLine ? `<span class="et-camp-chat-detail">${escapeHtml(extraLine)}</span>` : ""}
          ${awardHtml}
        </div>
        <span class="et-camp-chat-badge ${badge}">${escapeHtml(statusText)}</span>
      </li>`;
    })
    .join("");

  return `
    <div class="et-camping-chat-card">
      <div class="et-card-header">
        <h3 class="et-card-title"><i class="fa-solid fa-campfire"></i> ${escapeHtml(UI_TEXT.chatActivitiesTitle)}</h3>
        <span class="et-camp-chat-badge">${escapeHtml(UI_TEXT.dcBadgeLabel(session.activityDc))}</span>
      </div>
      <div class="et-card-body">
        <ul class="et-camp-chat-list">${rows}</ul>
      </div>
      <div class="et-card-footer">${escapeHtml(session.campaignName)}</div>
    </div>
  `;
}

/**
 * Builds the chat card HTML for a Night Watch event (Ambush or False Alert).
 */
export function buildNightEventCardHtml(event: CampNightEvent, session: CampSession): string {
  const isAmbush = event.kind === "ambush";
  const title = isAmbush ? UI_TEXT.chatAmbushTitle : UI_TEXT.chatFalseAlertTitle;
  const summary = isAmbush
    ? event.overallPassed
      ? UI_TEXT.chatAmbushSuccess
      : UI_TEXT.chatAmbushFailure
    : event.overallPassed
      ? UI_TEXT.chatFalseAlertSuccess
      : UI_TEXT.chatFalseAlertFailure;

  const badgeClass = event.overallPassed ? "is-success" : isAmbush ? "is-ambush" : "is-warning";

  const rows = event.results
    .map((r) => {
      const badge = r.passed ? "is-success" : "is-failure";
      const label = r.passed
        ? UI_TEXT.statusRolledPass(r.total)
        : UI_TEXT.statusRolledFail(r.total);
      return `<li class="et-camp-chat-row">
        <span><strong>${escapeHtml(r.name)}</strong></span>
        <span class="et-camp-chat-badge ${badge}">${escapeHtml(label)}</span>
      </li>`;
    })
    .join("");

  return `
    <div class="et-camping-chat-card">
      <div class="et-card-header">
        <h3 class="et-card-title"><i class="fa-solid ${isAmbush ? "fa-skull" : "fa-moon"}"></i> ${escapeHtml(title)}</h3>
        <span class="et-camp-chat-badge ${badgeClass}">${escapeHtml(UI_TEXT.dcBadgeLabel(event.dc))}</span>
      </div>
      <div class="et-card-roll-result">${escapeHtml(summary)}</div>
      <div class="et-card-body">
        <ul class="et-camp-chat-list">${rows}</ul>
      </div>
      <div class="et-card-footer">${escapeHtml(session.campaignName)}</div>
    </div>
  `;
}

/**
 * Builds the dawn summary chat card when the GM closes the camp.
 */
export function buildCampSummaryCardHtml(
  session: CampSession,
  appliedLongRest: boolean
): string {
  const awardsList =
    session.awardedInspiration.length > 0
      ? session.awardedInspiration
          .map(
            (a) =>
              `<li class="et-camp-chat-row">
                <span class="et-camp-chat-award ${a.variant === "blessed" ? "is-blessed" : ""}">✦ ${escapeHtml(UI_TEXT.chatInspirationAwarded(a.actorName, a.variant === "blessed"))}</span>
                <span class="et-camp-chat-badge is-success">${escapeHtml(a.variant === "blessed" ? UI_TEXT.chatAwardBadgeBlessed : UI_TEXT.chatAwardBadgeNormal)}</span>
              </li>`
          )
          .join("")
      : `<li class="et-camp-chat-row is-empty"><span>Nenhuma inspiração de descanso concedida nesta noite.</span></li>`;

  const approvedSpells = session.spells
    .filter((s) => s.approved)
    .map((s) => escapeHtml(s.name))
    .join(", ");

  return `
    <div class="et-camping-chat-card">
      <div class="et-card-header">
        <h3 class="et-card-title"><i class="fa-solid fa-sun"></i> ${escapeHtml(UI_TEXT.chatSummaryTitle)}</h3>
        <span class="et-camp-chat-badge is-success">${escapeHtml(UI_TEXT.dcBadgeLabel(session.activityDc))}</span>
      </div>
      <div class="et-card-body">
        <p><strong>${escapeHtml(session.campaignName)}</strong> · ${escapeHtml(UI_TEXT.chatSummaryStats(session.participants.length, session.nightEvents.length))}.</p>
        ${approvedSpells ? `<p><strong>Magias usadas:</strong> ${approvedSpells}</p>` : ""}
        <ul class="et-camp-chat-list">${awardsList}</ul>
        ${appliedLongRest ? `<div class="et-card-roll-result">${escapeHtml(UI_TEXT.chatLongRestApplied)}</div>` : ""}
      </div>
      <div class="et-card-footer">${escapeHtml(UI_TEXT.moduleBrand)}</div>
    </div>
  `;
}

/**
 * Computes the lowest Stealth roll total among an enemy ambush group (weakest link sets the DC).
 */
export function resolveLowestStealthTotal(results: SingleCheckResult[]): number | null {
  const valid = results
    .map((r) => Number(r.total))
    .filter((n) => Number.isFinite(n));
  if (valid.length === 0) return null;
  return Math.min(...valid);
}
