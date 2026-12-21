import { MODULE_ID, MODULE_TITLE } from "../../constants";
import { requestSingleCheck } from "../roll-dispatcher";
import { measureMinDistanceChebyshev, type TokenBounds } from "../solitude/rules";
import {
  DEFAULT_FEET_PER_GRID,
  DEFAULT_GRID_SIZE,
  DEFAULT_INT_DISADV_ICON,
  DEFAULT_MACRO_IMG,
  DEFAULT_STUDY_ADV_ICON,
  DEFAULT_SUMMON_SOUND,
  DEFAULT_TEMPLATE_ACTOR_IMG,
  KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG,
  KNOWLEDGE_REVOLT_INSTANCE_FLAG,
  KNOWLEDGE_REVOLT_INT_DISADV_FLAG,
  KNOWLEDGE_REVOLT_MACRO_COMMAND,
  KNOWLEDGE_REVOLT_MACRO_FLAG,
  KNOWLEDGE_REVOLT_STUDY_ADV_FLAG,
  KNOWLEDGE_REVOLT_TEMPLATE_FLAG,
  ROLL_TABLE_ENTRY_TITLE,
  SETTING_ENABLE_VFX,
  SETTING_SUMMON_SOUND,
  SETTING_TOKEN_IMG,
  UI_TEXT,
} from "./config";
import {
  buildCreatorTacticalIntelSummary,
  buildKnowledgeRevoltActorUpdate,
  buildKnowledgeRevoltCardHtml,
  buildKnowledgeRevoltItems,
  canTriggerRevealingWhispers,
  computeKnowledgeRevoltStats,
  computeSummonInitiative,
  findNearestUnoccupiedGridPosition,
  getDismissalReasonText,
  shouldDismissKnowledgeRevolt,
  type CreatorSnapshot,
  type CreatorTacticalIntelInput,
  type DismissalReason,
  type KnowledgeRevoltControlAction,
  type KnowledgeRevoltStats,
  type OccupiedTokenRect,
} from "./rules";

declare const Sequence: any;

export interface KnowledgeRevoltInstanceMeta {
  instanceId: string;
  creatorActorId: string;
  creatorTokenId: string;
  combatId: string | null;
  stats: KnowledgeRevoltStats;
  whispersUsedRound: number | null;
}

export interface SummonKnowledgeRevoltOptions {
  creatorToken?: any;
  creatorActor?: any;
  scene?: any;
  interactive?: boolean;
}

export interface SummonKnowledgeRevoltResult {
  instanceId: string;
  tokenDoc: any;
  stats: KnowledgeRevoltStats;
}

export interface KnowledgeRevoltReference {
  instanceId: string;
  sceneId?: string;
  tokenId?: string;
  creatorActorId?: string;
}

const dismissedInstances = new Set<string>();
const recentControlExecutions = new Map<string, number>();
const CONTROL_DEBOUNCE_MS = 400;
let clickListenerRegistered = false;

function getGmWhisperRecipients(): any[] {
  if (typeof (ChatMessage as any)?.getWhisperRecipients === "function") {
    return (ChatMessage as any).getWhisperRecipients("GM");
  }
  const users = (game.users as any)?.contents ?? [];
  return users.filter((u: any) => Boolean(u?.isGM)).map((u: any) => u.id);
}

/**
 * Resolves the Knowledge Revolt control action type from an embedded item's flag or identifier.
 */
export function getKnowledgeRevoltControlAction(item: any): KnowledgeRevoltControlAction | null {
  if (!item) return null;
  const flag =
    item.getFlag?.(MODULE_ID, KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG) ??
    item.flags?.[MODULE_ID]?.[KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG];
  if (flag === "mental-challenge" || flag === "study-grappled" || flag === "dismiss") {
    return flag;
  }
  const identifier = item.system?.identifier;
  if (identifier === "knowledge-revolt-mental-challenge") return "mental-challenge";
  if (identifier === "knowledge-revolt-study-grappled") return "study-grappled";
  if (identifier === "knowledge-revolt-dismiss") return "dismiss";
  return null;
}

function generateId(): string {
  return (
    (globalThis as any).foundry?.utils?.randomID?.() ??
    `kr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  );
}

function getSettingSafe<T>(key: string, fallback: T): T {
  try {
    const val = (game.settings as any)?.get?.(MODULE_ID, key);
    return val !== undefined && val !== null && val !== "" ? (val as T) : fallback;
  } catch {
    return fallback;
  }
}

function isPrimaryActiveGm(): boolean {
  if (!(game.user as any)?.isGM) return false;
  const activeGm = (game.users as any)?.activeGM;
  if (activeGm && activeGm.id && (game.user as any)?.id) {
    return activeGm.id === (game.user as any).id;
  }
  return true;
}

function hasStatus(actor: any, statusId: string): boolean {
  if (!actor) return false;
  if (actor.statuses && typeof actor.statuses.has === "function") {
    if (actor.statuses.has(statusId)) return true;
  }
  const effects = actor.effects?.contents ?? actor.effects ?? [];
  if (Array.isArray(effects) || typeof effects[Symbol.iterator] === "function") {
    for (const eff of effects) {
      if (eff?.disabled) continue;
      if (eff?.statuses?.has?.(statusId)) return true;
      const nameLower = String(eff?.name ?? eff?.label ?? "").toLowerCase();
      if (statusId === "grappled" && (nameLower.includes("grappled") || nameLower.includes("agarrad"))) {
        return true;
      }
      if (
        statusId === "incapacitated" &&
        (nameLower.includes("incapacitated") || nameLower.includes("incapacitad"))
      ) {
        return true;
      }
    }
  }
  return false;
}

function getActorHp(actor: any): number {
  const val = Number(actor?.system?.attributes?.hp?.value);
  return Number.isFinite(val) ? val : 0;
}

function extractCreatorSnapshot(actor: any): CreatorSnapshot {
  const rawLevel =
    actor?.system?.details?.level ??
    (typeof actor?.system?.details?.cr === "number" ? Math.max(1, Math.round(actor.system.details.cr)) : 1);
  const level = Math.max(1, Number(rawLevel) || 1);
  const prof = Number(actor?.system?.attributes?.prof) || Math.ceil(level / 4) + 1;
  const intScore = Number(actor?.system?.abilities?.int?.value ?? 10);
  const wisScore = Number(actor?.system?.abilities?.wis?.value ?? 10);

  return {
    actorId: actor?.id ?? "",
    name: actor?.name ?? "Conjurador",
    level,
    prof,
    intScore,
    wisScore,
  };
}

function extractCreatorTacticalIntel(actor: any): CreatorTacticalIntelInput {
  const spellSlots: Array<{ level: number; value: number; max: number }> = [];
  const spellsObj = actor?.system?.spells ?? {};
  for (let lvl = 1; lvl <= 9; lvl += 1) {
    const slot = spellsObj[`spell${lvl}`];
    if (slot && Number(slot.max) > 0) {
      spellSlots.push({
        level: lvl,
        value: Number(slot.value ?? 0),
        max: Number(slot.max ?? 0),
      });
    }
  }
  if (spellsObj.pact && Number(spellsObj.pact.max) > 0) {
    spellSlots.push({
      level: Number(spellsObj.pact.level ?? 1),
      value: Number(spellsObj.pact.value ?? 0),
      max: Number(spellsObj.pact.max ?? 0),
    });
  }

  const drVal = actor?.system?.traits?.dr?.value;
  const diVal = actor?.system?.traits?.di?.value;
  const toStringList = (raw: any): string[] => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map(String);
    if (typeof raw[Symbol.iterator] === "function") return Array.from(raw).map(String);
    return [];
  };

  const saves: Record<string, number> = {};
  const abilities = actor?.system?.abilities ?? {};
  for (const key of ["str", "dex", "con", "int", "wis", "cha"]) {
    const saveVal = abilities[key]?.save?.value ?? abilities[key]?.save;
    if (typeof saveVal === "number" && Number.isFinite(saveVal)) {
      saves[key] = saveVal;
    } else if (typeof abilities[key]?.mod === "number") {
      saves[key] = abilities[key].mod;
    }
  }

  return {
    spellSlots,
    resistances: toStringList(drVal),
    immunities: toStringList(diVal),
    saves,
  };
}

function getTokenDocumentRect(tokenDoc: any, gridSize: number): OccupiedTokenRect {
  const x = Number(tokenDoc?.x ?? tokenDoc?.document?.x ?? 0);
  const y = Number(tokenDoc?.y ?? tokenDoc?.document?.y ?? 0);
  const wCells = Number(tokenDoc?.width ?? tokenDoc?.document?.width ?? 1);
  const hCells = Number(tokenDoc?.height ?? tokenDoc?.document?.height ?? 1);
  return {
    x,
    y,
    width: wCells * gridSize,
    height: hCells * gridSize,
  };
}

function measureTokensDistanceFt(tokenA: any, tokenB: any, scene: any): number {
  const gridSize = Number(scene?.grid?.size ?? (canvas as any)?.grid?.size ?? DEFAULT_GRID_SIZE);
  const feetPerGrid = Number(
    scene?.grid?.distance ?? (canvas as any)?.grid?.distance ?? DEFAULT_FEET_PER_GRID
  );
  const docA = tokenA?.document ?? tokenA;
  const docB = tokenB?.document ?? tokenB;
  const boundsA: TokenBounds = {
    x: Number(docA?.x ?? 0),
    y: Number(docA?.y ?? 0),
    width: Number(docA?.width ?? 1),
    height: Number(docA?.height ?? 1),
  };
  const boundsB: TokenBounds = {
    x: Number(docB?.x ?? 0),
    y: Number(docB?.y ?? 0),
    width: Number(docB?.width ?? 1),
    height: Number(docB?.height ?? 1),
  };
  return measureMinDistanceChebyshev(boundsA, boundsB, gridSize, feetPerGrid);
}

function getSceneTokens(scene: any): any[] {
  const tokens = scene?.tokens?.contents ?? scene?.tokens ?? [];
  return Array.isArray(tokens) ? tokens : Array.from(tokens);
}

function getInstanceMetaFromToken(tokenDoc: any): KnowledgeRevoltInstanceMeta | null {
  const doc = tokenDoc?.document ?? tokenDoc;
  const meta =
    doc?.getFlag?.(MODULE_ID, KNOWLEDGE_REVOLT_INSTANCE_FLAG) ??
    doc?.flags?.[MODULE_ID]?.[KNOWLEDGE_REVOLT_INSTANCE_FLAG];
  if (!meta || !meta.instanceId) return null;
  return meta as KnowledgeRevoltInstanceMeta;
}

function findSceneAndTokenByRef(ref: KnowledgeRevoltReference): { scene: any; tokenDoc: any; meta: KnowledgeRevoltInstanceMeta } | null {
  const scenes: any[] = [];
  if (ref.sceneId && (game.scenes as any)?.get) {
    const exactScene = (game.scenes as any).get(ref.sceneId);
    if (exactScene) scenes.push(exactScene);
  }
  const activeScene = (canvas as any)?.scene;
  if (activeScene && !scenes.includes(activeScene)) scenes.push(activeScene);
  const allScenes = (game.scenes as any)?.contents ?? [];
  for (const s of allScenes) {
    if (!scenes.includes(s)) scenes.push(s);
  }

  for (const scene of scenes) {
    if (ref.tokenId && typeof scene.tokens?.get === "function") {
      const tokenDoc = scene.tokens.get(ref.tokenId);
      const meta = getInstanceMetaFromToken(tokenDoc);
      if (tokenDoc && meta && meta.instanceId === ref.instanceId) {
        return { scene, tokenDoc, meta };
      }
    }
    for (const tokenDoc of getSceneTokens(scene)) {
      const meta = getInstanceMetaFromToken(tokenDoc);
      if (meta && meta.instanceId === ref.instanceId) {
        return { scene, tokenDoc, meta };
      }
    }
  }
  return null;
}

function findActiveConstructsOnScene(scene: any): Array<{ tokenDoc: any; meta: KnowledgeRevoltInstanceMeta }> {
  const matches: Array<{ tokenDoc: any; meta: KnowledgeRevoltInstanceMeta }> = [];
  for (const tokenDoc of getSceneTokens(scene)) {
    const meta = getInstanceMetaFromToken(tokenDoc);
    if (meta && !dismissedInstances.has(meta.instanceId)) {
      matches.push({ tokenDoc, meta });
    }
  }
  return matches;
}

function playSummonOrDismissVfx(x: number, y: number, isSummon: boolean): void {
  if (!getSettingSafe<boolean>(SETTING_ENABLE_VFX, true)) return;
  const soundPath = getSettingSafe<string>(SETTING_SUMMON_SOUND, DEFAULT_SUMMON_SOUND);

  if (typeof Sequence !== "undefined") {
    try {
      const seq = new Sequence();
      if (isSummon && soundPath) {
        seq.sound().file(soundPath).volume(0.5);
      }
      seq.play();
      return;
    } catch (err) {
      console.warn(`${MODULE_TITLE} | [KnowledgeRevolt] Sequencer VFX playback failed:`, err);
    }
  }

  if (isSummon && soundPath) {
    try {
      const audioHelper = (foundry as any)?.audio?.AudioHelper ?? (globalThis as any).AudioHelper;
      if (audioHelper && typeof audioHelper.play === "function") {
        audioHelper.play({ src: soundPath, volume: 0.5, loop: false }, false);
      }
    } catch {
      // Ignore audio fallback errors in headless or muted sessions
    }
  }
}

async function applyCreatorIntDisadvantageEffect(
  creatorActor: any,
  instanceId: string,
  constructName: string
): Promise<void> {
  if (!creatorActor?.createEmbeddedDocuments) return;

  const existing = (creatorActor.effects?.contents ?? creatorActor.effects ?? []).find(
    (e: any) =>
      e?.getFlag?.(MODULE_ID, KNOWLEDGE_REVOLT_INT_DISADV_FLAG) === instanceId ||
      e?.flags?.[MODULE_ID]?.[KNOWLEDGE_REVOLT_INT_DISADV_FLAG] === instanceId
  );
  if (existing) return;

  await creatorActor.createEmbeddedDocuments("ActiveEffect", [
    {
      name: UI_TEXT.intDisadvEffectName(constructName),
      img: DEFAULT_INT_DISADV_ICON,
      description: UI_TEXT.intDisadvEffectDescription,
      origin: creatorActor.uuid ?? null,
      changes: [
        {
          key: "flags.midi-qol.disadvantage.ability.check.int",
          mode: 0,
          value: "1",
          priority: 20,
        },
      ],
      flags: {
        [MODULE_ID]: {
          [KNOWLEDGE_REVOLT_INT_DISADV_FLAG]: instanceId,
        },
      },
    },
  ]);
}

async function applyCreatorStudyAdvantageEffect(
  creatorActor: any,
  instanceId: string
): Promise<void> {
  if (!creatorActor?.createEmbeddedDocuments) return;

  const existing = (creatorActor.effects?.contents ?? creatorActor.effects ?? []).find(
    (e: any) =>
      e?.getFlag?.(MODULE_ID, KNOWLEDGE_REVOLT_STUDY_ADV_FLAG) === instanceId ||
      e?.flags?.[MODULE_ID]?.[KNOWLEDGE_REVOLT_STUDY_ADV_FLAG] === instanceId
  );
  if (existing) return;

  await creatorActor.createEmbeddedDocuments("ActiveEffect", [
    {
      name: UI_TEXT.studyAdvEffectName,
      img: DEFAULT_STUDY_ADV_ICON,
      description: UI_TEXT.studyAdvEffectDescription,
      origin: creatorActor.uuid ?? null,
      changes: [],
      flags: {
        [MODULE_ID]: {
          [KNOWLEDGE_REVOLT_STUDY_ADV_FLAG]: instanceId,
        },
      },
    },
  ]);
}

async function removeCreatorKnowledgeRevoltEffects(
  creatorActor: any,
  instanceId: string
): Promise<void> {
  if (!creatorActor?.deleteEmbeddedDocuments) return;
  const effects = creatorActor.effects?.contents ?? creatorActor.effects ?? [];
  const toDelete: string[] = [];

  for (const eff of effects) {
    const disadvMatch =
      eff?.getFlag?.(MODULE_ID, KNOWLEDGE_REVOLT_INT_DISADV_FLAG) === instanceId ||
      eff?.flags?.[MODULE_ID]?.[KNOWLEDGE_REVOLT_INT_DISADV_FLAG] === instanceId;
    const studyMatch =
      eff?.getFlag?.(MODULE_ID, KNOWLEDGE_REVOLT_STUDY_ADV_FLAG) === instanceId ||
      eff?.flags?.[MODULE_ID]?.[KNOWLEDGE_REVOLT_STUDY_ADV_FLAG] === instanceId;
    if ((disadvMatch || studyMatch) && eff?.id) {
      toDelete.push(eff.id);
    }
  }

  if (toDelete.length > 0) {
    await creatorActor.deleteEmbeddedDocuments("ActiveEffect", toDelete);
  }
}

async function consumeStudyAdvantageEffect(creatorActor: any, instanceId: string): Promise<boolean> {
  const effects = creatorActor?.effects?.contents ?? creatorActor?.effects ?? [];
  const match = effects.find(
    (eff: any) =>
      eff?.getFlag?.(MODULE_ID, KNOWLEDGE_REVOLT_STUDY_ADV_FLAG) === instanceId ||
      eff?.flags?.[MODULE_ID]?.[KNOWLEDGE_REVOLT_STUDY_ADV_FLAG] === instanceId
  );
  if (!match) return false;
  if (match.id && typeof creatorActor?.deleteEmbeddedDocuments === "function") {
    await creatorActor.deleteEmbeddedDocuments("ActiveEffect", [match.id]);
  }
  return true;
}

/**
 * Idempotently ensures the reusable template NPC actor and summon macro exist in the Foundry world.
 */
export async function ensureKnowledgeRevoltAssets(): Promise<{
  templateActor: any | null;
  macro: any | null;
}> {
  if (!(game.user as any)?.isGM) {
    return { templateActor: null, macro: null };
  }

  const configuredImg = getSettingSafe<string>(SETTING_TOKEN_IMG, DEFAULT_TEMPLATE_ACTOR_IMG);
  const actorsCollection = (game.actors as any)?.contents ?? [];
  let templateActor =
    actorsCollection.find(
      (a: any) =>
        a?.getFlag?.(MODULE_ID, KNOWLEDGE_REVOLT_TEMPLATE_FLAG) === true ||
        a?.flags?.[MODULE_ID]?.[KNOWLEDGE_REVOLT_TEMPLATE_FLAG] === true ||
        a?.name === UI_TEXT.templateActorName
    ) ?? null;

  if (!templateActor && typeof (globalThis as any).Actor?.create === "function") {
    templateActor = await (globalThis as any).Actor.create({
      name: UI_TEXT.templateActorName,
      type: "npc",
      img: configuredImg,
      prototypeToken: {
        name: UI_TEXT.templateActorName,
        actorLink: false,
        disposition: -1,
        width: 0.5,
        height: 0.5,
        texture: {
          src: configuredImg,
        },
      },
      system: {
        details: {
          type: {
            value: "construct",
          },
        },
        traits: {
          size: "tiny",
        },
      },
      flags: {
        [MODULE_ID]: {
          [KNOWLEDGE_REVOLT_TEMPLATE_FLAG]: true,
        },
      },
    });
    console.log(`${MODULE_TITLE} | [KnowledgeRevolt] Created reusable template actor.`);
  }

  const macrosCollection = (game.macros as any)?.contents ?? [];
  let macro =
    macrosCollection.find(
      (m: any) =>
        m?.getFlag?.(MODULE_ID, KNOWLEDGE_REVOLT_MACRO_FLAG) === true ||
        m?.flags?.[MODULE_ID]?.[KNOWLEDGE_REVOLT_MACRO_FLAG] === true ||
        m?.name === UI_TEXT.macroName
    ) ?? null;

  if (!macro && typeof (globalThis as any).Macro?.create === "function") {
    macro = await (globalThis as any).Macro.create({
      name: UI_TEXT.macroName,
      type: "script",
      scope: "global",
      img: DEFAULT_MACRO_IMG,
      command: KNOWLEDGE_REVOLT_MACRO_COMMAND,
      flags: {
        [MODULE_ID]: {
          [KNOWLEDGE_REVOLT_MACRO_FLAG]: true,
        },
      },
    });
    console.log(`${MODULE_TITLE} | [KnowledgeRevolt] Created summon macro.`);
  }

  return { templateActor, macro };
}

async function promptCreatorTokenSelection(scene: any): Promise<any | null> {
  const tokens = getSceneTokens(scene).filter(
    (t: any) => t?.actor && !getInstanceMetaFromToken(t)
  );
  if (tokens.length === 0) return null;
  if (typeof (globalThis as any).Dialog === "undefined") {
    return tokens[0];
  }

  const optionsHtml = tokens
    .map((t: any) => `<option value="${t.id}">${t.name || t.actor?.name || t.id}</option>`)
    .join("");

  return new Promise<any | null>((resolve) => {
    let resolved = false;
    const finish = (val: any | null) => {
      if (resolved) return;
      resolved = true;
      resolve(val);
    };

    new (globalThis as any).Dialog({
      title: UI_TEXT.dialogSelectCreatorTitle,
      content: `
        <form class="et-dialog">
          <div class="form-group">
            <label>${UI_TEXT.dialogSelectCreatorLabel}</label>
            <select name="creatorTokenId" class="et-select">${optionsHtml}</select>
          </div>
        </form>
      `,
      buttons: {
        summon: {
          label: UI_TEXT.dialogConfirmBtn,
          callback: (html: any) => {
            const root: HTMLElement = html instanceof HTMLElement ? html : html?.[0];
            const select = root?.querySelector<HTMLSelectElement>('select[name="creatorTokenId"]');
            const tokenId = select?.value;
            finish(tokens.find((t: any) => t.id === tokenId) ?? tokens[0]);
          },
        },
        cancel: {
          label: UI_TEXT.dialogCancelBtn,
          callback: () => finish(null),
        },
      },
      default: "summon",
      close: () => finish(null),
    }).render(true);
  });
}

/**
 * Summons a dynamically scaled Fragmento Revolto construct for the creator token/actor.
 */
export async function summonKnowledgeRevolt(
  options: SummonKnowledgeRevoltOptions = {}
): Promise<SummonKnowledgeRevoltResult | null> {
  if (!(game.user as any)?.isGM) {
    (ui as any)?.notifications?.warn(UI_TEXT.gmOnlyWarn);
    return null;
  }

  const scene = options.scene ?? (canvas as any)?.scene;
  if (!scene) {
    (ui as any)?.notifications?.warn(UI_TEXT.noSceneWarn);
    return null;
  }

  let creatorToken: any = options.creatorToken ?? null;
  if (!creatorToken && options.creatorActor) {
    creatorToken =
      getSceneTokens(scene).find((t: any) => t?.actor?.id === options.creatorActor.id) ?? null;
  }
  if (!creatorToken) {
    const controlled = (canvas as any)?.tokens?.controlled ?? [];
    if (controlled.length > 0) {
      creatorToken = controlled[0]?.document ?? controlled[0];
    }
  }
  if (!creatorToken && options.interactive !== false) {
    creatorToken = await promptCreatorTokenSelection(scene);
  }

  const creatorTokenDoc = creatorToken?.document ?? creatorToken;
  const creatorActor = options.creatorActor ?? creatorTokenDoc?.actor ?? null;
  if (!creatorActor) {
    (ui as any)?.notifications?.warn(UI_TEXT.noCreatorWarn);
    return null;
  }

  const { templateActor } = await ensureKnowledgeRevoltAssets();
  if (!templateActor) {
    (ui as any)?.notifications?.error(UI_TEXT.noCreatorWarn);
    return null;
  }

  const snapshot = extractCreatorSnapshot(creatorActor);
  const stats = computeKnowledgeRevoltStats(snapshot);
  const gridSize = Number(scene.grid?.size ?? (canvas as any)?.grid?.size ?? DEFAULT_GRID_SIZE);

  const creatorRect = creatorTokenDoc
    ? getTokenDocumentRect(creatorTokenDoc, gridSize)
    : { x: gridSize, y: gridSize, width: gridSize, height: gridSize };
  const occupiedRects = getSceneTokens(scene).map((t: any) => getTokenDocumentRect(t, gridSize));
  const spawnPos = findNearestUnoccupiedGridPosition(
    creatorRect,
    occupiedRects,
    gridSize,
    stats.tokenWidth,
    stats.tokenHeight
  );

  // Resolve combat strictly from the creator token for multi-scene isolation
  const combatant = creatorTokenDoc?.combatant ?? creatorToken?.combatant ?? null;
  const combat = combatant?.combat ?? null;
  const instanceId = generateId();
  const tokenImg =
    templateActor.prototypeToken?.texture?.src ||
    templateActor.img ||
    getSettingSafe<string>(SETTING_TOKEN_IMG, DEFAULT_TEMPLATE_ACTOR_IMG);

  const meta: KnowledgeRevoltInstanceMeta = {
    instanceId,
    creatorActorId: creatorActor.id,
    creatorTokenId: creatorTokenDoc?.id ?? "",
    combatId: combat?.id ?? null,
    stats,
    whispersUsedRound: null,
  };

  const createdTokens = await scene.createEmbeddedDocuments("Token", [
    {
      name: stats.name,
      actorId: templateActor.id,
      actorLink: false,
      x: spawnPos.x,
      y: spawnPos.y,
      width: stats.tokenWidth,
      height: stats.tokenHeight,
      disposition: -1,
      texture: {
        src: tokenImg,
      },
      flags: {
        [MODULE_ID]: {
          [KNOWLEDGE_REVOLT_INSTANCE_FLAG]: meta,
        },
      },
    },
  ]);

  const tokenDoc = Array.isArray(createdTokens) ? createdTokens[0] : createdTokens;
  if (!tokenDoc) return null;

  const syntheticActor = tokenDoc.actor;
  if (syntheticActor) {
    if (typeof syntheticActor.update === "function") {
      await syntheticActor.update(buildKnowledgeRevoltActorUpdate(stats));
    }

    const existingItemIds = (syntheticActor.items?.contents ?? syntheticActor.items ?? [])
      .map((i: any) => i?.id)
      .filter(Boolean);
    if (existingItemIds.length > 0 && typeof syntheticActor.deleteEmbeddedDocuments === "function") {
      await syntheticActor.deleteEmbeddedDocuments("Item", existingItemIds);
    }
    if (typeof syntheticActor.createEmbeddedDocuments === "function") {
      await syntheticActor.createEmbeddedDocuments("Item", buildKnowledgeRevoltItems(stats));
    }
  }

  if (combat && typeof combat.createEmbeddedDocuments === "function") {
    const summonInit = computeSummonInitiative(combatant?.initiative);
    await combat.createEmbeddedDocuments("Combatant", [
      {
        tokenId: tokenDoc.id,
        sceneId: scene.id,
        actorId: tokenDoc.actorId ?? templateActor.id,
        ...(summonInit !== null ? { initiative: summonInit } : {}),
      },
    ]);
  }

  await applyCreatorIntDisadvantageEffect(creatorActor, instanceId, stats.name);
  playSummonOrDismissVfx(spawnPos.x, spawnPos.y, true);

  if (typeof ChatMessage?.create === "function") {
    await ChatMessage.create({
      content: buildKnowledgeRevoltCardHtml(stats, instanceId, scene.id ?? "", tokenDoc.id ?? ""),
      speaker: { alias: UI_TEXT.speakerAlias },
      whisper: getGmWhisperRecipients(),
    });
  }

  (ui as any)?.notifications?.info(UI_TEXT.summonedNotify(stats.name, stats.ac, stats.maxHp));
  console.log(
    `${MODULE_TITLE} | [KnowledgeRevolt] Summoned "${stats.name}" (AC=${stats.ac}, HP=${stats.maxHp}, DC=${stats.reactionDc}/${stats.challengeDc}).`
  );

  return { instanceId, tokenDoc, stats };
}

/**
 * Dismisses an active Knowledge Revolt construct, removes its combatant and token, and cleans creator effects.
 */
export async function dismissKnowledgeRevolt(
  ref: KnowledgeRevoltReference,
  reason: DismissalReason = "manual"
): Promise<boolean> {
  if (!ref?.instanceId) return false;
  if (dismissedInstances.has(ref.instanceId)) return false;
  dismissedInstances.add(ref.instanceId);

  const found = findSceneAndTokenByRef(ref);
  const creatorActorId = found?.meta.creatorActorId ?? ref.creatorActorId;
  const creatorActor = creatorActorId ? (game.actors as any)?.get?.(creatorActorId) : null;
  const constructName = found?.meta.stats?.name ?? UI_TEXT.speakerAlias;

  if (creatorActor) {
    await removeCreatorKnowledgeRevoltEffects(creatorActor, ref.instanceId);
  }

  if (found) {
    const combat = found.tokenDoc?.combatant?.combat ?? null;
    const combatantId = found.tokenDoc?.combatant?.id ?? null;
    if (combat && combatantId && typeof combat.deleteEmbeddedDocuments === "function") {
      try {
        await combat.deleteEmbeddedDocuments("Combatant", [combatantId]);
      } catch (err) {
        console.warn(`${MODULE_TITLE} | [KnowledgeRevolt] Failed removing combatant:`, err);
      }
    }

    if (found.tokenDoc?.id && typeof found.scene?.deleteEmbeddedDocuments === "function") {
      try {
        await found.scene.deleteEmbeddedDocuments("Token", [found.tokenDoc.id]);
      } catch (err) {
        console.warn(`${MODULE_TITLE} | [KnowledgeRevolt] Failed deleting construct token:`, err);
      }
    }
  }

  if (typeof ChatMessage?.create === "function") {
    await ChatMessage.create({
      content: `<div class="et-knowledge-revolt-card"><p>${UI_TEXT.dismissedChat(
        constructName,
        getDismissalReasonText(reason)
      )}</p></div>`,
      speaker: { alias: UI_TEXT.speakerAlias },
    });
  }

  console.log(
    `${MODULE_TITLE} | [KnowledgeRevolt] Dismissed "${constructName}" (reason=${reason}).`
  );
  return true;
}

/**
 * Handles the Bonus Action Mental Challenge (INT check vs DC 13 + PB) via RollDispatcher.
 */
export async function handleMentalChallenge(
  ref: KnowledgeRevoltReference
): Promise<{ success: boolean; total: number; cancelled?: boolean } | null> {
  const found = findSceneAndTokenByRef(ref);
  if (!found) {
    (ui as any)?.notifications?.info(UI_TEXT.alreadyDismissedInfo);
    return null;
  }

  const creatorActor = (game.actors as any)?.get?.(found.meta.creatorActorId);
  if (!creatorActor) return null;

  const isAllowed = Boolean((game.user as any)?.isGM || creatorActor.isOwner);
  if (!isAllowed) {
    (ui as any)?.notifications?.warn(UI_TEXT.permissionChallengeWarn);
    return null;
  }

  const hadStudyAdvantage = await consumeStudyAdvantageEffect(creatorActor, found.meta.instanceId);
  const dc = found.meta.stats.challengeDc;
  const rollMode = (game.settings as any)?.get?.("core", "rollMode") ?? "publicroll";

  const outcome = await requestSingleCheck(
    {
      actorUuid: creatorActor.uuid ?? `Actor.${creatorActor.id}`,
      tokenId: found.meta.creatorTokenId,
      kind: "ability",
      key: "int",
      dc,
      advantage: hadStudyAdvantage,
      disadvantage: true,
      rollMode,
      flavor: UI_TEXT.mentalChallengeFlavor(found.meta.stats.creatorName, dc),
    },
    creatorActor
  );

  if (outcome.cancelled) {
    return { success: false, total: 0, cancelled: true };
  }

  const success = outcome.total >= dc;
  if (success) {
    if (typeof ChatMessage?.create === "function") {
      await ChatMessage.create({
        content: `<div class="et-knowledge-revolt-card"><p>${UI_TEXT.mentalChallengeSuccessChat(
          found.meta.stats.creatorName,
          outcome.total,
          dc
        )}</p></div>`,
        speaker: { alias: UI_TEXT.speakerAlias },
      });
    }
    await dismissKnowledgeRevolt(ref, "mental-challenge");
  } else if (typeof ChatMessage?.create === "function") {
    await ChatMessage.create({
      content: `<div class="et-knowledge-revolt-card"><p>${UI_TEXT.mentalChallengeFailureChat(
        found.meta.stats.creatorName,
        outcome.total,
        dc
      )}</p></div>`,
      speaker: { alias: UI_TEXT.speakerAlias },
    });
  }

  return { success, total: outcome.total };
}

async function promptStudierTokenSelection(
  scene: any,
  constructTokenId: string
): Promise<any | null> {
  const candidates = getSceneTokens(scene).filter(
    (t: any) => t?.id !== constructTokenId && t?.actor && !getInstanceMetaFromToken(t)
  );
  if (candidates.length === 0) return null;
  if (typeof (globalThis as any).Dialog === "undefined") {
    return candidates[0];
  }

  const optionsHtml = candidates
    .map((t: any) => `<option value="${t.id}">${t.name || t.actor?.name || t.id}</option>`)
    .join("");

  return new Promise<any | null>((resolve) => {
    let settled = false;
    const finish = (val: any | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    new (globalThis as any).Dialog({
      title: UI_TEXT.dialogSelectStudierTitle,
      content: `
        <form class="et-dialog">
          <div class="form-group">
            <label>${UI_TEXT.dialogSelectStudierLabel}</label>
            <select name="studierTokenId" class="et-select">${optionsHtml}</select>
          </div>
        </form>
      `,
      buttons: {
        study: {
          label: UI_TEXT.dialogStudyConfirmBtn,
          callback: (html: any) => {
            const root: HTMLElement = html instanceof HTMLElement ? html : html?.[0];
            const select = root?.querySelector<HTMLSelectElement>('select[name="studierTokenId"]');
            const tokenId = select?.value;
            finish(candidates.find((t: any) => t.id === tokenId) ?? candidates[0]);
          },
        },
        cancel: {
          label: UI_TEXT.dialogCancelBtn,
          callback: () => finish(null),
        },
      },
      default: "study",
      close: () => finish(null),
    }).render(true);
  });
}

/**
 * Handles the Bonus Action Investigation check (CD 13 + PB) when studying a grappled construct.
 */
export async function handleStudyGrappled(
  ref: KnowledgeRevoltReference,
  explicitStudierToken?: any
): Promise<{ success: boolean; total: number; isAlly: boolean; cancelled?: boolean } | null> {
  const found = findSceneAndTokenByRef(ref);
  if (!found) {
    (ui as any)?.notifications?.info(UI_TEXT.alreadyDismissedInfo);
    return null;
  }

  const constructActor = found.tokenDoc?.actor;
  if (!hasStatus(constructActor, "grappled")) {
    (ui as any)?.notifications?.warn(UI_TEXT.notGrappledWarn);
    return null;
  }

  const controlled = (canvas as any)?.tokens?.controlled ?? [];
  const nonConstructControlled = controlled.find(
    (t: any) => (t?.document?.id ?? t?.id) !== found.tokenDoc?.id
  );
  const targets = (game.user as any)?.targets ? Array.from((game.user as any).targets) : [];
  const nonConstructTarget: any = targets.find(
    (t: any) => (t?.document?.id ?? t?.id) !== found.tokenDoc?.id
  );

  let rawStudier = explicitStudierToken ?? nonConstructControlled ?? nonConstructTarget ?? null;
  if (!rawStudier && (game.user as any)?.isGM) {
    rawStudier = await promptStudierTokenSelection(found.scene, found.tokenDoc?.id ?? "");
  }

  const studierDoc = rawStudier?.document ?? rawStudier;
  const studierActor = studierDoc?.actor ?? null;

  if (!studierActor || (!(game.user as any)?.isGM && !studierActor.isOwner)) {
    (ui as any)?.notifications?.warn(UI_TEXT.permissionStudyWarn);
    return null;
  }

  const creatorActor = (game.actors as any)?.get?.(found.meta.creatorActorId);
  const creatorToken =
    found.scene?.tokens?.get?.(found.meta.creatorTokenId) ??
    getSceneTokens(found.scene).find((t: any) => t?.actor?.id === found.meta.creatorActorId) ??
    null;

  const dc = found.meta.stats.challengeDc;
  const rollMode = (game.settings as any)?.get?.("core", "rollMode") ?? "publicroll";

  const outcome = await requestSingleCheck(
    {
      actorUuid: studierActor.uuid ?? `Actor.${studierActor.id}`,
      tokenId: studierDoc?.id ?? "",
      kind: "skill",
      key: "inv",
      dc,
      rollMode,
      flavor: UI_TEXT.studyFlavor(studierActor.name, found.meta.stats.name, dc),
    },
    studierActor
  );

  if (outcome.cancelled) {
    return { success: false, total: 0, isAlly: false, cancelled: true };
  }

  const creatorDisp = creatorToken?.disposition ?? 1;
  const studierDisp = studierDoc?.disposition ?? (studierActor.hasPlayerOwner ? 1 : -1);
  const isAlly = studierDisp === creatorDisp;
  const success = outcome.total >= dc;

  if (success) {
    if (isAlly) {
      if (creatorActor) {
        await applyCreatorStudyAdvantageEffect(creatorActor, found.meta.instanceId);
      }
      if (typeof ChatMessage?.create === "function") {
        await ChatMessage.create({
          content: `<div class="et-knowledge-revolt-card"><p>${UI_TEXT.studySuccessAllyChat(
            studierActor.name,
            found.meta.stats.creatorName,
            outcome.total,
            dc
          )}</p></div>`,
          speaker: { alias: UI_TEXT.speakerAlias },
        });
      }
    } else {
      if (typeof ChatMessage?.create === "function") {
        await ChatMessage.create({
          content: `<div class="et-knowledge-revolt-card"><p>${UI_TEXT.studySuccessEnemyChat(
            studierActor.name,
            found.meta.stats.creatorName,
            outcome.total,
            dc
          )}</p></div>`,
          speaker: { alias: UI_TEXT.speakerAlias },
        });

        const intelHtml = creatorActor
          ? buildCreatorTacticalIntelSummary(extractCreatorTacticalIntel(creatorActor))
          : "";
        await ChatMessage.create({
          content: `<div class="et-knowledge-revolt-card"><p>${UI_TEXT.studyEnemyIntelWhisperHeader(
            studierActor.name,
            found.meta.stats.creatorName
          )}</p>${intelHtml}</div>`,
          speaker: { alias: UI_TEXT.speakerAlias },
          whisper: getGmWhisperRecipients(),
        });
      }
    }
  } else if (typeof ChatMessage?.create === "function") {
    await ChatMessage.create({
      content: `<div class="et-knowledge-revolt-card"><p>${UI_TEXT.studyFailureChat(
        studierActor.name,
        outcome.total,
        dc
      )}</p></div>`,
      speaker: { alias: UI_TEXT.speakerAlias },
    });
  }

  return { success, total: outcome.total, isAlly };
}

/**
 * Evaluates and consumes Revealing Whispers (+1d4) strictly once per round globally on Midi-QoL attacks.
 */
export async function handleIncomingAttackForWhispers(workflow: any): Promise<boolean> {
  if (!workflow || !isPrimaryActiveGm()) return false;
  const attackerToken = workflow.token?.document ?? workflow.token ?? null;
  const attackerActor = workflow.actor ?? attackerToken?.actor ?? null;
  const targets = workflow.targets ? Array.from(workflow.targets) : [];
  const firstTarget: any = targets[0] ?? null;
  const targetToken = firstTarget?.document ?? firstTarget ?? null;
  const targetActor = targetToken?.actor ?? null;
  if (!attackerActor || !targetActor) return false;

  const scene = targetToken?.parent ?? attackerToken?.parent ?? (canvas as any)?.scene;
  if (!scene) return false;

  const activeConstructs = findActiveConstructsOnScene(scene);
  if (activeConstructs.length === 0) return false;

  for (const { tokenDoc, meta } of activeConstructs) {
    if (meta.creatorActorId !== targetActor.id) continue;

    const constructActor = tokenDoc.actor;
    const combat = tokenDoc?.combatant?.combat ?? targetToken?.combatant?.combat ?? null;
    const currentRound = Number(combat?.round ?? 0);
    const distanceFeet = measureTokensDistanceFt(tokenDoc, attackerToken, scene);
    const isHostile =
      (attackerToken?.disposition ?? -1) !== (targetToken?.disposition ?? 1);

    const allowed = canTriggerRevealingWhispers({
      isConstructAlive: getActorHp(constructActor) > 0,
      isConstructGrappled: hasStatus(constructActor, "grappled"),
      isConstructIncapacitated: hasStatus(constructActor, "incapacitated"),
      targetActorId: targetActor.id,
      creatorActorId: meta.creatorActorId,
      attackerActorId: attackerActor.id,
      constructActorId: constructActor?.id ?? tokenDoc.id,
      isAttackerHostileToCreator: isHostile,
      distanceFeet,
      currentRound,
      lastUsedRound: meta.whispersUsedRound,
    });

    if (!allowed) continue;

    // Immediately consume for this round globally so no extra attack or other enemy benefits
    const updatedMeta: KnowledgeRevoltInstanceMeta = {
      ...meta,
      whispersUsedRound: currentRound,
    };
    if (typeof tokenDoc.setFlag === "function") {
      await tokenDoc.setFlag(MODULE_ID, KNOWLEDGE_REVOLT_INSTANCE_FLAG, updatedMeta);
    } else if (tokenDoc.flags?.[MODULE_ID]) {
      tokenDoc.flags[MODULE_ID][KNOWLEDGE_REVOLT_INSTANCE_FLAG] = updatedMeta;
    }

    let bonusTotal = 2;
    try {
      const RollCtor = (globalThis as any).Roll;
      if (typeof RollCtor === "function") {
        const roll = new RollCtor(meta.stats.whispersBonusFormula);
        await roll.evaluate();
        if (typeof roll.total === "number" && Number.isFinite(roll.total)) {
          bonusTotal = roll.total;
        }
      }
    } catch {
      bonusTotal = 2;
    }

    if (typeof workflow.bonusAttackRoll === "string" && workflow.bonusAttackRoll.trim().length > 0) {
      workflow.bonusAttackRoll = `${workflow.bonusAttackRoll} + ${bonusTotal}`;
    } else {
      workflow.bonusAttackRoll = String(bonusTotal);
    }

    if (typeof ChatMessage?.create === "function") {
      await ChatMessage.create({
        content: `<div class="et-knowledge-revolt-card"><p>${UI_TEXT.whispersConsumedChat(
          attackerActor.name,
          meta.stats.creatorName,
          bonusTotal
        )}</p></div>`,
        speaker: { alias: UI_TEXT.speakerAlias },
      });
    }

    console.log(
      `${MODULE_TITLE} | [KnowledgeRevolt] Revealing Whispers consumed on round ${currentRound} (+${bonusTotal} to ${attackerActor.name} vs ${meta.stats.creatorName}).`
    );
    return true;
  }

  return false;
}

async function checkLifecycleDismissalForScene(scene: any): Promise<void> {
  if (!scene || !isPrimaryActiveGm()) return;
  for (const { tokenDoc, meta } of findActiveConstructsOnScene(scene)) {
    const creatorActor = (game.actors as any)?.get?.(meta.creatorActorId);
    const result = shouldDismissKnowledgeRevolt({
      constructHp: getActorHp(tokenDoc.actor),
      creatorHp: creatorActor ? getActorHp(creatorActor) : 1,
      creatorIncapacitated: creatorActor ? hasStatus(creatorActor, "incapacitated") : false,
    });
    if (result.dismiss && result.reason) {
      await dismissKnowledgeRevolt(
        {
          instanceId: meta.instanceId,
          sceneId: scene.id,
          tokenId: tokenDoc.id,
          creatorActorId: meta.creatorActorId,
        },
        result.reason
      );
    }
  }
}

function injectTableSummonButton(html: any): void {
  if (!(game.user as any)?.isGM) return;
  const root: HTMLElement | null = html instanceof HTMLElement ? html : html?.[0] ?? null;
  if (!root) return;

  const card = root.querySelector(".et-critical-table-card");
  if (!card) return;
  if (card.querySelector(".et-kr-summon-btn")) return;

  const fullText = root.textContent ?? "";
  if (!fullText.includes(ROLL_TABLE_ENTRY_TITLE)) return;

  const row = document.createElement("div");
  row.className = "et-kr-table-summon-row";
  row.innerHTML = `<button type="button" class="et-btn et-btn-primary et-kr-summon-btn" data-action="et-kr-summon-from-table"><i class="fas fa-book-dead"></i> ${UI_TEXT.btnSummonFromTable}</button>`;
  card.appendChild(row);
}

function registerChatClickDelegation(): void {
  if (clickListenerRegistered || typeof document === "undefined") return;
  clickListenerRegistered = true;

  document.addEventListener("click", async (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>(
      '[data-action="et-kr-summon-from-table"], [data-action="et-kr-mental-challenge"], [data-action="et-kr-study-grappled"], [data-action="et-kr-dismiss"]'
    );
    if (!btn) return;

    event.preventDefault();
    event.stopPropagation();

    const action = btn.dataset.action;
    if (action === "et-kr-summon-from-table") {
      await summonKnowledgeRevolt();
      return;
    }

    const ref: KnowledgeRevoltReference = {
      instanceId: btn.dataset.instanceId ?? "",
      sceneId: btn.dataset.sceneId,
      tokenId: btn.dataset.tokenId,
      creatorActorId: btn.dataset.creatorId,
    };

    if (action === "et-kr-mental-challenge") {
      await handleMentalChallenge(ref);
    } else if (action === "et-kr-study-grappled") {
      await handleStudyGrappled(ref);
    } else if (action === "et-kr-dismiss") {
      if (!(game.user as any)?.isGM) {
        (ui as any)?.notifications?.warn(UI_TEXT.gmOnlyWarn);
        return;
      }
      await dismissKnowledgeRevolt(ref, "manual");
    }
  });
}

function registerSettings(): void {
  const settings = game.settings as any;
  if (!settings?.register) return;

  settings.register(MODULE_ID, SETTING_TOKEN_IMG, {
    name: UI_TEXT.settingTokenImgName,
    hint: UI_TEXT.settingTokenImgHint,
    scope: "world",
    config: true,
    type: String,
    default: DEFAULT_TEMPLATE_ACTOR_IMG,
    filePicker: "image",
  });

  settings.register(MODULE_ID, SETTING_SUMMON_SOUND, {
    name: UI_TEXT.settingSummonSoundName,
    hint: UI_TEXT.settingSummonSoundHint,
    scope: "world",
    config: true,
    type: String,
    default: DEFAULT_SUMMON_SOUND,
    filePicker: "audio",
  });

  settings.register(MODULE_ID, SETTING_ENABLE_VFX, {
    name: UI_TEXT.settingEnableVfxName,
    hint: UI_TEXT.settingEnableVfxHint,
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
  });
}

/**
 * Executes a construct control feature clicked directly from the creature's NPC sheet or HUD.
 */
export async function executeKnowledgeRevoltControlItem(
  item: any,
  explicitStudierToken?: any
): Promise<boolean> {
  const action = getKnowledgeRevoltControlAction(item);
  if (!action) return false;

  const tokenDoc = item?.actor?.token ?? null;
  const meta = getInstanceMetaFromToken(tokenDoc);
  if (!meta) {
    (ui as any)?.notifications?.info(UI_TEXT.alreadyDismissedInfo);
    return false;
  }

  const dedupeKey = `${meta.instanceId}:${action}`;
  const now = Date.now();
  const lastRun = recentControlExecutions.get(dedupeKey) ?? 0;
  if (now - lastRun < CONTROL_DEBOUNCE_MS) {
    return true;
  }
  recentControlExecutions.set(dedupeKey, now);

  const ref: KnowledgeRevoltReference = {
    instanceId: meta.instanceId,
    sceneId: tokenDoc?.parent?.id ?? (canvas as any)?.scene?.id,
    tokenId: tokenDoc?.id,
    creatorActorId: meta.creatorActorId,
  };

  if (action === "mental-challenge") {
    await handleMentalChallenge(ref);
    return true;
  }
  if (action === "study-grappled") {
    await handleStudyGrappled(ref, explicitStudierToken);
    return true;
  }
  if (action === "dismiss") {
    if (!(game.user as any)?.isGM) {
      (ui as any)?.notifications?.warn(UI_TEXT.gmOnlyWarn);
      return false;
    }
    await dismissKnowledgeRevolt(ref, "manual");
    return true;
  }
  return false;
}

/**
 * Resets internal dismissal and debounce caches (intended for automated tests).
 */
export function resetKnowledgeRevoltState(): void {
  dismissedInstances.clear();
  recentControlExecutions.clear();
}

/**
 * Registers settings, lifecycle hooks, and chat interactions for Knowledge Revolt.
 */
export function registerKnowledgeRevoltFeature(): void {
  registerSettings();
  registerChatClickDelegation();

  if (typeof Hooks === "undefined") return;

  Hooks.once("ready", async () => {
    if (isPrimaryActiveGm()) {
      await ensureKnowledgeRevoltAssets();
    }
  });

  (Hooks as any).on("dnd5e.preUseItem", (item: any) => {
    if (getKnowledgeRevoltControlAction(item)) {
      void executeKnowledgeRevoltControlItem(item);
      return false;
    }
  });

  (Hooks as any).on("dnd5e.preUseActivity", (activity: any) => {
    if (getKnowledgeRevoltControlAction(activity?.item)) {
      void executeKnowledgeRevoltControlItem(activity.item);
      return false;
    }
  });

  (Hooks as any).on("midi-qol.preItemRoll", (workflow: any) => {
    if (getKnowledgeRevoltControlAction(workflow?.item)) {
      void executeKnowledgeRevoltControlItem(workflow.item);
      return false;
    }
  });

  Hooks.on("renderChatMessageHTML", (_message: any, html: any) => {
    injectTableSummonButton(html);
  });

  Hooks.on("renderChatMessage", (_message: any, html: any) => {
    injectTableSummonButton(html);
  });

  Hooks.on("midi-qol.preAttackRoll", async (workflow: any) => {
    await handleIncomingAttackForWhispers(workflow);
  });

  Hooks.on("updateActor", async () => {
    const scenes = (game.scenes as any)?.contents ?? [(canvas as any)?.scene].filter(Boolean);
    for (const scene of scenes) {
      await checkLifecycleDismissalForScene(scene);
    }
  });

  Hooks.on("createActiveEffect", async () => {
    const scenes = (game.scenes as any)?.contents ?? [(canvas as any)?.scene].filter(Boolean);
    for (const scene of scenes) {
      await checkLifecycleDismissalForScene(scene);
    }
  });

  Hooks.on("deleteToken", async (tokenDoc: any) => {
    if (!isPrimaryActiveGm()) return;
    const meta = getInstanceMetaFromToken(tokenDoc);
    if (!meta || dismissedInstances.has(meta.instanceId)) return;
    dismissedInstances.add(meta.instanceId);
    const creatorActor = (game.actors as any)?.get?.(meta.creatorActorId);
    if (creatorActor) {
      await removeCreatorKnowledgeRevoltEffects(creatorActor, meta.instanceId);
    }
  });

  Hooks.on("deleteCombat", async (combat: any) => {
    if (!isPrimaryActiveGm() || !combat?.id) return;
    const scenes = (game.scenes as any)?.contents ?? [(canvas as any)?.scene].filter(Boolean);
    for (const scene of scenes) {
      for (const { tokenDoc, meta } of findActiveConstructsOnScene(scene)) {
        if (meta.combatId === combat.id) {
          await dismissKnowledgeRevolt(
            {
              instanceId: meta.instanceId,
              sceneId: scene.id,
              tokenId: tokenDoc.id,
              creatorActorId: meta.creatorActorId,
            },
            "combat-ended"
          );
        }
      }
    }
  });

  console.log(`${MODULE_TITLE} | Knowledge Revolt feature initialized.`);
}
