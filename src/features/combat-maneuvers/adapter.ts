import { MODULE_ID, MODULE_TITLE } from "../../constants";
import { requestContestedSkillRoll } from "../roll-dispatcher";
import { measureMinDistanceChebyshev, type TokenBounds } from "../solitude/rules";
import {
  DEFAULT_FEET_PER_GRID,
  DEFAULT_GRID_SIZE,
  DEFENSE_SOCKET_BUFFER_MS,
  DEFENSE_TIMEOUT_MS,
  MANEUVER_DEFINITIONS,
  MANEUVER_ITEM_FLAG,
  MANEUVER_VFX,
  SETTING_MANEUVER_EFFECTS,
  SHEET_RENDER_HOOKS,
  SOCKET_ACTION_DEFENSE_PROMPT,
  SOCKET_ACTION_DEFENSE_RESPONSE,
  UI_TEXT,
} from "./config";
import {
  calculatePushVector,
  determineContestWinner,
  isDefensePromptRecipient,
  normalizeCreatureSize,
  resolveDefensePromptRecipientIds,
  selectFallbackDefenseSkill,
  validateManeuverPrerequisites,
  type ManeuverType,
} from "./rules";

declare const Sequence: any;

export interface ManeuverDefinition {
  type: ManeuverType;
  name: string;
  img: string;
  description: string;
}

interface ManeuverSocketPayload {
  action: string;
  maneuverId: string;
  maneuverType?: ManeuverType;
  attackerTokenId?: string;
  targetTokenId?: string;
  attackerName?: string;
  targetName?: string;
  targetActorUuid?: string;
  chosenSkill?: "ath" | "acr";
}

const pendingDefenseResolvers = new Map<string, (chosenSkill: "ath" | "acr") => void>();
const activeDefenseDialogs = new Map<string, Set<{ closeSilently: () => void }>>();
let maneuverSocketListenerAttached = false;

function closeActiveDefenseDialogs(maneuverId: string): void {
  const handles = activeDefenseDialogs.get(maneuverId);
  if (!handles) return;
  for (const handle of Array.from(handles)) {
    handle.closeSilently();
  }
  activeDefenseDialogs.delete(maneuverId);
}

/**
 * Checks whether an item represents one of the module's combat maneuvers.
 */
export function isManeuverItem(item: any): boolean {
  if (!item) return false;
  const flag = item.getFlag?.(MODULE_ID, MANEUVER_ITEM_FLAG);
  if (flag) return true;
  const name = item.name?.trim?.() ?? "";
  return (
    item.type === "feat" &&
    (name === MANEUVER_DEFINITIONS.grapple.name ||
      name === MANEUVER_DEFINITIONS.shove.name ||
      name === MANEUVER_DEFINITIONS.disarm.name ||
      name === "Maneuver: Grapple" ||
      name === "Maneuver: Shove" ||
      name === "Maneuver: Disarm")
  );
}

/**
 * Resolves the ManeuverType from an item's flags or name.
 */
export function getManeuverTypeFromItem(item: any): ManeuverType | null {
  if (!item) return null;
  const flag = item.getFlag?.(MODULE_ID, MANEUVER_ITEM_FLAG);
  if (flag && (flag === "grapple" || flag === "shove" || flag === "disarm")) {
    return flag as ManeuverType;
  }
  const name = item.name?.toLowerCase?.() ?? "";
  if (name.includes("agarrar") || name.includes("grapple")) return "grapple";
  if (name.includes("empurrar") || name.includes("shove")) return "shove";
  if (name.includes("desarmar") || name.includes("disarm")) return "disarm";
  return null;
}

/**
 * Ensures all 3 combat maneuver items exist on the actor sheet without duplicates.
 */
export async function ensureManeuverItemsOnActor(actor: any): Promise<void> {
  if (!actor || !actor.isOwner) return;

  const existingItems = actor.items?.filter((i: any) => isManeuverItem(i)) || [];
  const existingTypes = new Set<string>();

  for (const item of existingItems) {
    const type = getManeuverTypeFromItem(item);
    if (type) {
      existingTypes.add(type);
      const def = MANEUVER_DEFINITIONS[type];
      if (def && item.img !== def.img) {
        try {
          await item.update({ img: def.img });
        } catch (e) {
          console.warn(`${MODULE_TITLE} | Failed to update icon for ${def.name}:`, e);
        }
      }
    }
  }

  const itemsToCreate: any[] = [];

  for (const [typeKey, def] of Object.entries(MANEUVER_DEFINITIONS)) {
    const type = typeKey as ManeuverType;
    if (!existingTypes.has(type)) {
      itemsToCreate.push({
        name: def.name,
        type: "feat",
        img: def.img,
        system: {
          description: {
            value: def.description,
          },
          type: {
            value: "",
            subtype: "",
          },
          activation: {
            type: "action",
            value: 1,
          },
          actionType: "util",
          identifier: `maneuver-${def.type}`,
          activities: {
            dnd5eactivity000: {
              _id: "dnd5eactivity000",
              type: "utility",
              name: def.name,
              activation: {
                type: "action",
                value: 1,
              },
            },
          },
        },
        flags: {
          [MODULE_ID]: {
            [MANEUVER_ITEM_FLAG]: def.type,
          },
        },
      });
    }
  }

  if (itemsToCreate.length > 0) {
    try {
      console.log(
        `${MODULE_TITLE} | Creating ${itemsToCreate.length} maneuver items on actor: ${actor.name}`
      );
      await actor.createEmbeddedDocuments("Item", itemsToCreate);
    } catch (err) {
      console.error(`${MODULE_TITLE} | Error creating maneuver items on ${actor.name}:`, err);
    }
  }
}

/**
 * Synchronizes combat maneuvers across all world actors and active scene tokens.
 */
export async function syncManeuversOnAllActors(): Promise<void> {
  if (!(game.user as any)?.isGM) return;

  console.log(`${MODULE_TITLE} | [Maneuvers] Synchronizing maneuvers across all actors...`);
  if ((game.actors as any)) {
    for (const actor of (game.actors as any)) {
      await ensureManeuverItemsOnActor(actor);
    }
  }

  if ((canvas as any)?.tokens?.placeables) {
    for (const token of (canvas as any).tokens.placeables) {
      if (token.actor) {
        await ensureManeuverItemsOnActor(token.actor);
      }
    }
  }
}

function resolveActorToken(actor: any): any {
  if (actor.isToken && actor.token?.object) {
    return actor.token.object;
  }
  const controlled = (canvas as any).tokens?.controlled || [];
  const selectedToken = controlled.find(
    (t: any) => t.actor?.id === actor.id || t.document?.actorId === actor.id
  );
  if (selectedToken) return selectedToken;

  const activeTokens = actor.getActiveTokens?.() || [];
  if (activeTokens.length > 0 && activeTokens[0]) {
    return activeTokens[0].object ?? activeTokens[0];
  }

  const sceneToken = (canvas as any).tokens?.placeables?.find(
    (t: any) => t.actor?.id === actor.id || t.document?.actorId === actor.id
  );
  if (sceneToken) return sceneToken;

  return null;
}

function getTokenBounds(token: any): TokenBounds {
  const doc = token.document ?? token;
  return {
    x: doc.x,
    y: doc.y,
    width: doc.width ?? 1,
    height: doc.height ?? 1,
  };
}

async function promptVisibilityDialog(
  maneuverName: string,
  targetName: string
): Promise<string | null> {
  const currentRollMode =
    (game.settings as any)?.get?.("core", "rollMode") ||
    (ui as any)?.chat?.rollMode ||
    "publicroll";

  return new Promise((resolve) => {
    const content = `
      <form class="et-maneuver-visibility-form et-dialog-body">
        <p>${UI_TEXT.visibilityPromptIntro(maneuverName, targetName)}</p>
        <div class="et-dialog-form-group">
          <label class="et-label">${UI_TEXT.visibilityModeLabel}</label>
          <select name="rollMode" class="et-select">
            <option value="publicroll" ${currentRollMode === "publicroll" ? "selected" : ""}>${UI_TEXT.visibilityOptions.publicroll}</option>
            <option value="gmroll" ${currentRollMode === "gmroll" ? "selected" : ""}>${UI_TEXT.visibilityOptions.gmroll}</option>
            <option value="blindroll" ${currentRollMode === "blindroll" ? "selected" : ""}>${UI_TEXT.visibilityOptions.blindroll}</option>
            <option value="selfroll" ${currentRollMode === "selfroll" ? "selected" : ""}>${UI_TEXT.visibilityOptions.selfroll}</option>
          </select>
        </div>
      </form>
    `;

    new (Dialog as any)(
      {
        title: UI_TEXT.visibilityDialogTitle(maneuverName),
        content,
        buttons: {
          confirm: {
            icon: '<i class="fas fa-dice-d20"></i>',
            label: UI_TEXT.visibilityConfirmLabel,
            callback: (html: any) => {
              const form = html.find("select[name='rollMode']");
              resolve(form.val() || currentRollMode);
            },
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: UI_TEXT.visibilityCancelLabel,
            callback: () => resolve(null),
          },
        },
        default: "confirm",
        close: () => resolve(null),
      },
      { classes: ["et-dialog"] }
    ).render(true);
  });
}

interface DefenseDialogOutcome {
  skill: "ath" | "acr";
  reason: "choice" | "timeout" | "dismissed";
}

async function showDefenseSelectionDialog(
  maneuverId: string,
  maneuverName: string,
  attackerName: string,
  targetActor: any
): Promise<DefenseDialogOutcome> {
  const athMod = targetActor.system?.skills?.ath?.total ?? targetActor.system?.skills?.ath?.mod ?? 0;
  const acrMod = targetActor.system?.skills?.acr?.total ?? targetActor.system?.skills?.acr?.mod ?? 0;

  const athSign = athMod >= 0 ? `+${athMod}` : `${athMod}`;
  const acrSign = acrMod >= 0 ? `+${acrMod}` : `${acrMod}`;
  const defaultSkill = selectFallbackDefenseSkill(athMod, acrMod);

  return new Promise((resolve) => {
    let resolved = false;
    let silentClose = false;
    let timerInterval: any = null;
    let secondsLeft = Math.floor(DEFENSE_TIMEOUT_MS / 1000);
    const timerSpanId = `et-seconds-${maneuverId}`;

    let dialogHandle: { closeSilently: () => void } | null = null;

    const safeResolve = (outcome: DefenseDialogOutcome) => {
      if (resolved) return;
      resolved = true;
      if (timerInterval) clearInterval(timerInterval);
      if (dialogHandle) {
        const handles = activeDefenseDialogs.get(maneuverId);
        if (handles) {
          handles.delete(dialogHandle);
          if (handles.size === 0) activeDefenseDialogs.delete(maneuverId);
        }
      }
      resolve(outcome);
    };

    const fallbackLabel =
      defaultSkill === "acr" ? UI_TEXT.skillAcrobatics : UI_TEXT.skillAthletics;

    const content = `
      <div class="et-dialog-body">
        <p class="et-dialog-lead">
          ${UI_TEXT.defensePromptLead(attackerName, maneuverName)}
        </p>
        <p class="et-dialog-subtitle">${UI_TEXT.defensePromptSubtitle}</p>
        <div id="et-defense-timer" class="et-dialog-timer">
          ${UI_TEXT.defenseTimerPrefix} <span id="${timerSpanId}">${secondsLeft}</span>s ${UI_TEXT.defenseTimerFallback(fallbackLabel)}
        </div>
      </div>
    `;

    const dialog = new (Dialog as any)(
      {
        title: UI_TEXT.defenseDialogTitle(maneuverName),
        content,
        buttons: {
          athletics: {
            icon: '<i class="fas fa-fist-raised"></i>',
            label: UI_TEXT.defenseButtonAthletics(athSign),
            callback: () => safeResolve({ skill: "ath", reason: "choice" }),
          },
          acrobatics: {
            icon: '<i class="fas fa-running"></i>',
            label: UI_TEXT.defenseButtonAcrobatics(acrSign),
            callback: () => safeResolve({ skill: "acr", reason: "choice" }),
          },
        },
        default: defaultSkill === "acr" ? "acrobatics" : "athletics",
        close: () => safeResolve({ skill: defaultSkill, reason: "dismissed" }),
      },
      { classes: ["et-dialog"] }
    );

    dialogHandle = {
      closeSilently: () => {
        if (resolved || silentClose) return;
        silentClose = true;
        if (timerInterval) clearInterval(timerInterval);
        safeResolve({ skill: defaultSkill, reason: "dismissed" });
        dialog.close?.();
      },
    };
    let handles = activeDefenseDialogs.get(maneuverId);
    if (!handles) {
      handles = new Set();
      activeDefenseDialogs.set(maneuverId, handles);
    }
    handles.add(dialogHandle);

    dialog.render(true);

    timerInterval = setInterval(() => {
      secondsLeft--;
      const el =
        typeof document !== "undefined" ? document.getElementById(timerSpanId) : null;
      if (el) el.textContent = `${secondsLeft}`;
      if (secondsLeft <= 0) {
        clearInterval(timerInterval);
        safeResolve({ skill: defaultSkill, reason: "timeout" });
        dialog.close?.();
      }
    }, 1000);
  });
}

/**
 * Prompts all active OWNER players and all active GMs to choose a defensive skill,
 * resolving as soon as any eligible recipient selects Athletics or Acrobatics.
 */
export async function requestDefenseSkill(
  maneuverId: string,
  maneuverType: ManeuverType,
  attackerName: string,
  targetToken: any
): Promise<"ath" | "acr"> {
  const targetActor = targetToken.actor;
  const athMod = targetActor.system?.skills?.ath?.total ?? targetActor.system?.skills?.ath?.mod ?? 0;
  const acrMod = targetActor.system?.skills?.acr?.total ?? targetActor.system?.skills?.acr?.mod ?? 0;
  const defaultSkill = selectFallbackDefenseSkill(athMod, acrMod);

  const rawUsers = (game as any)?.users;
  const activeUsers: any[] = rawUsers
    ? Array.from(rawUsers).filter((u: any) => Boolean(u?.active))
    : [];
  const recipientIdSet = new Set(
    resolveDefensePromptRecipientIds(activeUsers, targetActor?.ownership)
  );
  for (const user of activeUsers) {
    if (user?.id && targetActor?.testUserPermission?.(user, "OWNER")) {
      recipientIdSet.add(user.id);
    }
  }

  const currentUser = (game as any)?.user;
  const shouldShowLocally =
    isDefensePromptRecipient(currentUser, targetActor?.ownership) ||
    Boolean(targetActor?.isOwner);
  const remoteRecipientIds = Array.from(recipientIdSet).filter((id) => id !== currentUser?.id);
  const hasRemoteRecipients = remoteRecipientIds.length > 0;

  if (!shouldShowLocally && !hasRemoteRecipients) {
    return defaultSkill;
  }

  return new Promise((resolve) => {
    let settled = false;

    const finish = (skill: "ath" | "acr"): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);
      pendingDefenseResolvers.delete(maneuverId);
      closeActiveDefenseDialogs(maneuverId);
      resolve(skill);
    };

    const timeoutHandle = setTimeout(() => {
      if (hasRemoteRecipients) {
        (game.socket as any)?.emit(`module.${MODULE_ID}`, {
          action: SOCKET_ACTION_DEFENSE_RESPONSE,
          maneuverId,
          chosenSkill: defaultSkill,
        } satisfies ManeuverSocketPayload);
      }
      finish(defaultSkill);
    }, DEFENSE_TIMEOUT_MS + DEFENSE_SOCKET_BUFFER_MS);

    pendingDefenseResolvers.set(maneuverId, finish);

    if (hasRemoteRecipients) {
      const payload: ManeuverSocketPayload = {
        action: SOCKET_ACTION_DEFENSE_PROMPT,
        maneuverId,
        maneuverType,
        attackerName,
        targetName: targetToken.name,
        targetTokenId: targetToken.id,
        targetActorUuid: targetActor.uuid,
      };
      console.log(
        `${MODULE_TITLE} | [Maneuvers] Emitting defense prompt ${maneuverId} (local=${shouldShowLocally}, remoteRecipients=${remoteRecipientIds.join(",")})`
      );
      (game.socket as any)?.emit(`module.${MODULE_ID}`, payload);
    }

    if (shouldShowLocally) {
      const def = MANEUVER_DEFINITIONS[maneuverType];
      void showDefenseSelectionDialog(maneuverId, def.name, attackerName, targetActor).then(
        (outcome) => {
          if (settled) return;
          if (outcome.reason === "choice" || outcome.reason === "timeout") {
            if (hasRemoteRecipients) {
              (game.socket as any)?.emit(`module.${MODULE_ID}`, {
                action: SOCKET_ACTION_DEFENSE_RESPONSE,
                maneuverId,
                chosenSkill: outcome.skill,
              } satisfies ManeuverSocketPayload);
            }
            finish(outcome.skill);
          } else if (!hasRemoteRecipients) {
            finish(outcome.skill);
          }
        }
      );
    }
  });
}

async function playManeuverEffects(
  maneuverType: ManeuverType,
  _attackerToken: any,
  targetToken: any
): Promise<void> {
  const isEnabled = (game.settings as any)?.get(MODULE_ID, SETTING_MANEUVER_EFFECTS) ?? true;
  if (!isEnabled) return;
  if (typeof Sequence === "undefined") return;

  try {
    const sequence = new Sequence();

    if (maneuverType === "grapple") {
      sequence
        .effect()
        .file(MANEUVER_VFX.grappleFile)
        .atLocation(targetToken)
        .scaleToObject(MANEUVER_VFX.grappleScale)
        .duration(MANEUVER_VFX.grappleDurationMs);
    } else if (maneuverType === "shove") {
      sequence
        .effect()
        .file(MANEUVER_VFX.shoveFile)
        .atLocation(targetToken)
        .scaleToObject(MANEUVER_VFX.shoveScale)
        .duration(MANEUVER_VFX.shoveDurationMs);
      sequence.canvasPan().shake({
        duration: MANEUVER_VFX.shoveShakeDurationMs,
        strength: MANEUVER_VFX.shoveShakeStrength,
        rotation: false,
      });
    } else if (maneuverType === "disarm") {
      sequence
        .sound()
        .file(MANEUVER_VFX.disarmSound)
        .volume(MANEUVER_VFX.disarmVolume);
    }

    await sequence.play();
  } catch (err) {
    console.warn(`${MODULE_TITLE} | Failed to play maneuver Sequencer effect:`, err);
  }
}

async function applyConditionToActor(
  actor: any,
  coreStatusId: string,
  dfredsName: string
): Promise<void> {
  const dfreds = (game as any)?.dfreds?.effectInterface;
  if (dfreds) {
    try {
      const hasEffect = await dfreds.hasEffect({ effectName: dfredsName, uuid: actor.uuid });
      if (!hasEffect) {
        await dfreds.addEffect({ effectName: dfredsName, uuid: actor.uuid });
        return;
      }
    } catch (err) {
      console.warn(
        `${MODULE_TITLE} | DFreds failed to apply ${dfredsName}, falling back to native status:`,
        err
      );
    }
  }

  try {
    if (actor.toggleStatusEffect) {
      await actor.toggleStatusEffect(coreStatusId, { active: true });
    }
  } catch (err) {
    console.error(`${MODULE_TITLE} | Error applying status ${coreStatusId}:`, err);
  }
}

async function executeShoveOutcome(
  attackerToken: any,
  targetToken: any,
  attackerName: string,
  targetName: string
): Promise<void> {
  return new Promise((resolve) => {
    new (Dialog as any)(
      {
        title: UI_TEXT.shoveDialogTitle,
        content: `<div class="et-dialog-body">${UI_TEXT.shoveDialogPrompt(targetName)}</div>`,
        buttons: {
          prone: {
            icon: '<i class="fas fa-bed"></i>',
            label: UI_TEXT.shoveProneButton,
            callback: async () => {
              await applyConditionToActor(targetToken.actor, "prone", "Prone");
              await ChatMessage.create({
                speaker: ChatMessage.getSpeaker({ token: attackerToken }),
                content: `<div class="et-maneuver-card">
                  <header class="et-card-header">
                    <h3 class="et-card-title">${UI_TEXT.shoveSuccessTitle}</h3>
                  </header>
                  <div class="et-card-body">
                    <p>${UI_TEXT.shoveProneBody(attackerName, targetName)}</p>
                  </div>
                </div>`,
              });
              resolve();
            },
          },
          push: {
            icon: '<i class="fas fa-arrow-right"></i>',
            label: UI_TEXT.shovePushButton,
            callback: async () => {
              const gridSize = (canvas as any)?.grid?.size || DEFAULT_GRID_SIZE;
              const feetPerGrid = (canvas as any)?.grid?.distance || DEFAULT_FEET_PER_GRID;

              const attackerCenter = {
                x: attackerToken.document.x + (attackerToken.document.width * gridSize) / 2,
                y: attackerToken.document.y + (attackerToken.document.height * gridSize) / 2,
              };
              const targetCenter = {
                x: targetToken.document.x + (targetToken.document.width * gridSize) / 2,
                y: targetToken.document.y + (targetToken.document.height * gridSize) / 2,
              };

              const destCenter = calculatePushVector(
                attackerCenter,
                targetCenter,
                gridSize,
                feetPerGrid
              );

              let hasCollision = false;
              try {
                if (typeof (Ray as any) !== "undefined" && (canvas as any)?.walls?.checkCollision) {
                  const ray = new (Ray as any)(targetCenter, destCenter);
                  hasCollision = (canvas as any).walls.checkCollision(ray, {
                    type: "move",
                    mode: "any",
                  });
                }
              } catch (err) {
                console.warn(`${MODULE_TITLE} | Error checking wall collision:`, err);
              }

              if (hasCollision) {
                (ui as any).notifications?.warn(UI_TEXT.shoveCollisionWarn(targetName));
                await ChatMessage.create({
                  speaker: ChatMessage.getSpeaker({ token: attackerToken }),
                  content: `<div class="et-maneuver-card">
                    <header class="et-card-header">
                      <h3 class="et-card-title">${UI_TEXT.shoveCollisionTitle}</h3>
                    </header>
                    <div class="et-card-body">
                      <p>${UI_TEXT.shoveCollisionBody(attackerName, targetName)}</p>
                    </div>
                  </div>`,
                });
              } else {
                const targetDocX = destCenter.x - (targetToken.document.width * gridSize) / 2;
                const targetDocY = destCenter.y - (targetToken.document.height * gridSize) / 2;

                try {
                  await targetToken.document.update({ x: targetDocX, y: targetDocY });
                } catch (moveErr) {
                  console.error(`${MODULE_TITLE} | Error shifting token position:`, moveErr);
                }

                await ChatMessage.create({
                  speaker: ChatMessage.getSpeaker({ token: attackerToken }),
                  content: `<div class="et-maneuver-card">
                    <header class="et-card-header">
                      <h3 class="et-card-title">${UI_TEXT.shoveSuccessTitle}</h3>
                    </header>
                    <div class="et-card-body">
                      <p>${UI_TEXT.shovePushBody(attackerName, targetName)}</p>
                    </div>
                  </div>`,
                });
              }
              resolve();
            },
          },
        },
        default: "prone",
      },
      { classes: ["et-dialog"] }
    ).render(true);
  });
}

/**
 * Executes the full combat maneuver workflow when a maneuver item is used.
 */
export async function executeManeuverWorkflow(item: any, actor: any): Promise<boolean> {
  const maneuverType = getManeuverTypeFromItem(item);
  if (!maneuverType) return true;

  const maneuverDef = MANEUVER_DEFINITIONS[maneuverType];
  console.log(`${MODULE_TITLE} | [Maneuvers] Starting ${maneuverDef.name} workflow for ${actor.name}`);

  const targets = Array.from((game.user as any)?.targets || []);
  if (targets.length !== 1) {
    (ui as any).notifications?.warn(UI_TEXT.selectSingleTargetWarn(maneuverDef.name));
    return false;
  }

  const targetToken: any = targets[0];
  const targetActor: any = targetToken.actor;

  if (!targetActor) {
    (ui as any).notifications?.warn(UI_TEXT.invalidTargetActorWarn);
    return false;
  }

  const attackerToken = resolveActorToken(actor);
  if (!attackerToken) {
    (ui as any).notifications?.warn(UI_TEXT.missingAttackerTokenWarn);
    return false;
  }

  const gridSize = (canvas as any)?.grid?.size || DEFAULT_GRID_SIZE;
  const feetPerGrid = (canvas as any)?.grid?.distance || DEFAULT_FEET_PER_GRID;

  const attackerBounds = getTokenBounds(attackerToken);
  const targetBounds = getTokenBounds(targetToken);

  const distanceFeet = measureMinDistanceChebyshev(
    attackerBounds,
    targetBounds,
    gridSize,
    feetPerGrid
  );

  const attackerCreature = {
    size: normalizeCreatureSize(actor.system?.traits?.size),
    bounds: attackerBounds,
  };
  const targetCreature = {
    size: normalizeCreatureSize(targetActor.system?.traits?.size),
    bounds: targetBounds,
  };

  const validation = validateManeuverPrerequisites(
    attackerCreature,
    targetCreature,
    maneuverType,
    distanceFeet,
    gridSize,
    feetPerGrid
  );

  if (!validation.valid) {
    (ui as any).notifications?.warn(validation.reason);
    return false;
  }

  const selectedRollMode = await promptVisibilityDialog(maneuverDef.name, targetToken.name);
  if (!selectedRollMode) {
    console.log(`${MODULE_TITLE} | [Maneuvers] User cancelled maneuver.`);
    return false;
  }

  const maneuverId = foundry.utils.randomID();
  const chosenSkill = await requestDefenseSkill(
    maneuverId,
    maneuverType,
    actor.name,
    targetToken
  );

  console.log(`${MODULE_TITLE} | [Maneuvers] Defender selected skill: ${chosenSkill}`);

  const contestOutcome = await requestContestedSkillRoll(
    {
      attackerActorUuid: actor.uuid,
      attackerTokenId: attackerToken.id,
      attackerSkill: "ath",
      defenderActorUuid: targetActor.uuid,
      defenderTokenId: targetToken.id,
      defenderSkill: chosenSkill,
      rollMode: selectedRollMode,
      flavor: `${maneuverDef.name}: ${actor.name} vs ${targetToken.name}`,
    },
    { attacker: actor, defender: targetActor }
  );

  if (contestOutcome.cancelled) {
    console.log(`${MODULE_TITLE} | [Maneuvers] Contested roll was cancelled.`);
    return false;
  }

  const attackerTotal = contestOutcome.attackerTotal;
  const defenderTotal = contestOutcome.defenderTotal;

  const winner = determineContestWinner(attackerTotal, defenderTotal);
  console.log(
    `${MODULE_TITLE} | [Maneuvers] Contest result: Attacker ${attackerTotal} vs Defender ${defenderTotal} => Winner: ${winner}`
  );

  if (winner === "defender") {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ token: targetToken }),
      content: `<div class="et-maneuver-card">
        <header class="et-card-header">
          <h3 class="et-card-title">${UI_TEXT.resistedTitle}</h3>
        </header>
        <div class="et-card-body">
          <p>${UI_TEXT.resistedBody(targetToken.name, maneuverDef.name, actor.name)}</p>
        </div>
        <div class="et-card-roll-result">
          ${UI_TEXT.resistedOutcome(defenderTotal, attackerTotal)}
        </div>
      </div>`,
    });
    return false;
  }

  await playManeuverEffects(maneuverType, attackerToken, targetToken);

  if (maneuverType === "grapple") {
    await applyConditionToActor(targetActor, "grappled", "Grappled");
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ token: attackerToken }),
      content: `<div class="et-maneuver-card">
        <header class="et-card-header">
          <h3 class="et-card-title">${UI_TEXT.grappleSuccessTitle}</h3>
        </header>
        <div class="et-card-body">
          <p>${UI_TEXT.grappleSuccessBody(actor.name, targetToken.name)}</p>
        </div>
        <div class="et-card-roll-result">
          ${UI_TEXT.grappleSuccessEffect}
        </div>
      </div>`,
    });
  } else if (maneuverType === "shove") {
    await executeShoveOutcome(attackerToken, targetToken, actor.name, targetToken.name);
  } else if (maneuverType === "disarm") {
    const equippedWeapon = targetActor.items?.find(
      (i: any) => i.type === "weapon" && i.system?.equipped
    );
    const weaponName = equippedWeapon?.name ?? UI_TEXT.disarmFallbackWeapon;

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ token: attackerToken }),
      content: `
        <div class="et-maneuver-card et-variant-disarm">
          <header class="et-card-header">
            <h3 class="et-card-title">${UI_TEXT.disarmSuccessTitle}</h3>
          </header>
          <div class="et-card-body">
            <p>${UI_TEXT.disarmSuccessBody(actor.name, targetToken.name)}</p>
          </div>
          <div class="et-card-roll-result">
            ${UI_TEXT.disarmWeaponDropped(weaponName)}
          </div>
          <footer class="et-card-footer">
            ${UI_TEXT.disarmHitlNotice}
          </footer>
        </div>
      `,
    });
  }

  return false;
}

/**
 * Toggles audiovisual effects for combat maneuvers (P-004 reversibility).
 */
export function toggleManeuverEffects(): boolean {
  const current = (game.settings as any)?.get(MODULE_ID, SETTING_MANEUVER_EFFECTS) ?? true;
  const next = !current;
  (game.settings as any)?.set(MODULE_ID, SETTING_MANEUVER_EFFECTS, next);
  console.log(`${MODULE_TITLE} | Maneuver audiovisual effects: ${next ? "ENABLED" : "DISABLED"}`);
  return next;
}

async function resolveTargetActorFromSocketPayload(data: ManeuverSocketPayload): Promise<any> {
  if (data.targetTokenId) {
    const tokenActor = (canvas as any)?.tokens?.get?.(data.targetTokenId)?.actor;
    if (tokenActor) return tokenActor;
  }
  if (data.targetActorUuid) {
    if (typeof (globalThis as any).fromUuid === "function") {
      try {
        const doc = await (globalThis as any).fromUuid(data.targetActorUuid);
        if (doc?.actor) return doc.actor;
        if (doc) return doc;
      } catch {
        // Ignore and try synchronous lookup below
      }
    }
    if (typeof (globalThis as any).fromUuidSync === "function") {
      const syncDoc = (globalThis as any).fromUuidSync(data.targetActorUuid);
      if (syncDoc?.actor) return syncDoc.actor;
      if (syncDoc) return syncDoc;
    }
  }
  return null;
}

/**
 * Attaches the combat maneuver socket listener to coordinate defense prompts across clients.
 */
export function attachManeuverSocketListener(forceReattach = false): void {
  if (maneuverSocketListenerAttached && !forceReattach) return;
  const socket = (game as any)?.socket;
  if (!socket?.on) return;

  maneuverSocketListenerAttached = true;

  socket.on(`module.${MODULE_ID}`, async (data: ManeuverSocketPayload) => {
    if (!data || !data.action) return;

    if (data.action === SOCKET_ACTION_DEFENSE_PROMPT) {
      const targetActor = await resolveTargetActorFromSocketPayload(data);
      const currentUser = (game as any)?.user;
      const isEligible =
        isDefensePromptRecipient(currentUser, targetActor?.ownership) ||
        Boolean(targetActor?.isOwner);

      console.log(
        `${MODULE_TITLE} | [Maneuvers] Received defense prompt ${data.maneuverId} (user=${currentUser?.id}, eligible=${isEligible}, actor=${targetActor?.name ?? "missing"})`
      );

      if (!targetActor || !isEligible) return;

      const maneuverType = data.maneuverType || "grapple";
      const maneuverDef = MANEUVER_DEFINITIONS[maneuverType];
      const outcome = await showDefenseSelectionDialog(
        data.maneuverId,
        maneuverDef.name,
        data.attackerName || UI_TEXT.defaultAttackerName,
        targetActor
      );

      if (outcome.reason === "choice") {
        const responsePayload: ManeuverSocketPayload = {
          action: SOCKET_ACTION_DEFENSE_RESPONSE,
          maneuverId: data.maneuverId,
          chosenSkill: outcome.skill,
        };
        (game.socket as any)?.emit(`module.${MODULE_ID}`, responsePayload);
      }
    } else if (data.action === SOCKET_ACTION_DEFENSE_RESPONSE) {
      closeActiveDefenseDialogs(data.maneuverId);
      const resolver = pendingDefenseResolvers.get(data.maneuverId);
      if (resolver && data.chosenSkill) {
        pendingDefenseResolvers.delete(data.maneuverId);
        resolver(data.chosenSkill);
      }
    }
  });
}

/**
 * Resets internal maneuver socket and dialog state (intended for automated tests).
 */
export function resetManeuverSocketState(): void {
  pendingDefenseResolvers.clear();
  for (const maneuverId of Array.from(activeDefenseDialogs.keys())) {
    closeActiveDefenseDialogs(maneuverId);
  }
  activeDefenseDialogs.clear();
  maneuverSocketListenerAttached = false;
}

/**
 * Registers the Combat Maneuvers feature into Foundry VTT lifecycle hooks.
 */
export function registerCombatManeuvers(): void {
  console.log(`${MODULE_TITLE} | Registering Combat Maneuvers automation`);

  (game.settings as any).register(MODULE_ID, SETTING_MANEUVER_EFFECTS, {
    name: UI_TEXT.settingEffectsName,
    hint: UI_TEXT.settingEffectsHint,
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
  });

  attachManeuverSocketListener();

  Hooks.once("ready", async () => {
    attachManeuverSocketListener();
    await syncManeuversOnAllActors();
  });

  (Hooks as any).on("canvasReady", async () => {
    if (!(game.user as any)?.isGM) return;
    if ((canvas as any)?.tokens?.placeables) {
      for (const token of (canvas as any).tokens.placeables) {
        if (token.actor) {
          await ensureManeuverItemsOnActor(token.actor);
        }
      }
    }
  });

  (Hooks as any).on("renderApplication", async (app: any) => {
    const actor = app.document?.documentName === "Actor" ? app.document : (app.actor ?? null);
    if (actor && actor.isOwner) {
      await ensureManeuverItemsOnActor(actor);
    }
  });

  for (const hookName of SHEET_RENDER_HOOKS) {
    (Hooks as any).on(hookName, async (app: any, _html: any, data: any) => {
      const actor = app.document ?? app.actor ?? data?.actor ?? data?.document ?? null;
      if (actor && actor.isOwner) {
        await ensureManeuverItemsOnActor(actor);
      }
    });
  }

  (Hooks as any).on("dnd5e.preUseItem", (item: any) => {
    if (isManeuverItem(item)) {
      console.log(`${MODULE_TITLE} | [Maneuvers] Intercepted dnd5e.preUseItem`);
      executeManeuverWorkflow(item, item.actor);
      return false;
    }
  });

  (Hooks as any).on("dnd5e.preUseActivity", (activity: any) => {
    if (isManeuverItem(activity?.item)) {
      console.log(`${MODULE_TITLE} | [Maneuvers] Intercepted dnd5e.preUseActivity`);
      executeManeuverWorkflow(activity.item, activity.item.actor);
      return false;
    }
  });

  (Hooks as any).on("midi-qol.preItemRoll", (workflow: any) => {
    if (isManeuverItem(workflow?.item)) {
      console.log(`${MODULE_TITLE} | [Maneuvers] Intercepted midi-qol.preItemRoll`);
      executeManeuverWorkflow(workflow.item, workflow.item.actor);
      return false;
    }
  });
}
