/**
 * Pure resolution, payload-building, and result-extraction logic for unified d20 roll dispatching.
 * Decoupled from Foundry runtime globals (P-003).
 */

export type ConfiguredRollEngine = "mtb" | "rer" | "native";

export type FoundryRollMode = "publicroll" | "gmroll" | "blindroll" | "selfroll";

export type MonksRollMode = "roll" | "gmroll" | "blindroll" | "selfroll";

export interface RollEngineAvailability {
  midiActive: boolean;
  mtbAvailable: boolean;
  rerAvailable: boolean;
}

export interface ResolvedRollEngine {
  configured: ConfiguredRollEngine;
  active: ConfiguredRollEngine;
  fallbackUsed: boolean;
}

export interface ContestedSkillRequest {
  attackerActorUuid: string;
  attackerTokenId: string;
  attackerSkill: string;
  attackerAdvantage?: boolean;
  attackerDisadvantage?: boolean;
  defenderActorUuid: string;
  defenderTokenId: string;
  defenderSkill: string;
  defenderAdvantage?: boolean;
  defenderDisadvantage?: boolean;
  rollMode: FoundryRollMode | string;
  flavor?: string;
}

export interface ContestedRollOutcome {
  attackerTotal: number;
  defenderTotal: number;
  engine: ConfiguredRollEngine;
  cancelled?: boolean;
}

export type SingleCheckKind = "ability" | "skill";

export interface SingleCheckRequest {
  actorUuid: string;
  tokenId: string;
  kind: SingleCheckKind;
  key: string;
  dc?: number;
  advantage?: boolean;
  disadvantage?: boolean;
  rollMode: FoundryRollMode | string;
  flavor?: string;
}

export interface SingleCheckOutcome {
  total: number;
  engine: ConfiguredRollEngine;
  cancelled?: boolean;
}

export interface MonksSingleRollPayload {
  tokens: Array<{
    id: string;
    advantage?: boolean;
    disadvantage?: boolean;
  }>;
  options: {
    request: Array<{ type: SingleCheckKind; key: string }>;
    dc?: number;
    showdc: boolean;
    silent: true;
    fastForward: false;
    rollMode: MonksRollMode;
    flavor?: string;
  };
}

export interface EpicRollsSinglePayload {
  actors: string[];
  type: string;
  options: {
    formula: string;
    DC: number;
    showDC: boolean;
    blindRoll: boolean;
    autoColor: boolean;
    showRollResults: boolean;
    noMessage: boolean;
    rollSettings: Array<{
      uuid: string;
      advantage?: boolean;
      disadvantage?: boolean;
    }>;
  };
}

export interface MonksContestedEntryRequest {
  token: string;
  request: string;
  advantage?: boolean;
  disadvantage?: boolean;
}

export interface MonksContestedPayload {
  request0: MonksContestedEntryRequest;
  request1: MonksContestedEntryRequest;
  options: {
    silent: true;
    fastForward: false;
    rollMode: MonksRollMode;
    flavor?: string;
  };
}

export interface EpicRollsContestedPayload {
  actors: string[];
  contestants: string[];
  type: string;
  contest: string;
  options: {
    formula: string;
    DC: number;
    showDC: boolean;
    blindRoll: boolean;
    autoColor: boolean;
    showRollResults: boolean;
    noMessage: boolean;
    rollSettings: Array<{
      uuid: string;
      advantage?: boolean;
      disadvantage?: boolean;
    }>;
  };
}

/**
 * Resolves the target roll engine from Midi-QoL configuration and module availability,
 * falling back cleanly to native D&D 5e rolling when an external module is unavailable.
 */
export function resolveConfiguredRollEngine(
  midiConfig: Record<string, any> | null | undefined,
  availability: RollEngineAvailability
): ResolvedRollEngine {
  if (!availability.midiActive || !midiConfig) {
    return { configured: "native", active: "native", fallbackUsed: false };
  }

  const rawSetting = String(midiConfig.playerRollSaves ?? "").trim().toLowerCase();

  if (rawSetting === "mtb") {
    if (availability.mtbAvailable) {
      return { configured: "mtb", active: "mtb", fallbackUsed: false };
    }
    return { configured: "mtb", active: "native", fallbackUsed: true };
  }

  if (rawSetting === "rer") {
    if (availability.rerAvailable) {
      return { configured: "rer", active: "rer", fallbackUsed: false };
    }
    return { configured: "rer", active: "native", fallbackUsed: true };
  }

  return { configured: "native", active: "native", fallbackUsed: false };
}

/**
 * Maps Foundry chat roll modes into Monk's Token Bar compatible rollMode tokens.
 */
export function mapFoundryRollModeToMonks(rollMode: string | undefined): MonksRollMode {
  switch (rollMode) {
    case "gmroll":
    case "blindroll":
    case "selfroll":
      return rollMode;
    case "publicroll":
    case "roll":
    default:
      return "roll";
  }
}

/**
 * Returns true when the selected roll visibility should hide totals from regular players.
 */
export function isBlindOrPrivateRollMode(rollMode: string | undefined): boolean {
  return rollMode === "blindroll" || rollMode === "gmroll";
}

/**
 * Builds the parameter bundle expected by MonksTokenBar.requestContestedRoll.
 */
export function buildMonksContestedPayload(req: ContestedSkillRequest): MonksContestedPayload {
  return {
    request0: {
      token: req.attackerTokenId,
      request: `skill:${req.attackerSkill}`,
      advantage: Boolean(req.attackerAdvantage),
      disadvantage: Boolean(req.attackerDisadvantage),
    },
    request1: {
      token: req.defenderTokenId,
      request: `skill:${req.defenderSkill}`,
      advantage: Boolean(req.defenderAdvantage),
      disadvantage: Boolean(req.defenderDisadvantage),
    },
    options: {
      silent: true,
      fastForward: false,
      rollMode: mapFoundryRollModeToMonks(req.rollMode),
      flavor: req.flavor,
    },
  };
}

/**
 * Builds the parameter payload expected by EpicRolls5e.requestRoll for contested checks.
 */
export function buildEpicRollsContestedPayload(
  req: ContestedSkillRequest
): EpicRollsContestedPayload {
  const rollSettings: Array<{ uuid: string; advantage?: boolean; disadvantage?: boolean }> = [
    {
      uuid: req.attackerActorUuid,
      advantage: req.attackerAdvantage,
      disadvantage: req.attackerDisadvantage,
    },
    {
      uuid: req.defenderActorUuid,
      advantage: req.defenderAdvantage,
      disadvantage: req.defenderDisadvantage,
    },
  ];

  return {
    actors: [req.attackerActorUuid],
    contestants: [req.defenderActorUuid],
    type: `skill.${req.attackerSkill}`,
    contest: `skill.${req.defenderSkill}`,
    options: {
      formula: "",
      DC: 0,
      showDC: false,
      blindRoll: isBlindOrPrivateRollMode(req.rollMode),
      autoColor: true,
      showRollResults: true,
      noMessage: false,
      rollSettings,
    },
  };
}

function matchesMonksTokenEntry(entry: any, tokenId: string): boolean {
  if (!entry || !tokenId) return false;
  if (entry.id === tokenId) return true;
  if (typeof entry.uuid === "string" && entry.uuid.endsWith(`.${tokenId}`)) return true;
  return false;
}

/**
 * Extracts numeric totals for attacker and defender from a Monk's Token Bar callback tokenresults array.
 */
export function extractMonksContestedTotals(
  tokenResults: any[] | null | undefined,
  attackerTokenId: string,
  defenderTokenId: string
): { attackerTotal: number; defenderTotal: number } | null {
  if (!Array.isArray(tokenResults)) return null;

  const attEntry = tokenResults.find((entry) => matchesMonksTokenEntry(entry, attackerTokenId));
  const defEntry = tokenResults.find((entry) => matchesMonksTokenEntry(entry, defenderTokenId));

  const attTotal = attEntry?.roll?.total;
  const defTotal = defEntry?.roll?.total;

  if (typeof attTotal !== "number" || Number.isNaN(attTotal)) return null;
  if (typeof defTotal !== "number" || Number.isNaN(defTotal)) return null;

  return {
    attackerTotal: attTotal,
    defenderTotal: defTotal,
  };
}

/**
 * Extracts numeric totals for attacker and defender from an Epic Rolls 5e results array.
 */
export function extractEpicRollsContestedTotals(
  results: any[] | null | undefined,
  attackerActorUuid: string,
  defenderActorUuid: string
): { attackerTotal: number; defenderTotal: number } | null {
  if (!Array.isArray(results)) return null;

  const attRes = results.find((r: any) => r?.actor?.uuid === attackerActorUuid);
  const defRes = results.find((r: any) => r?.actor?.uuid === defenderActorUuid);

  if (!attRes || !defRes) return null;

  const attTotal = Number(attRes.value ?? attRes.roll?.total);
  const defTotal = Number(defRes.value ?? defRes.roll?.total);

  if (Number.isNaN(attTotal) || Number.isNaN(defTotal)) return null;

  return {
    attackerTotal: attTotal,
    defenderTotal: defTotal,
  };
}

/**
 * Extracts a numeric total from a D&D 5e v3/v4/v5 actor.rollSkill return value (Roll or Roll[]).
 */
export function extractSkillRollTotal(rollResult: any): number {
  const firstRoll = Array.isArray(rollResult) ? rollResult[0] : rollResult;
  const total = Number(firstRoll?.total);
  return Number.isNaN(total) ? 0 : total;
}

/**
 * Builds the parameter bundle expected by MonksTokenBar.requestRoll for a single ability or skill check.
 */
export function buildMonksSingleCheckPayload(req: SingleCheckRequest): MonksSingleRollPayload {
  const hasDc = typeof req.dc === "number" && Number.isFinite(req.dc) && req.dc > 0;
  return {
    tokens: [
      {
        id: req.tokenId,
        advantage: Boolean(req.advantage),
        disadvantage: Boolean(req.disadvantage),
      },
    ],
    options: {
      request: [{ type: req.kind, key: req.key }],
      ...(hasDc ? { dc: req.dc } : {}),
      showdc: hasDc,
      silent: true,
      fastForward: false,
      rollMode: mapFoundryRollModeToMonks(req.rollMode),
      flavor: req.flavor,
    },
  };
}

/**
 * Builds the parameter payload expected by EpicRolls5e.requestRoll for a single ability or skill check.
 */
export function buildEpicRollsSingleCheckPayload(req: SingleCheckRequest): EpicRollsSinglePayload {
  const hasDc = typeof req.dc === "number" && Number.isFinite(req.dc) && req.dc > 0;
  return {
    actors: [req.actorUuid],
    type: `${req.kind}.${req.key}`,
    options: {
      formula: "",
      DC: hasDc ? Number(req.dc) : 0,
      showDC: hasDc,
      blindRoll: isBlindOrPrivateRollMode(req.rollMode),
      autoColor: true,
      showRollResults: true,
      noMessage: false,
      rollSettings: [
        {
          uuid: req.actorUuid,
          advantage: req.advantage,
          disadvantage: req.disadvantage,
        },
      ],
    },
  };
}

/**
 * Extracts a single token's numeric total from a Monk's Token Bar callback tokenresults array.
 */
export function extractMonksSingleTotal(
  tokenResults: any[] | null | undefined,
  tokenId: string
): number | null {
  if (!Array.isArray(tokenResults) || tokenResults.length === 0) return null;
  const entry = tokenResults.find((item) => matchesMonksTokenEntry(item, tokenId)) ?? tokenResults[0];
  const total = entry?.roll?.total;
  return typeof total === "number" && !Number.isNaN(total) ? total : null;
}

/**
 * Extracts a single actor's numeric total from an Epic Rolls 5e results array.
 */
export function extractEpicRollsSingleTotal(
  results: any[] | null | undefined,
  actorUuid: string
): number | null {
  if (!Array.isArray(results) || results.length === 0) return null;
  const match = results.find((r: any) => r?.actor?.uuid === actorUuid) ?? results[0];
  if (!match) return null;
  const total = Number(match.value ?? match.roll?.total);
  return Number.isNaN(total) ? null : total;
}
