import { MODULE_ID, MODULE_TITLE } from "../../constants";
import {
  ABILITY_OVERRIDE_TTL_MS,
  CONTESTED_ROLL_TIMEOUT_MS,
  GROUP_ROLL_TIMEOUT_MS,
  MIDI_QOL_CONFIG_SETTING,
  MIDI_QOL_MODULE_ID,
  SOCKET_ACTION_ABILITY_OVERRIDE,
  SOCKET_ACTION_MTB_CONTESTED_REQUEST,
  SOCKET_ACTION_MTB_CONTESTED_RESULT,
  SOCKET_ACTION_MTB_GROUP_REQUEST,
  SOCKET_ACTION_MTB_GROUP_RESULT,
  SOCKET_ACTION_MTB_SINGLE_REQUEST,
  SOCKET_ACTION_MTB_SINGLE_RESULT,
  UI_TEXT,
} from "./config";
import {
  buildEpicRollsContestedPayload,
  buildEpicRollsGroupPayload,
  buildEpicRollsSingleCheckPayload,
  buildMonksContestedPayload,
  buildMonksGroupPayload,
  buildMonksSingleCheckPayload,
  evaluateRollAgainstDc,
  extractEpicRollsContestedTotals,
  extractEpicRollsGroupResults,
  extractEpicRollsSingleTotal,
  extractMonksContestedTotals,
  extractMonksGroupResults,
  extractMonksSingleTotal,
  extractSkillRollTotal,
  groupParticipantsByCheck,
  resolveConfiguredRollEngine,
  type ConfiguredRollEngine,
  type ContestedRollOutcome,
  type ContestedSkillRequest,
  type Dnd5eAbilityKey,
  type GroupCheckRollOutcome,
  type GroupCheckRollRequest,
  type ResolvedRollEngine,
  type SingleCheckParticipant,
  type SingleCheckResult,
  type SingleCheckOutcome,
  type SingleCheckRequest,
} from "./rules";

export interface ContestedRollActors {
  attacker: any;
  defender: any;
}

interface RollDispatcherSocketPayload {
  action: string;
  requestId: string;
  request?: ContestedSkillRequest;
  singleRequest?: SingleCheckRequest;
  outcome?: ContestedRollOutcome;
  groupBatch?: SingleCheckParticipant[];
  groupRequest?: GroupCheckRollRequest;
  groupResults?: SingleCheckResult[];
  overrides?: Array<{ actorUuid: string; ability?: Dnd5eAbilityKey }>;
  singleOutcome?: SingleCheckOutcome;
  error?: boolean;
}

const pendingMtbContestedResolvers = new Map<
  string,
  (outcome: ContestedRollOutcome | null) => void
>();
const pendingMtbGroupResolvers = new Map<
  string,
  (results: SingleCheckResult[] | null) => void
>();
const pendingAbilityOverrides = new Map<
  string,
  { ability: Dnd5eAbilityKey; expiresAt: number }
>();
const pendingMtbSingleResolvers = new Map<
  string,
  (outcome: SingleCheckOutcome | null) => void
>();
let socketListenerAttached = false;
let rollHooksAttached = false;

function getPrimaryActiveGm(): any {
  const users = (game as any)?.users;
  if (!users) return null;
  if (users.activeGM) return users.activeGM;
  if (typeof users.find === "function") {
    return users.find((u: any) => Boolean(u?.isGM && u?.active)) ?? null;
  }
  return null;
}

/**
 * Resolves the active roll engine from Midi-QoL settings and runtime module availability.
 */
export function getActiveRollEngine(): ResolvedRollEngine {
  const midiActive = Boolean((game.modules as any)?.get?.(MIDI_QOL_MODULE_ID)?.active);
  let midiConfig: Record<string, any> | null = null;

  if (midiActive) {
    try {
      midiConfig =
        ((game.settings as any)?.get?.(MIDI_QOL_MODULE_ID, MIDI_QOL_CONFIG_SETTING) as Record<
          string,
          any
        >) ?? null;
    } catch {
      midiConfig = null;
    }
  }

  const mtbAvailable = Boolean(
    (game as any)?.MonksTokenBar?.requestContestedRoll || (game as any)?.MonksTokenBar?.requestRoll
  );
  const rerAvailable = Boolean((globalThis as any)?.ui?.EpicRolls5e?.requestRoll);

  return resolveConfiguredRollEngine(midiConfig, {
    midiActive,
    mtbAvailable,
    rerAvailable,
  });
}

/**
 * Executes a contested skill check directly via native D&D 5e actor.rollSkill calls.
 */
export async function executeNativeContestedSkillRoll(
  req: ContestedSkillRequest,
  actors: ContestedRollActors
): Promise<ContestedRollOutcome> {
  const attRaw = await actors.attacker.rollSkill(
    {
      skill: req.attackerSkill,
      advantage: req.attackerAdvantage,
      disadvantage: req.attackerDisadvantage,
    },
    { configure: false },
    { rollMode: req.rollMode }
  );

  const defRaw = await actors.defender.rollSkill(
    {
      skill: req.defenderSkill,
      advantage: req.defenderAdvantage,
      disadvantage: req.defenderDisadvantage,
    },
    { configure: false },
    { rollMode: req.rollMode }
  );

  return {
    attackerTotal: extractSkillRollTotal(attRaw),
    defenderTotal: extractSkillRollTotal(defRaw),
    engine: "native",
  };
}

async function runMonksContestedRollOnGm(
  req: ContestedSkillRequest
): Promise<ContestedRollOutcome | null> {
  const mtbApi = (game as any)?.MonksTokenBar;
  if (!mtbApi?.requestContestedRoll) return null;

  const payload = buildMonksContestedPayload(req);

  return new Promise<ContestedRollOutcome | null>((resolve) => {
    let settled = false;
    const finish = (outcome: ContestedRollOutcome | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      resolve(outcome);
    };

    const timeoutId = setTimeout(() => {
      console.warn(
        `${MODULE_TITLE} | [RollDispatcher] Timed out waiting for Monk's Token Bar contested roll.`
      );
      finish(null);
    }, CONTESTED_ROLL_TIMEOUT_MS);

    try {
      const requestPromise = mtbApi.requestContestedRoll(payload.request0, payload.request1, {
        ...payload.options,
        callback: (result: any) => {
          const totals = extractMonksContestedTotals(
            result?.tokenresults,
            req.attackerTokenId,
            req.defenderTokenId
          );
          if (!totals) {
            finish(null);
            return;
          }
          finish({
            attackerTotal: totals.attackerTotal,
            defenderTotal: totals.defenderTotal,
            engine: "mtb",
          });
        },
      });

      if (requestPromise && typeof requestPromise.then === "function") {
        requestPromise.then((msg: any) => {
          if (!msg && !settled) {
            finish(null);
          }
        });
        if (typeof requestPromise.catch === "function") {
          requestPromise.catch((err: unknown) => {
            console.warn(
              `${MODULE_TITLE} | [RollDispatcher] Monk's Token Bar requestContestedRoll rejected:`,
              err
            );
            finish(null);
          });
        }
      }
    } catch (err) {
      console.warn(
        `${MODULE_TITLE} | [RollDispatcher] Error launching Monk's Token Bar contested roll:`,
        err
      );
      finish(null);
    }
  });
}

async function executeMonksContestedRoll(
  req: ContestedSkillRequest,
  actors: ContestedRollActors
): Promise<ContestedRollOutcome> {
  if ((game.user as any)?.isGM) {
    const gmOutcome = await runMonksContestedRollOnGm(req);
    if (gmOutcome) return gmOutcome;

    (ui as any)?.notifications?.warn(UI_TEXT.mtbTimeoutFallback);
    return executeNativeContestedSkillRoll(req, actors);
  }

  const activeGm = getPrimaryActiveGm();
  if (!activeGm) {
    console.warn(
      `${MODULE_TITLE} | [RollDispatcher] No active GM found for Monk's Token Bar relay; falling back to native roll.`
    );
    (ui as any)?.notifications?.warn(UI_TEXT.mtbNoActiveGmFallback);
    return executeNativeContestedSkillRoll(req, actors);
  }

  const requestId =
    (globalThis as any).foundry?.utils?.randomID?.() ??
    Math.random().toString(36).slice(2, 18);

  const remoteOutcome = await new Promise<ContestedRollOutcome | null>((resolve) => {
    const timeoutId = setTimeout(() => {
      pendingMtbContestedResolvers.delete(requestId);
      resolve(null);
    }, CONTESTED_ROLL_TIMEOUT_MS);

    pendingMtbContestedResolvers.set(requestId, (outcome) => {
      clearTimeout(timeoutId);
      resolve(outcome);
    });

    const socketPayload: RollDispatcherSocketPayload = {
      action: SOCKET_ACTION_MTB_CONTESTED_REQUEST,
      requestId,
      request: req,
    };
    (game.socket as any)?.emit(`module.${MODULE_ID}`, socketPayload);
  });

  if (remoteOutcome) return remoteOutcome;

  (ui as any)?.notifications?.warn(UI_TEXT.mtbTimeoutFallback);
  return executeNativeContestedSkillRoll(req, actors);
}

async function executeEpicRollsContestedRoll(
  req: ContestedSkillRequest,
  actors: ContestedRollActors
): Promise<ContestedRollOutcome> {
  const epicRollsApi = (globalThis as any)?.ui?.EpicRolls5e;
  if (!epicRollsApi?.requestRoll) {
    return executeNativeContestedSkillRoll(req, actors);
  }

  try {
    const payload = buildEpicRollsContestedPayload(req);
    const epicResult = await epicRollsApi.requestRoll(payload);

    if (epicResult?.cancelled) {
      return {
        attackerTotal: 0,
        defenderTotal: 0,
        engine: "rer",
        cancelled: true,
      };
    }

    const totals = extractEpicRollsContestedTotals(
      epicResult?.results,
      req.attackerActorUuid,
      req.defenderActorUuid
    );

    if (!totals) {
      return executeNativeContestedSkillRoll(req, actors);
    }

    return {
      attackerTotal: totals.attackerTotal,
      defenderTotal: totals.defenderTotal,
      engine: "rer",
    };
  } catch (err) {
    console.warn(
      `${MODULE_TITLE} | [RollDispatcher] Epic Rolls failed, falling back to native dnd5e roll:`,
      err
    );
    (ui as any)?.notifications?.warn(UI_TEXT.rerErrorFallback);
    return executeNativeContestedSkillRoll(req, actors);
  }
}

/**
 * Dispatches a contested skill roll using the active roll engine configured in Midi-QoL.
 */
export async function requestContestedSkillRoll(
  req: ContestedSkillRequest,
  actors: ContestedRollActors
): Promise<ContestedRollOutcome> {
  const resolved = getActiveRollEngine();
  console.log(
    `${MODULE_TITLE} | [RollDispatcher] Dispatching contested roll (configured=${resolved.configured}, active=${resolved.active}, fallback=${resolved.fallbackUsed})`
  );

  if (resolved.fallbackUsed && resolved.configured === "mtb") {
    (ui as any)?.notifications?.warn(UI_TEXT.mtbUnavailableFallback);
  }

  switch (resolved.active) {
    case "mtb":
      return executeMonksContestedRoll(req, actors);
    case "rer":
      return executeEpicRollsContestedRoll(req, actors);
    case "native":
    default:
      return executeNativeContestedSkillRoll(req, actors);
  }
}

/**
 * Registers a temporary alternate ability override for an actor's next skill/tool roll.
 */
export function registerAbilityOverride(
  actorUuid: string,
  ability: Dnd5eAbilityKey,
  ttlMs = ABILITY_OVERRIDE_TTL_MS
): void {
  if (!actorUuid) return;
  pendingAbilityOverrides.set(actorUuid, {
    ability,
    expiresAt: Date.now() + ttlMs,
  });
}

/**
 * Clears any pending alternate ability override for the given actor UUID.
 */
export function clearAbilityOverride(actorUuid: string): void {
  if (!actorUuid) return;
  pendingAbilityOverrides.delete(actorUuid);
}

function broadcastAbilityOverrides(participants: SingleCheckParticipant[], clear = false): void {
  const overrides = participants
    .filter((p) => Boolean(p.abilityOverride))
    .map((p) => ({
      actorUuid: p.actorUuid,
      ability: clear ? undefined : p.abilityOverride,
    }));

  if (overrides.length === 0) return;

  for (const entry of overrides) {
    if (clear || !entry.ability) {
      clearAbilityOverride(entry.actorUuid);
    } else {
      registerAbilityOverride(entry.actorUuid, entry.ability);
    }
  }

  (game.socket as any)?.emit?.(`module.${MODULE_ID}`, {
    action: SOCKET_ACTION_ABILITY_OVERRIDE,
    requestId: "override",
    overrides,
  } satisfies RollDispatcherSocketPayload);
}

function resolveActorUuidFromHookConfig(config: any): string | null {
  const subject = config?.subject;
  if (typeof subject?.uuid === "string") {
    if (subject.documentName === "Item" && typeof subject.actor?.uuid === "string") {
      return subject.actor.uuid;
    }
    return subject.uuid;
  }
  if (typeof config?.actor?.uuid === "string") return config.actor.uuid;
  return null;
}

function applyPendingAbilityOverride(config: any): void {
  const actorUuid = resolveActorUuidFromHookConfig(config);
  if (!actorUuid) return;

  const entry = pendingAbilityOverrides.get(actorUuid);
  if (!entry) return;

  if (entry.expiresAt < Date.now()) {
    pendingAbilityOverrides.delete(actorUuid);
    return;
  }

  config.ability = entry.ability;
}

/**
 * Attaches D&D 5e preRoll hooks so alternate ability overrides apply cleanly across all roll engines.
 */
export function attachRollDispatcherHooks(forceReattach = false): void {
  if (rollHooksAttached && !forceReattach) return;
  if (typeof Hooks === "undefined" || typeof Hooks.on !== "function") return;

  rollHooksAttached = true;
  (Hooks as any).on("dnd5e.preRollSkill", (config: any) => applyPendingAbilityOverride(config));
  (Hooks as any).on("dnd5e.preRollTool", (config: any) => applyPendingAbilityOverride(config));
}

function findActorToolItem(actor: any, key: string, toolSlug?: string): any {
  const items = actor?.items;
  if (!items) return null;
  const normalizedKey = key.toLowerCase();
  const normalizedSlug = (toolSlug ?? "").toLowerCase();

  return (
    items.find?.((item: any) => {
      if (item?.type !== "tool") return false;
      const sourceId = String(
        item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId ?? ""
      ).toLowerCase();
      const typeVal = String(item?.system?.type?.baseItem ?? item?.system?.identifier ?? "").toLowerCase();
      const nameSlug = String(item?.name ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      return (
        item.id === key ||
        sourceId === normalizedKey ||
        sourceId === normalizedSlug ||
        typeVal === normalizedKey ||
        nameSlug === normalizedKey ||
        nameSlug === normalizedSlug
      );
    }) ?? null
  );
}

/**
 * Executes a group or single check directly via native D&D 5e actor rolling APIs.
 */
export async function executeNativeGroupCheckRoll(
  req: GroupCheckRollRequest,
  actorsByUuid: Record<string, any>
): Promise<GroupCheckRollOutcome> {
  const results: SingleCheckResult[] = [];

  for (const participant of req.participants) {
    const actor =
      actorsByUuid[participant.actorUuid] ??
      (globalThis as any).fromUuidSync?.(participant.actorUuid) ??
      (game.actors as any)?.get?.(participant.actorUuid.replace(/^Actor\./, ""));

    if (!actor) {
      results.push({
        actorUuid: participant.actorUuid,
        tokenId: participant.tokenId,
        total: 0,
        passed: false,
      });
      continue;
    }

    if (participant.abilityOverride) {
      registerAbilityOverride(participant.actorUuid, participant.abilityOverride);
    }

    const rollConfig: Record<string, any> = {
      advantage: Boolean(participant.advantage),
      disadvantage: Boolean(participant.disadvantage),
    };
    const dialogConfig = { configure: false };
    const messageConfig = { rollMode: req.rollMode };

    let rawResult: any = null;
    try {
      if (participant.rollType === "skill") {
        rollConfig.skill = participant.key;
        if (participant.abilityOverride) rollConfig.ability = participant.abilityOverride;
        rawResult = await actor.rollSkill(rollConfig, dialogConfig, messageConfig);
      } else if (participant.rollType === "save") {
        rollConfig.ability = participant.key;
        rawResult = await actor.rollSavingThrow(rollConfig, dialogConfig, messageConfig);
      } else if (participant.rollType === "tool") {
        const toolItem = findActorToolItem(actor, participant.key, participant.toolSlug);
        if (toolItem && typeof toolItem.rollToolCheck === "function") {
          if (participant.abilityOverride) rollConfig.ability = participant.abilityOverride;
          rawResult = await toolItem.rollToolCheck(rollConfig, dialogConfig, messageConfig);
        } else if (typeof actor.rollToolCheck === "function") {
          rollConfig.tool = participant.key;
          if (participant.abilityOverride) rollConfig.ability = participant.abilityOverride;
          rawResult = await actor.rollToolCheck(rollConfig, dialogConfig, messageConfig);
        } else {
          rollConfig.ability = participant.abilityOverride ?? "int";
          rawResult = await actor.rollAbilityCheck(rollConfig, dialogConfig, messageConfig);
        }
      } else {
        rollConfig.ability = participant.abilityOverride ?? participant.key;
        rawResult = await actor.rollAbilityCheck(rollConfig, dialogConfig, messageConfig);
      }
    } finally {
      if (participant.abilityOverride) {
        clearAbilityOverride(participant.actorUuid);
      }
    }

    const total = extractSkillRollTotal(rawResult);
    results.push({
      actorUuid: participant.actorUuid,
      tokenId: participant.tokenId,
      total,
      passed: evaluateRollAgainstDc(total, req.dc),
    });
  }

  return {
    results,
    engine: "native",
  };
}

/**
 * Executes a single ability or skill check directly via native D&D 5e actor methods.
 */
export async function executeNativeSingleCheck(
  req: SingleCheckRequest,
  actor: any
): Promise<SingleCheckOutcome> {
  if (!actor) {
    return { total: 0, engine: "native", cancelled: true };
  }

  let rawResult: any;
  if (req.kind === "ability") {
    if (typeof actor.rollAbilityCheck === "function") {
      rawResult = await actor.rollAbilityCheck(
        {
          ability: req.key,
          advantage: req.advantage,
          disadvantage: req.disadvantage,
        },
        { configure: false },
        { rollMode: req.rollMode }
      );
    } else if (typeof actor.rollAbilityTest === "function") {
      rawResult = await actor.rollAbilityTest(req.key, {
        advantage: req.advantage,
        disadvantage: req.disadvantage,
        rollMode: req.rollMode,
        fastForward: true,
      });
    }
  } else if (typeof actor.rollSkill === "function") {
    rawResult = await actor.rollSkill(
      {
        skill: req.key,
        advantage: req.advantage,
        disadvantage: req.disadvantage,
      },
      { configure: false },
      { rollMode: req.rollMode }
    );
  }

  return {
    total: extractSkillRollTotal(rawResult),
    engine: "native",
  };
}

async function runMonksSingleCheckOnGm(
  req: SingleCheckRequest
): Promise<SingleCheckOutcome | null> {
  const mtbApi = (game as any)?.MonksTokenBar;
  if (!mtbApi?.requestRoll) return null;

  const payload = buildMonksSingleCheckPayload(req);

  return new Promise<SingleCheckOutcome | null>((resolve) => {
    let settled = false;
    const finish = (outcome: SingleCheckOutcome | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      resolve(outcome);
    };

    const timeoutId = setTimeout(() => {
      console.warn(
        `${MODULE_TITLE} | [RollDispatcher] Timed out waiting for Monk's Token Bar single check.`
      );
      finish(null);
    }, CONTESTED_ROLL_TIMEOUT_MS);

    try {
      const requestPromise = mtbApi.requestRoll(payload.tokens, {
        ...payload.options,
        callback: (result: any) => {
          const total = extractMonksSingleTotal(result?.tokenresults, req.tokenId);
          if (total === null) {
            finish(null);
            return;
          }
          finish({
            total,
            engine: "mtb",
          });
        },
      });

      if (requestPromise && typeof requestPromise.then === "function") {
        requestPromise.then((msg: any) => {
          if (!msg && !settled) {
            finish(null);
          }
        });
        if (typeof requestPromise.catch === "function") {
          requestPromise.catch((err: unknown) => {
            console.warn(
              `${MODULE_TITLE} | [RollDispatcher] Monk's Token Bar requestRoll rejected:`,
              err
            );
            finish(null);
          });
        }
      }
    } catch (err) {
      console.warn(
        `${MODULE_TITLE} | [RollDispatcher] Error launching Monk's Token Bar single check:`,
        err
      );
      finish(null);
    }
  });
}

async function runMonksGroupBatchOnGm(
  batch: SingleCheckParticipant[],
  req: GroupCheckRollRequest
): Promise<SingleCheckResult[] | null> {
  const mtbApi = (game as any)?.MonksTokenBar;
  if (!mtbApi?.requestRoll) return null;

  const payload = buildMonksGroupPayload(batch, req);
  broadcastAbilityOverrides(batch, false);

  return new Promise<SingleCheckResult[] | null>((resolve) => {
    let settled = false;
    const finish = (results: SingleCheckResult[] | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      broadcastAbilityOverrides(batch, true);
      resolve(results);
    };

    const timeoutId = setTimeout(() => {
      console.warn(
        `${MODULE_TITLE} | [RollDispatcher] Timed out waiting for Monk's Token Bar group roll.`
      );
      finish(null);
    }, GROUP_ROLL_TIMEOUT_MS);

    try {
      const requestPromise = mtbApi.requestRoll(payload.tokens, {
        ...payload.options,
        callback: (result: any) => {
          const extracted = extractMonksGroupResults(result?.tokenresults, batch, req.dc);
          finish(extracted);
        },
      });

      if (requestPromise && typeof requestPromise.then === "function") {
        requestPromise.then((msg: any) => {
          if (!payload.options.fastForward && !msg && !settled) {
            finish(null);
          }
        });
        if (typeof requestPromise.catch === "function") {
          requestPromise.catch((err: unknown) => {
            console.warn(
              `${MODULE_TITLE} | [RollDispatcher] Monk's Token Bar requestRoll rejected:`,
              err
            );
            finish(null);
          });
        }
      }
    } catch (err) {
      console.warn(
        `${MODULE_TITLE} | [RollDispatcher] Error launching Monk's Token Bar group roll:`,
        err
      );
      finish(null);
    }
  });
}

async function executeMonksGroupCheckRoll(
  req: GroupCheckRollRequest,
  actorsByUuid: Record<string, any>
): Promise<GroupCheckRollOutcome> {
  const batches = groupParticipantsByCheck(req.participants);
  const aggregated: SingleCheckResult[] = [];
  let usedNativeFallback = false;

  for (const batch of batches) {
    let batchResults: SingleCheckResult[] | null = null;

    if ((game.user as any)?.isGM) {
      batchResults = await runMonksGroupBatchOnGm(batch, req);
    } else {
      const activeGm = getPrimaryActiveGm();
      if (!activeGm) {
        (ui as any)?.notifications?.warn?.(UI_TEXT.mtbNoActiveGmFallback);
      } else {
        const requestId =
          (globalThis as any).foundry?.utils?.randomID?.() ??
          Math.random().toString(36).slice(2, 18);

        batchResults = await new Promise<SingleCheckResult[] | null>((resolve) => {
          const timeoutId = setTimeout(() => {
            pendingMtbGroupResolvers.delete(requestId);
            resolve(null);
          }, GROUP_ROLL_TIMEOUT_MS);

          pendingMtbGroupResolvers.set(requestId, (results) => {
            clearTimeout(timeoutId);
            resolve(results);
          });

          const socketPayload: RollDispatcherSocketPayload = {
            action: SOCKET_ACTION_MTB_GROUP_REQUEST,
            requestId,
            groupBatch: batch,
            groupRequest: req,
          };
          (game.socket as any)?.emit(`module.${MODULE_ID}`, socketPayload);
        });
      }
    }

    if (batchResults) {
      aggregated.push(...batchResults);
    } else {
      usedNativeFallback = true;
      (ui as any)?.notifications?.warn?.(UI_TEXT.mtbGroupTimeoutFallback);
      const nativeBatch = await executeNativeGroupCheckRoll(
        { ...req, participants: batch },
        actorsByUuid
      );
      aggregated.push(...nativeBatch.results);
    }
  }

  return {
    results: aggregated,
    engine: usedNativeFallback && aggregated.length === 0 ? "native" : "mtb",
  };
}

async function executeEpicRollsGroupCheckRoll(
  req: GroupCheckRollRequest,
  actorsByUuid: Record<string, any>
): Promise<GroupCheckRollOutcome> {
  const epicRollsApi = (globalThis as any)?.ui?.EpicRolls5e;
  if (!epicRollsApi?.requestRoll) {
    return executeNativeGroupCheckRoll(req, actorsByUuid);
  }

  const batches = groupParticipantsByCheck(req.participants);
  const aggregated: SingleCheckResult[] = [];

  for (const batch of batches) {
    broadcastAbilityOverrides(batch, false);
    try {
      const payload = buildEpicRollsGroupPayload(batch, req);
      const epicResult = await epicRollsApi.requestRoll(payload);

      if (epicResult?.cancelled) {
        return {
          results: aggregated,
          engine: "rer",
          cancelled: true,
        };
      }

      const extracted = extractEpicRollsGroupResults(epicResult?.results, batch, req.dc);
      if (!extracted) {
        const nativeBatch = await executeNativeGroupCheckRoll(
          { ...req, participants: batch },
          actorsByUuid
        );
        aggregated.push(...nativeBatch.results);
      } else {
        aggregated.push(...extracted);
      }
    } catch (err) {
      console.warn(
        `${MODULE_TITLE} | [RollDispatcher] Epic Rolls group check failed, falling back to native:`,
        err
      );
      (ui as any)?.notifications?.warn?.(UI_TEXT.rerGroupErrorFallback);
      const nativeBatch = await executeNativeGroupCheckRoll(
        { ...req, participants: batch },
        actorsByUuid
      );
      aggregated.push(...nativeBatch.results);
    } finally {
      broadcastAbilityOverrides(batch, true);
    }
  }

  return {
    results: aggregated,
    engine: "rer",
  };
}

/**
 * Dispatches a group or single d20 check using the active roll engine configured in Midi-QoL.
 */
export async function requestGroupCheckRoll(
  req: GroupCheckRollRequest,
  actorsByUuid: Record<string, any> = {}
): Promise<GroupCheckRollOutcome> {
  if (!req.participants || req.participants.length === 0) {
    return { results: [], engine: getActiveRollEngine().active };
  }

  const resolved = getActiveRollEngine();
  console.log(
    `${MODULE_TITLE} | [RollDispatcher] Dispatching group check (${req.participants.length} participants, configured=${resolved.configured}, active=${resolved.active}, fallback=${resolved.fallbackUsed})`
  );

  if (resolved.fallbackUsed && resolved.configured === "mtb") {
    (ui as any)?.notifications?.warn?.(UI_TEXT.mtbUnavailableFallback);
  }

  switch (resolved.active) {
    case "mtb":
      return executeMonksGroupCheckRoll(req, actorsByUuid);
    case "rer":
      return executeEpicRollsGroupCheckRoll(req, actorsByUuid);
    case "native":
    default:
      return executeNativeGroupCheckRoll(req, actorsByUuid);
  }
}

async function executeMonksSingleCheck(
  req: SingleCheckRequest,
  actor: any
): Promise<SingleCheckOutcome> {
  if ((game.user as any)?.isGM) {
    const gmOutcome = await runMonksSingleCheckOnGm(req);
    if (gmOutcome) return gmOutcome;

    (ui as any)?.notifications?.warn(UI_TEXT.mtbTimeoutFallback);
    return executeNativeSingleCheck(req, actor);
  }

  const activeGm = getPrimaryActiveGm();
  if (!activeGm) {
    console.warn(
      `${MODULE_TITLE} | [RollDispatcher] No active GM found for Monk's Token Bar single check relay; falling back to native roll.`
    );
    (ui as any)?.notifications?.warn(UI_TEXT.mtbNoActiveGmFallback);
    return executeNativeSingleCheck(req, actor);
  }

  const requestId =
    (globalThis as any).foundry?.utils?.randomID?.() ??
    Math.random().toString(36).slice(2, 18);

  const remoteOutcome = await new Promise<SingleCheckOutcome | null>((resolve) => {
    const timeoutId = setTimeout(() => {
      pendingMtbSingleResolvers.delete(requestId);
      resolve(null);
    }, CONTESTED_ROLL_TIMEOUT_MS);

    pendingMtbSingleResolvers.set(requestId, (outcome) => {
      clearTimeout(timeoutId);
      resolve(outcome);
    });

    const socketPayload: RollDispatcherSocketPayload = {
      action: SOCKET_ACTION_MTB_SINGLE_REQUEST,
      requestId,
      singleRequest: req,
    };
    (game.socket as any)?.emit(`module.${MODULE_ID}`, socketPayload);
  });

  if (remoteOutcome) return remoteOutcome;

  (ui as any)?.notifications?.warn(UI_TEXT.mtbTimeoutFallback);
  return executeNativeSingleCheck(req, actor);
}

async function executeEpicRollsSingleCheck(
  req: SingleCheckRequest,
  actor: any
): Promise<SingleCheckOutcome> {
  const epicRollsApi = (globalThis as any)?.ui?.EpicRolls5e;
  if (!epicRollsApi?.requestRoll) {
    return executeNativeSingleCheck(req, actor);
  }

  try {
    const payload = buildEpicRollsSingleCheckPayload(req);
    const epicResult = await epicRollsApi.requestRoll(payload);

    if (epicResult?.cancelled) {
      return {
        total: 0,
        engine: "rer",
        cancelled: true,
      };
    }

    const total = extractEpicRollsSingleTotal(epicResult?.results, req.actorUuid);
    if (total === null) {
      return executeNativeSingleCheck(req, actor);
    }

    return {
      total,
      engine: "rer",
    };
  } catch (err) {
    console.warn(
      `${MODULE_TITLE} | [RollDispatcher] Epic Rolls single check failed, falling back to native dnd5e roll:`,
      err
    );
    (ui as any)?.notifications?.warn(UI_TEXT.rerErrorFallback);
    return executeNativeSingleCheck(req, actor);
  }
}

/**
 * Dispatches a single ability or skill check using the active roll engine configured in Midi-QoL.
 */
export async function requestSingleCheck(
  req: SingleCheckRequest,
  actor: any
): Promise<SingleCheckOutcome> {
  const resolved = getActiveRollEngine();
  console.log(
    `${MODULE_TITLE} | [RollDispatcher] Dispatching single ${req.kind} check (${req.key}) (configured=${resolved.configured}, active=${resolved.active}, fallback=${resolved.fallbackUsed})`
  );

  if (resolved.fallbackUsed && resolved.configured === "mtb") {
    (ui as any)?.notifications?.warn(UI_TEXT.mtbUnavailableFallback);
  }

  switch (resolved.active) {
    case "mtb":
      return executeMonksSingleCheck(req, actor);
    case "rer":
      return executeEpicRollsSingleCheck(req, actor);
    case "native":
    default:
      return executeNativeSingleCheck(req, actor);
  }
}

/**
 * Convenience wrapper for dispatching a single participant d20 check through the unified roll dispatcher.
 */
export async function requestSingleCheckRoll(
  participant: SingleCheckParticipant,
  options: Omit<GroupCheckRollRequest, "participants"> = { rollMode: "publicroll" },
  actor?: any
): Promise<{ result: SingleCheckResult | null; engine: ConfiguredRollEngine; cancelled?: boolean }> {
  const actorsByUuid = actor ? { [participant.actorUuid]: actor } : {};
  const outcome = await requestGroupCheckRoll(
    {
      ...options,
      participants: [participant],
    },
    actorsByUuid
  );
  return {
    result: outcome.results[0] ?? null,
    engine: outcome.engine,
    cancelled: outcome.cancelled,
  };
}

/**
 * Attaches the RollDispatcher socket listener to handle GM-side Monk's Token Bar relays and ability overrides.
 * Exposed for both Foundry 'ready' lifecycle and unit tests.
 */
export function attachRollDispatcherSocketListener(forceReattach = false): void {
  if (socketListenerAttached && !forceReattach) return;
  const socket = (game as any)?.socket;
  if (!socket?.on) return;

  socketListenerAttached = true;

  socket.on(`module.${MODULE_ID}`, async (data: RollDispatcherSocketPayload) => {
    if (!data || !data.action) return;

    if (data.action === SOCKET_ACTION_ABILITY_OVERRIDE && Array.isArray(data.overrides)) {
      for (const entry of data.overrides) {
        if (!entry?.actorUuid) continue;
        if (entry.ability) {
          registerAbilityOverride(entry.actorUuid, entry.ability);
        } else {
          clearAbilityOverride(entry.actorUuid);
        }
      }
      return;
    }

    if (data.action === SOCKET_ACTION_MTB_CONTESTED_REQUEST && data.request) {
      const activeGm = getPrimaryActiveGm();
      if (!(game.user as any)?.isGM || !activeGm || activeGm.id !== (game.user as any)?.id) {
        return;
      }

      const outcome = await runMonksContestedRollOnGm(data.request);
      const responsePayload: RollDispatcherSocketPayload = {
        action: SOCKET_ACTION_MTB_CONTESTED_RESULT,
        requestId: data.requestId,
        outcome: outcome ?? undefined,
        error: !outcome,
      };
      (game.socket as any)?.emit(`module.${MODULE_ID}`, responsePayload);
    } else if (data.action === SOCKET_ACTION_MTB_CONTESTED_RESULT) {
      const resolver = pendingMtbContestedResolvers.get(data.requestId);
      if (resolver) {
        pendingMtbContestedResolvers.delete(data.requestId);
        resolver(data.error || !data.outcome ? null : data.outcome);
      }
    } else if (
      data.action === SOCKET_ACTION_MTB_GROUP_REQUEST &&
      data.groupBatch &&
      data.groupRequest
    ) {
      const activeGm = getPrimaryActiveGm();
      if (!(game.user as any)?.isGM || !activeGm || activeGm.id !== (game.user as any)?.id) {
        return;
      }

      const results = await runMonksGroupBatchOnGm(data.groupBatch, data.groupRequest);
      const responsePayload: RollDispatcherSocketPayload = {
        action: SOCKET_ACTION_MTB_GROUP_RESULT,
        requestId: data.requestId,
        groupResults: results ?? undefined,
        error: !results,
      };
      (game.socket as any)?.emit(`module.${MODULE_ID}`, responsePayload);
    } else if (data.action === SOCKET_ACTION_MTB_GROUP_RESULT) {
      const resolver = pendingMtbGroupResolvers.get(data.requestId);
      if (resolver) {
        pendingMtbGroupResolvers.delete(data.requestId);
        resolver(data.error || !data.groupResults ? null : data.groupResults);
      }
    } else if (data.action === SOCKET_ACTION_MTB_SINGLE_REQUEST && data.singleRequest) {
      const activeGm = getPrimaryActiveGm();
      if (!(game.user as any)?.isGM || !activeGm || activeGm.id !== (game.user as any)?.id) {
        return;
      }

      const singleOutcome = await runMonksSingleCheckOnGm(data.singleRequest);
      const responsePayload: RollDispatcherSocketPayload = {
        action: SOCKET_ACTION_MTB_SINGLE_RESULT,
        requestId: data.requestId,
        singleOutcome: singleOutcome ?? undefined,
        error: !singleOutcome,
      };
      (game.socket as any)?.emit(`module.${MODULE_ID}`, responsePayload);
    } else if (data.action === SOCKET_ACTION_MTB_SINGLE_RESULT) {
      const resolver = pendingMtbSingleResolvers.get(data.requestId);
      if (resolver) {
        pendingMtbSingleResolvers.delete(data.requestId);
        resolver(data.error || !data.singleOutcome ? null : data.singleOutcome);
      }
    }
  });
}

/**
 * Resets internal dispatcher socket and hook state (intended for automated tests).
 */
export function resetRollDispatcherState(): void {
  pendingMtbContestedResolvers.clear();
  pendingMtbGroupResolvers.clear();
  pendingAbilityOverrides.clear();
  pendingMtbSingleResolvers.clear();
  socketListenerAttached = false;
  rollHooksAttached = false;
}

/**
 * Registers the RollDispatcher feature during module initialization.
 */
export function registerRollDispatcher(): void {
  console.log(`${MODULE_TITLE} | Registering RollDispatcher feature`);

  attachRollDispatcherHooks();

  if ((game as any)?.socket?.on) {
    attachRollDispatcherSocketListener();
  }

  if (typeof Hooks !== "undefined" && typeof Hooks.once === "function") {
    Hooks.once("ready", () => {
      attachRollDispatcherSocketListener();
    });
  }
}
