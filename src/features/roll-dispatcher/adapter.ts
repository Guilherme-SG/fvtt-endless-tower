import { MODULE_ID, MODULE_TITLE } from "../../constants";
import {
  CONTESTED_ROLL_TIMEOUT_MS,
  MIDI_QOL_CONFIG_SETTING,
  MIDI_QOL_MODULE_ID,
  SOCKET_ACTION_MTB_CONTESTED_REQUEST,
  SOCKET_ACTION_MTB_CONTESTED_RESULT,
  UI_TEXT,
} from "./config";
import {
  buildEpicRollsContestedPayload,
  buildMonksContestedPayload,
  extractEpicRollsContestedTotals,
  extractMonksContestedTotals,
  extractSkillRollTotal,
  resolveConfiguredRollEngine,
  type ContestedRollOutcome,
  type ContestedSkillRequest,
  type ResolvedRollEngine,
} from "./rules";

export interface ContestedRollActors {
  attacker: any;
  defender: any;
}

interface RollDispatcherSocketPayload {
  action: string;
  requestId: string;
  request?: ContestedSkillRequest;
  outcome?: ContestedRollOutcome;
  error?: boolean;
}

const pendingMtbContestedResolvers = new Map<
  string,
  (outcome: ContestedRollOutcome | null) => void
>();
let socketListenerAttached = false;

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

  const mtbAvailable = Boolean((game as any)?.MonksTokenBar?.requestContestedRoll);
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
 * Attaches the RollDispatcher socket listener to handle GM-side Monk's Token Bar relays.
 * Exposed for both Foundry 'ready' lifecycle and unit tests.
 */
export function attachRollDispatcherSocketListener(forceReattach = false): void {
  if (socketListenerAttached && !forceReattach) return;
  const socket = (game as any)?.socket;
  if (!socket?.on) return;

  socketListenerAttached = true;

  socket.on(`module.${MODULE_ID}`, async (data: RollDispatcherSocketPayload) => {
    if (!data || !data.action) return;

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
    }
  });
}

/**
 * Resets internal dispatcher socket state (intended for automated tests).
 */
export function resetRollDispatcherState(): void {
  pendingMtbContestedResolvers.clear();
  socketListenerAttached = false;
}

/**
 * Registers the RollDispatcher feature during module initialization.
 */
export function registerRollDispatcher(): void {
  console.log(`${MODULE_TITLE} | Registering RollDispatcher feature`);

  if ((game as any)?.socket?.on) {
    attachRollDispatcherSocketListener();
  }

  if (typeof Hooks !== "undefined" && typeof Hooks.once === "function") {
    Hooks.once("ready", () => {
      attachRollDispatcherSocketListener();
    });
  }
}
