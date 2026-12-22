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

export type CheckRollType = "skill" | "ability" | "save" | "tool";

export type Dnd5eAbilityKey = "str" | "dex" | "con" | "int" | "wis" | "cha";

export interface SingleCheckParticipant {
  actorUuid: string;
  tokenId: string;
  actorName?: string;
  rollType: CheckRollType;
  key: string;
  abilityOverride?: Dnd5eAbilityKey;
  advantage?: boolean;
  disadvantage?: boolean;
  toolSlug?: string;
}

export interface GroupCheckRollRequest {
  participants: SingleCheckParticipant[];
  dc?: number;
  showDc?: boolean;
  fastForward?: boolean;
  rollMode: FoundryRollMode | string;
  flavor?: string;
}

export interface SingleCheckResult {
  actorUuid: string;
  tokenId: string;
  total: number;
  passed: boolean;
  cancelled?: boolean;
}

export interface GroupCheckRollOutcome {
  results: SingleCheckResult[];
  engine: ConfiguredRollEngine;
  cancelled?: boolean;
}

export interface MonksGroupTokenEntry {
  token: string;
  advantage: boolean;
  disadvantage: boolean;
}

export interface MonksGroupPayload {
  tokens: MonksGroupTokenEntry[];
  options: {
    request: string;
    dc?: number;
    showdc: boolean;
    silent: true;
    fastForward: boolean;
    rollMode: MonksRollMode;
    flavor?: string;
  };
}

export interface EpicRollsGroupPayload {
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
  return rollMode === "blindroll" || rollMode === "gmroll" || rollMode === "selfroll";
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
 * Evaluates a numeric roll total against an optional numeric DC.
 */
export function evaluateRollAgainstDc(total: number, dc?: number): boolean {
  if (typeof dc !== "number" || Number.isNaN(dc) || dc <= 0) return true;
  return total >= dc;
}

/**
 * Builds the Monk's Token Bar request string for a single or group check.
 */
export function buildMonksCheckRequestString(
  rollType: CheckRollType,
  key: string,
  toolSlug?: string
): string {
  switch (rollType) {
    case "skill":
      return `skill:${key}`;
    case "ability":
      return `ability:${key}`;
    case "save":
      return `save:${key}`;
    case "tool":
      return `tool:${toolSlug || key}`;
  }
}

/**
 * Maps a CheckRollType to the prefix expected by Epic Rolls 5e.
 */
export function buildEpicRollsCheckTypeString(rollType: CheckRollType, key: string): string {
  const prefix = rollType === "ability" ? "check" : rollType;
  return `${prefix}.${key}`;
}

/**
 * Partitions participants into homogeneous batches that share the same check type and key.
 */
export function groupParticipantsByCheck(
  participants: SingleCheckParticipant[]
): SingleCheckParticipant[][] {
  const batches = new Map<string, SingleCheckParticipant[]>();
  for (const participant of participants) {
    const batchKey = `${participant.rollType}::${participant.key}::${participant.toolSlug ?? ""}`;
    const list = batches.get(batchKey);
    if (list) {
      list.push(participant);
    } else {
      batches.set(batchKey, [participant]);
    }
  }
  return Array.from(batches.values());
}

/**
 * Builds the parameter bundle expected by MonksTokenBar.requestRoll for a homogeneous batch.
 */
export function buildMonksGroupPayload(
  batch: SingleCheckParticipant[],
  req: GroupCheckRollRequest
): MonksGroupPayload {
  const first = batch[0];
  const request = first
    ? buildMonksCheckRequestString(first.rollType, first.key, first.toolSlug)
    : "ability:wis";

  return {
    tokens: batch.map((p) => ({
      token: p.tokenId || p.actorUuid.replace(/^Actor\./, ""),
      advantage: Boolean(p.advantage),
      disadvantage: Boolean(p.disadvantage),
    })),
    options: {
      request,
      ...(typeof req.dc === "number" && req.dc > 0 ? { dc: req.dc } : {}),
      showdc: Boolean(req.showDc),
      silent: true,
      fastForward: Boolean(req.fastForward),
      rollMode: mapFoundryRollModeToMonks(req.rollMode),
      flavor: req.flavor,
    },
  };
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
 * Builds the parameter payload expected by EpicRolls5e.requestRoll for a homogeneous batch.
 */
export function buildEpicRollsGroupPayload(
  batch: SingleCheckParticipant[],
  req: GroupCheckRollRequest
): EpicRollsGroupPayload {
  const first = batch[0];
  const type = first ? buildEpicRollsCheckTypeString(first.rollType, first.key) : "check.wis";

  return {
    actors: batch.map((p) => p.actorUuid),
    type,
    options: {
      formula: "",
      DC: typeof req.dc === "number" ? req.dc : 0,
      showDC: Boolean(req.showDc),
      blindRoll: isBlindOrPrivateRollMode(req.rollMode),
      autoColor: true,
      showRollResults: true,
      noMessage: false,
      rollSettings: batch.map((p) => ({
        uuid: p.actorUuid,
        advantage: Boolean(p.advantage),
        disadvantage: Boolean(p.disadvantage),
      })),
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
 * Extracts per-participant totals and pass status from Monk's Token Bar tokenresults.
 */
export function extractMonksGroupResults(
  tokenResults: any[] | null | undefined,
  batch: SingleCheckParticipant[],
  dc?: number
): SingleCheckResult[] | null {
  if (!Array.isArray(tokenResults)) return null;

  const extracted: SingleCheckResult[] = [];
  for (const participant of batch) {
    const actorShortId = participant.actorUuid.replace(/^Actor\./, "");
    const entry =
      (participant.tokenId
        ? tokenResults.find((item) => matchesMonksTokenEntry(item, participant.tokenId))
        : undefined) ??
      tokenResults.find(
        (item) =>
          item?.actor?.id === actorShortId ||
          item?.actor?.uuid === participant.actorUuid
      );
    const total = entry?.roll?.total;
    if (typeof total !== "number" || Number.isNaN(total)) {
      return null;
    }
    extracted.push({
      actorUuid: participant.actorUuid,
      tokenId: participant.tokenId,
      total,
      passed: evaluateRollAgainstDc(total, dc),
    });
  }
  return extracted;
}

/**
 * Extracts per-participant totals and pass status from Epic Rolls 5e results.
 */
export function extractEpicRollsGroupResults(
  results: any[] | null | undefined,
  batch: SingleCheckParticipant[],
  dc?: number
): SingleCheckResult[] | null {
  if (!Array.isArray(results)) return null;

  const extracted: SingleCheckResult[] = [];
  for (const participant of batch) {
    const res = results.find((r: any) => r?.actor?.uuid === participant.actorUuid);
    if (!res) return null;
    const total = Number(res.value ?? res.roll?.total);
    if (Number.isNaN(total)) return null;
    extracted.push({
      actorUuid: participant.actorUuid,
      tokenId: participant.tokenId,
      total,
      passed: evaluateRollAgainstDc(total, dc),
    });
  }
  return extracted;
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
