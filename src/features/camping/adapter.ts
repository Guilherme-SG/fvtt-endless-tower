import { MODULE_ID, MODULE_TITLE } from "../../constants";
import { BannerService, DesignSystemSound } from "../design-system";
import {
  requestGroupCheckRoll,
  type CheckRollType,
  type Dnd5eAbilityKey,
  type SingleCheckParticipant,
} from "../roll-dispatcher";
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  BLESSED_INSPIRATION_DIE_NAME,
  BLESSED_INSPIRATION_DIE_UUID,
  BLESSING_SHOW_NAME,
  BLESSING_SHOW_UUID,
  BLESSING_SOLITUDE_NAME,
  BLESSING_SOLITUDE_UUID,
  BONUS_DICE_FORMULA,
  BREW_SUB_OPTIONS,
  CAMPING_DIFFICULTY_OPTIONS,
  CAMP_ACTIVITY_DEFINITIONS,
  CAMP_BANNER_DURATION_MS,
  CAMP_SPELL_PRESETS,
  COOK_SUB_OPTIONS,
  CREATIVE_SPELL_EFFECT_OPTIONS,
  DND5E_SKILLS,
  INSPIRATION_DIE_NAME,
  INSPIRATION_DIE_UUID,
  MAKING_CAMP_ALLOWED_ABILITIES,
  MAKING_CAMP_QUICK_SKILLS,
  SETTING_CAMPAIGNS,
  SETTING_SESSIONS,
  SOCKET_CAMP_CLOSE,
  SOCKET_CAMP_OPEN,
  SOCKET_CAMP_PLAYER_ACTION,
  SOCKET_CAMP_SYNC,
  UI_TEXT,
} from "./config";
import {
  activateNewSession,
  addParticipantToSession,
  applyActivityResultsAndResolveAwards,
  applyLookoutResults,
  applyMakingCampResults,
  applyPlayerActionToSession,
  approveOrRejectCreativeSpell,
  buildActivitiesCardHtml,
  buildActivitiesRollParticipants,
  buildCampSummaryCardHtml,
  buildLookoutCardHtml,
  buildLookoutRollParticipants,
  buildMakingCampCardHtml,
  buildMakingCampRollParticipants,
  buildNightEventCardHtml,
  buildNightPerceptionParticipants,
  createCampParticipant,
  createCampSession,
  deleteCampaignAndSession,
  detectPartyPresetSpells,
  escapeHtml,
  findSessionByCampaign,
  formatActivityRollLabel,
  getEligibleInspirationAllies,
  getLookoutParticipants,
  getNonLookoutParticipants,
  hasCampingGear,
  pauseSession,
  recordNightEvent,
  registerCampaign,
  removeParticipantFromSession,
  removeSession,
  resetParticipantRoll,
  resolveActivityCheckSpec,
  resolveLookoutRollModifiers,
  resolveLowestStealthTotal,
  resolveNightPerceptionModifiers,
  resolveVisibleSessionForClient,
  resumeSession,
  revertToPreviousPhase,
  toggleParticipantOutcomeManually,
  type CampActivityId,
  type CampAwardRecord,
  type CampCampaign,
  type CampDifficultyMode,
  type CampNightEvent,
  type CampParticipant,
  type CampPhase,
  type CampPlayerAction,
  type CampSession,
  type CampSpellEffectType,
  type CampToolOption,
} from "./rules";

interface CampingSocketMessage {
  action: string;
  campaigns?: Record<string, CampCampaign>;
  sessions?: Record<string, CampSession>;
  campaignId?: string;
  senderUserId?: string;
  playerAction?: CampPlayerAction;
}

interface MissclickPromptState {
  campaignId: string;
  campaignName: string;
  existingPhase: CampPhase;
  existingUpdatedAt: number;
  difficulty: CampDifficultyMode;
  actorIds: string[];
}

interface DeleteCampaignPromptState {
  campaignId: string;
  campaignName: string;
  hasSession: boolean;
}

interface SetupDraftState {
  selectedCampaignId: string;
  newCampaignName: string;
  difficulty: CampDifficultyMode;
  selectedActorIds: string[];
  showManager: boolean;
  missclickPrompt: MissclickPromptState | null;
  deleteCampaignPrompt: DeleteCampaignPromptState | null;
}

interface NightDraftState {
  selectedLookoutIds: string[] | null;
  ambushDc: number;
  falseAlertDc: number | null;
  blind: boolean;
  applyLongRest: boolean;
}

function generateId(prefix = "camp"): string {
  const random =
    (globalThis as any).foundry?.utils?.randomID?.() ??
    Math.random().toString(36).slice(2, 12);
  return `${prefix}-${random}`;
}

function getPrimaryActiveGm(): any {
  const users = (game as any)?.users;
  if (!users) return null;
  if (users.activeGM) return users.activeGM;
  if (typeof users.find === "function") {
    return users.find((u: any) => Boolean(u?.isGM && u?.active)) ?? null;
  }
  return null;
}

function isPrimaryActiveGm(): boolean {
  const user = (game as any)?.user;
  if (!user?.isGM) return false;
  const activeGm = getPrimaryActiveGm();
  return !activeGm || activeGm.id === user.id;
}

function getOwnedActorIds(): string[] {
  const userId = (game as any)?.user?.id;
  if (!userId) return [];
  const actors = (game as any)?.actors?.contents ?? Array.from((game as any)?.actors ?? []);
  return actors
    .filter((a: any) => a?.ownership?.[userId] === 3 || a?.isOwner)
    .map((a: any) => a.id);
}

function userOwnsActor(actorId: string, userId?: string): boolean {
  const actor = (game as any)?.actors?.get?.(actorId);
  if (!actor) return false;
  if (!userId) return Boolean(actor.isOwner);
  return actor.ownership?.[userId] === 3;
}

function formatTimestampPtBr(ts: number): string {
  try {
    return new Date(ts).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(ts);
  }
}

function getPhaseLabelPtBr(phase: CampPhase): string {
  switch (phase) {
    case "making-camp":
      return UI_TEXT.phaseLabelMakingCamp;
    case "lookout":
      return UI_TEXT.phaseLabelLookout;
    case "activities":
      return UI_TEXT.phaseLabelActivities;
    case "night":
      return UI_TEXT.phaseLabelNight;
  }
}

function getInspirationSpec(variant: "normal" | "blessed"): { uuid: string; name: string } {
  return variant === "blessed"
    ? { uuid: BLESSED_INSPIRATION_DIE_UUID, name: BLESSED_INSPIRATION_DIE_NAME }
    : { uuid: INSPIRATION_DIE_UUID, name: INSPIRATION_DIE_NAME };
}

/**
 * Finds the exact Normal or Blessed Inspiration Die item on an actor without matching by shared identifier.
 */
export function findInspirationDieItemOnActor(
  actor: any,
  variant: "normal" | "blessed"
): any {
  const { uuid, name } = getInspirationSpec(variant);
  const items = actor?.items ?? [];
  return (
    items.find?.((item: any) => {
      const source = item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId;
      return item?.name === name || source === uuid;
    }) ?? null
  );
}

function findInspirationDieEffectOnActor(actor: any, targetName: string): any {
  const effects = actor?.effects ?? [];
  return effects.find?.((eff: any) => eff?.name === targetName) ?? null;
}

/**
 * Grants or recharges the Normal or Blessed Inspiration Die item and guarantees its ActiveEffect on the actor.
 */
export async function grantInspirationDie(
  actor: any,
  variant: "normal" | "blessed"
): Promise<boolean> {
  if (!actor) return false;
  const { uuid, name } = getInspirationSpec(variant);

  let templateItem: any = null;
  if (typeof (globalThis as any).fromUuid === "function") {
    try {
      templateItem = await (globalThis as any).fromUuid(uuid);
    } catch {
      templateItem = null;
    }
  }
  if (!templateItem) {
    templateItem = (game as any)?.items?.find?.((i: any) => i?.name === name) ?? null;
  }

  let existingItem = findInspirationDieItemOnActor(actor, variant);
  if (existingItem) {
    if (typeof existingItem.update === "function") {
      await existingItem.update({ "system.uses.spent": 0 });
    } else if (existingItem.system?.uses) {
      existingItem.system.uses.spent = 0;
    }
  } else {
    const rawData =
      typeof templateItem?.toObject === "function"
        ? templateItem.toObject()
        : templateItem
          ? (globalThis as any).foundry?.utils?.duplicate?.(templateItem) ?? { ...templateItem }
          : {
              name,
              type: "feat",
              system: { uses: { max: "1", spent: 0, recovery: [] } },
              effects: [
                {
                  name,
                  disabled: false,
                  transfer: false,
                  duration: { seconds: 86400 },
                  changes: [],
                },
              ],
            };

    rawData.name = name;
    rawData.system = { ...(rawData.system ?? {}), uses: { ...(rawData.system?.uses ?? {}), max: "1", spent: 0 } };
    rawData._stats = { ...(rawData._stats ?? {}), compendiumSource: uuid };
    rawData.flags = { ...(rawData.flags ?? {}), core: { ...(rawData.flags?.core ?? {}), sourceId: uuid } };

    if (typeof actor.createEmbeddedDocuments === "function") {
      const created = await actor.createEmbeddedDocuments("Item", [rawData]);
      existingItem = created?.[0] ?? null;
    }
  }

  // Ensure the ActiveEffect exists and is enabled on the actor (without firing the "Descansar" card)
  const existingEffect = findInspirationDieEffectOnActor(actor, name);
  if (existingEffect) {
    if (existingEffect.disabled && typeof existingEffect.update === "function") {
      await existingEffect.update({ disabled: false });
    }
  } else {
    const sourceEffects =
      templateItem?.effects ?? existingItem?.effects ?? [];
    const firstEffect = Array.isArray(sourceEffects)
      ? sourceEffects[0]
      : sourceEffects?.contents?.[0];

    const effectData =
      typeof firstEffect?.toObject === "function"
        ? firstEffect.toObject()
        : firstEffect
          ? { ...firstEffect }
          : {
              name,
              disabled: false,
              transfer: false,
              duration: { seconds: 86400 },
              changes: [],
            };

    effectData.name = name;
    effectData.disabled = false;
    delete effectData._id;

    if (typeof actor.createEmbeddedDocuments === "function") {
      await actor.createEmbeddedDocuments("ActiveEffect", [effectData]);
    }
  }

  return true;
}

/**
 * Revokes an Inspiration Die granted during this camp session (used by GM Undo/Toggle).
 */
export async function revokeInspirationDie(
  actor: any,
  variant: "normal" | "blessed"
): Promise<boolean> {
  if (!actor) return false;
  const { name } = getInspirationSpec(variant);

  const item = findInspirationDieItemOnActor(actor, variant);
  if (item) {
    if (typeof item.update === "function") {
      await item.update({ "system.uses.spent": 1 });
    } else if (item.system?.uses) {
      item.system.uses.spent = 1;
    }
  }

  const effect = findInspirationDieEffectOnActor(actor, name);
  if (effect) {
    if (typeof actor.deleteEmbeddedDocuments === "function" && effect.id) {
      await actor.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
    } else if (typeof effect.delete === "function") {
      await effect.delete();
    }
  }

  return true;
}

function detectActorCapabilities(actor: any, tokenId: string): CampParticipant {
  const items = actor?.items ?? [];
  const itemList: any[] = Array.isArray(items) ? items : Array.from(items);

  const hasShowMustGoOn = itemList.some((i: any) => {
    const src = i?._stats?.compendiumSource ?? i?.flags?.core?.sourceId;
    return (
      i?.name === BLESSING_SHOW_NAME ||
      src === BLESSING_SHOW_UUID ||
      i?.system?.identifier === "o-show-tem-que-continuar"
    );
  });

  const hasSolitude = itemList.some((i: any) => {
    const src = i?._stats?.compendiumSource ?? i?.flags?.core?.sourceId;
    return (
      i?.name === BLESSING_SOLITUDE_NAME ||
      src === BLESSING_SOLITUDE_UUID ||
      i?.system?.identifier === "solitude"
    );
  });

  const itemNames = itemList.map((i: any) => String(i?.name ?? ""));
  const lacksCampingGear = !hasCampingGear(itemNames);

  const availableTools: CampToolOption[] = itemList
    .filter((i: any) => i?.type === "tool")
    .map((i: any) => ({
      key: String(i?.system?.type?.baseItem ?? i?.id ?? i?.name ?? ""),
      label: String(i?.name ?? "Tool"),
      slug: String(i?.name ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
    }));

  const knownSpellNames = itemList
    .filter((i: any) => i?.type === "spell")
    .map((i: any) => String(i?.name ?? ""));

  return createCampParticipant({
    actorId: actor.id,
    actorUuid: actor.uuid ?? `Actor.${actor.id}`,
    tokenId,
    name: actor.name ?? "Aventureiro",
    img: actor.img ?? "icons/svg/mystery-man.svg",
    hasShowMustGoOn,
    hasSolitude,
    lacksCampingGear,
    availableTools,
    knownSpellNames,
  });
}

function collectSceneCandidateActors(): Array<{ actor: any; tokenId: string }> {
  const seen = new Set<string>();
  const candidates: Array<{ actor: any; tokenId: string }> = [];

  const tokens = (canvas as any)?.tokens?.placeables ?? [];
  for (const t of tokens) {
    const actor = t?.actor;
    if (!actor || !actor.hasPlayerOwner || seen.has(actor.id)) continue;
    seen.add(actor.id);
    candidates.push({ actor, tokenId: t.id ?? t.document?.id ?? "" });
  }

  const allActors = (game as any)?.actors?.contents ?? Array.from((game as any)?.actors ?? []);
  for (const actor of allActors) {
    if (!actor || !actor.hasPlayerOwner || actor.type !== "character" || seen.has(actor.id)) {
      continue;
    }
    seen.add(actor.id);
    candidates.push({ actor, tokenId: "" });
  }

  return candidates;
}

const RuntimeApplicationV2: any =
  (globalThis as any).foundry?.applications?.api?.ApplicationV2 ??
  class FallbackApplicationV2 {
    public element: HTMLElement | null = null;
    public rendered = false;
    constructor(_options?: any) {}
    async render(_force?: boolean): Promise<this> {
      this.rendered = true;
      return this;
    }
    async close(): Promise<this> {
      this.rendered = false;
      return this;
    }
  };

/**
 * Interactive Celestial Chronicle window for GM & Players during Camping sessions.
 */
class CampingWindow extends RuntimeApplicationV2 {
  public static DEFAULT_OPTIONS = {
    id: "et-camping-window",
    classes: ["et-window", "et-camp-window"],
    window: {
      title: UI_TEXT.windowTitle,
      icon: "fa-solid fa-campfire",
      resizable: true,
    },
    position: {
      width: 960,
      height: 780,
    },
  };

  private manager: CampingManager;
  private lastScrollTop = 0;

  constructor(manager: CampingManager) {
    super();
    this.manager = manager;
  }

  public async _prepareContext(): Promise<{ html: string }> {
    return { html: this.manager.renderWindowHtml() };
  }

  public async _renderHTML(context: { html: string }): Promise<HTMLElement> {
    const wrapper = document.createElement("div");
    wrapper.className = "et-camp-root";
    wrapper.innerHTML = context.html;
    return wrapper;
  }

  public _replaceHTML(result: HTMLElement, content: HTMLElement): void {
    const prevScroll = content.scrollTop;
    content.replaceChildren(result);
    content.scrollTop = prevScroll || this.lastScrollTop;
  }

  public _onRender(): void {
    const root: HTMLElement | null = this.element ?? null;
    if (!root) return;
    const content = root.querySelector(".window-content") as HTMLElement | null;
    if (content && content.dataset.etCampScrollBound !== "true") {
      content.dataset.etCampScrollBound = "true";
      content.addEventListener("scroll", () => {
        this.lastScrollTop = content.scrollTop;
      });
    }
    this.manager.bindWindowEvents(root);
  }
}

/**
 * Master controller for multi-campaign Camping System persistence, sockets, UI, and Inspiration rewards.
 */
export class CampingManager {
  private static instance: CampingManager | null = null;

  private windowApp: CampingWindow | null = null;
  private socketAttached = false;
  private spellsDrawerOpen = false;
  private manageParticipantsOpen = false;

  private setupDraft: SetupDraftState = {
    selectedCampaignId: "__new__",
    newCampaignName: "",
    difficulty: "10",
    selectedActorIds: [],
    showManager: false,
    missclickPrompt: null,
    deleteCampaignPrompt: null,
  };

  private nightDraft: NightDraftState = {
    selectedLookoutIds: null,
    ambushDc: 12,
    falseAlertDc: null,
    blind: false,
    applyLongRest: true,
  };

  private cachedCampaigns: Record<string, CampCampaign> | null = null;
  private cachedSessions: Record<string, CampSession> | null = null;

  private constructor() {}

  public static getInstance(): CampingManager {
    if (!CampingManager.instance) {
      CampingManager.instance = new CampingManager();
    }
    return CampingManager.instance;
  }

  /**
   * Resets internal cached state (intended for automated tests).
   */
  public resetState(): void {
    this.cachedCampaigns = null;
    this.cachedSessions = null;
    this.socketAttached = false;
    this.windowApp = null;
    this.setupDraft.missclickPrompt = null;
    this.setupDraft.deleteCampaignPrompt = null;
    this.setupDraft.showManager = false;
  }

  public init(): void {
    this.registerSettings();
    this.attachHooks();
    if ((game as any)?.socket?.on) {
      this.attachSocketListener();
    }
    console.log(`${MODULE_TITLE} | [Camping] Feature initialized.`);
  }

  private registerSettings(): void {
    const settings = (game as any)?.settings;
    if (!settings?.register) return;

    settings.register(MODULE_ID, SETTING_CAMPAIGNS, {
      name: "Camping Campaigns Registry",
      scope: "world",
      config: false,
      type: Object,
      default: {},
    });

    settings.register(MODULE_ID, SETTING_SESSIONS, {
      name: "Camping Sessions Registry",
      scope: "world",
      config: false,
      type: Object,
      default: {},
    });
  }

  private attachHooks(): void {
    if (typeof Hooks === "undefined" || typeof Hooks.on !== "function") return;

    Hooks.once("ready", () => {
      this.attachSocketListener();
      this.refreshPlayersButton();
      if (typeof window !== "undefined") {
        setTimeout(() => this.refreshPlayersButton(), 250);
      }

      const visible = this.getVisibleSession();
      if (visible && ((game as any)?.user?.isGM || visible.phase !== "night")) {
        this.openWindow(false);
      }
    });

    (Hooks as any).on("renderPlayers", (_app: any, html: any) => {
      this.injectPlayersButton(html);
      if (typeof window !== "undefined") {
        setTimeout(() => this.refreshPlayersButton(), 250);
      }
    });

    (Hooks as any).on("renderPlayerList", (_app: any, html: any) => {
      this.injectPlayersButton(html);
      if (typeof window !== "undefined") {
        setTimeout(() => this.refreshPlayersButton(), 250);
      }
    });

    Hooks.on("canvasReady", () => {
      this.refreshPlayersButton();
    });
  }

  public attachSocketListener(forceReattach = false): void {
    if (this.socketAttached && !forceReattach) return;
    const socket = (game as any)?.socket;
    if (!socket?.on) return;

    this.socketAttached = true;

    socket.on(`module.${MODULE_ID}`, async (data: CampingSocketMessage) => {
      if (!data?.action) return;

      if (data.action === SOCKET_CAMP_SYNC) {
        if (data.campaigns) this.cachedCampaigns = data.campaigns;
        if (data.sessions) this.cachedSessions = data.sessions;
        this.refreshPlayersButton();

        const visible = this.getVisibleSession();
        if (visible && !(game as any)?.user?.isGM && visible.phase === "night") {
          this.windowApp?.close?.();
        } else if (this.windowApp?.rendered) {
          this.windowApp.render(true);
        }
        return;
      }

      if (data.action === SOCKET_CAMP_OPEN) {
        const visible = this.getVisibleSession();
        if (visible && ((game as any)?.user?.isGM || visible.phase !== "night")) {
          this.openWindow(false);
        }
        return;
      }

      if (data.action === SOCKET_CAMP_CLOSE) {
        this.windowApp?.close?.();
        this.refreshPlayersButton();
        return;
      }

      if (
        data.action === SOCKET_CAMP_PLAYER_ACTION &&
        data.campaignId &&
        data.playerAction &&
        isPrimaryActiveGm()
      ) {
        await this.handleIncomingPlayerActionOnGm(
          data.campaignId,
          data.playerAction,
          data.senderUserId
        );
      }
    });
  }

  public getCampaigns(): Record<string, CampCampaign> {
    if (this.cachedCampaigns) return this.cachedCampaigns;
    try {
      const stored = (game as any)?.settings?.get?.(MODULE_ID, SETTING_CAMPAIGNS);
      return stored && typeof stored === "object" ? stored : {};
    } catch {
      return {};
    }
  }

  public getSessions(): Record<string, CampSession> {
    if (this.cachedSessions) return this.cachedSessions;
    try {
      const stored = (game as any)?.settings?.get?.(MODULE_ID, SETTING_SESSIONS);
      return stored && typeof stored === "object" ? stored : {};
    } catch {
      return {};
    }
  }

  private async persistAndSync(
    campaigns: Record<string, CampCampaign>,
    sessions: Record<string, CampSession>
  ): Promise<void> {
    this.cachedCampaigns = campaigns;
    this.cachedSessions = sessions;

    if ((game as any)?.user?.isGM) {
      try {
        await (game as any)?.settings?.set?.(MODULE_ID, SETTING_CAMPAIGNS, campaigns);
        await (game as any)?.settings?.set?.(MODULE_ID, SETTING_SESSIONS, sessions);
      } catch (err) {
        console.warn(`${MODULE_TITLE} | [Camping] Failed to persist World Settings:`, err);
      }
    }

    (game as any)?.socket?.emit?.(`module.${MODULE_ID}`, {
      action: SOCKET_CAMP_SYNC,
      campaigns,
      sessions,
    } satisfies CampingSocketMessage);

    this.refreshPlayersButton();
    if (this.windowApp?.rendered) {
      this.windowApp.render(true);
    }
  }

  public getVisibleSession(): CampSession | null {
    return resolveVisibleSessionForClient(this.getSessions(), {
      isGM: Boolean((game as any)?.user?.isGM),
      ownedActorIds: getOwnedActorIds(),
      viewedSceneId: (game as any)?.user?.viewedScene ?? (canvas as any)?.scene?.id ?? "",
    });
  }

  public openWindow(playSound = true): void {
    const isGM = Boolean((game as any)?.user?.isGM);
    const visible = this.getVisibleSession();

    if (!isGM && (!visible || visible.phase === "night")) {
      return;
    }

    if (isGM && !visible) {
      this.initializeSetupDraftDefaults();
      this.setupDraft.showManager = true;
    }

    if (!this.windowApp) {
      this.windowApp = new CampingWindow(this);
    }
    this.windowApp.render(true);
    if (playSound && typeof document !== "undefined") {
      DesignSystemSound.getInstance().play("windowOpen");
    }
  }

  private initializeSetupDraftDefaults(): void {
    const candidates = collectSceneCandidateActors();
    if (this.setupDraft.selectedActorIds.length === 0) {
      const sceneIds = candidates.filter((c) => Boolean(c.tokenId)).map((c) => c.actor.id);
      if (sceneIds.length > 0) {
        this.setupDraft.selectedActorIds = sceneIds;
      } else {
        const users = (game as any)?.users?.contents ?? Array.from((game as any)?.users ?? []);
        const activePlayerActorIds: string[] = users
          .filter((u: any) => !u?.isGM && u?.active && u?.character?.id)
          .map((u: any) => String(u.character.id));
        this.setupDraft.selectedActorIds =
          activePlayerActorIds.length > 0
            ? Array.from(new Set(activePlayerActorIds))
            : candidates.map((c) => c.actor.id);
      }
    }
    const campaigns = Object.values(this.getCampaigns()).sort(
      (a, b) => b.lastPlayedAt - a.lastPlayedAt
    );
    if (
      campaigns.length > 0 &&
      (this.setupDraft.selectedCampaignId === "__new__" ||
        !this.getCampaigns()[this.setupDraft.selectedCampaignId])
    ) {
      this.setupDraft.selectedCampaignId = campaigns[0].id;
    }
  }

  public refreshPlayersButton(): void {
    if (typeof document === "undefined") return;
    const playersEl = document.getElementById("players");
    if (playersEl) {
      this.injectPlayersButton(playersEl);
    }
  }

  public injectPlayersButton(html: any): void {
    const isHtmlEl = typeof HTMLElement !== "undefined" && html instanceof HTMLElement;
    const fallbackEl =
      typeof document !== "undefined" ? document.getElementById("players") : null;
    const root: any = isHtmlEl ? html : html?.[0] ?? (html?.querySelector ? html : fallbackEl);
    if (!root || typeof root.querySelector !== "function") return;

    const isGM = Boolean((game as any)?.user?.isGM);
    const visible = this.getVisibleSession();
    const shouldShow = isGM || Boolean(visible && visible.phase !== "night");

    let btn = root.querySelector(".et-camp-players-btn") as HTMLButtonElement | null;

    if (!shouldShow) {
      btn?.remove?.();
      return;
    }

    const container =
      root.querySelector("#players-active") ??
      root.querySelector(".players-list") ??
      root;

    if (!btn) {
      if (typeof document === "undefined") return;
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "et-camp-players-btn";
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this.openWindow(true);
      });
    }

    const candidates = [
      ...Array.from((container.querySelectorAll("button") ?? []) as Iterable<any>),
      ...Array.from((container.querySelectorAll("a") ?? []) as Iterable<any>),
    ];
    const tradeBtn = candidates.find((b) => /trade|troca/i.test(b.textContent ?? ""));
    if (tradeBtn && typeof tradeBtn.insertAdjacentElement === "function") {
      if (tradeBtn.nextElementSibling !== btn) {
        tradeBtn.insertAdjacentElement("afterend", btn);
      }
    } else if (!btn.parentElement) {
      container.appendChild(btn);
    }

    const hasActive = Boolean(visible);
    btn.classList.toggle("is-active", hasActive);
    btn.innerHTML = `<i class="fa-solid fa-campfire"></i> <span>${escapeHtml(
      hasActive ? UI_TEXT.playersButtonActive : UI_TEXT.playersButtonDefault
    )}</span>`;
  }

  private async handleIncomingPlayerActionOnGm(
    campaignId: string,
    action: CampPlayerAction,
    senderUserId?: string
  ): Promise<void> {
    const sessions = this.getSessions();
    const session = sessions[campaignId];
    if (!session || session.status !== "active") return;

    if ("participantId" in action && senderUserId) {
      const senderUser = (game as any)?.users?.get?.(senderUserId);
      if (!senderUser?.isGM && !userOwnsActor(action.participantId, senderUserId)) {
        console.warn(
          `${MODULE_TITLE} | [Camping] Rejected unauthorized player action from user ${senderUserId}.`
        );
        return;
      }
    }

    const updated = applyPlayerActionToSession(session, action);
    await this.persistAndSync(this.getCampaigns(), { ...sessions, [campaignId]: updated });
  }

  private async dispatchPlayerOrGmAction(action: CampPlayerAction): Promise<void> {
    const session = this.getVisibleSession();
    if (!session) return;

    if ((game as any)?.user?.isGM) {
      const updated = applyPlayerActionToSession(session, action);
      await this.persistAndSync(this.getCampaigns(), {
        ...this.getSessions(),
        [session.campaignId]: updated,
      });
      return;
    }

    (game as any)?.socket?.emit?.(`module.${MODULE_ID}`, {
      action: SOCKET_CAMP_PLAYER_ACTION,
      campaignId: session.campaignId,
      senderUserId: (game as any)?.user?.id,
      playerAction: action,
    } satisfies CampingSocketMessage);
  }

  public async requestStartCamp(params: {
    campaignSelection: string;
    newCampaignName?: string;
    difficulty: CampDifficultyMode;
    actorIds: string[];
    forceReplace?: boolean;
  }): Promise<{ started: boolean; missclickPrompt?: MissclickPromptState }> {
    if (!(game as any)?.user?.isGM) return { started: false };

    let campaigns = this.getCampaigns();
    let campaign: CampCampaign;

    if (params.campaignSelection === "__new__") {
      const name = (params.newCampaignName ?? "").trim();
      if (!name) {
        (ui as any)?.notifications?.warn?.(UI_TEXT.warnCampaignNameRequired);
        return { started: false };
      }
      const res = registerCampaign(campaigns, name);
      campaigns = res.campaigns;
      campaign = res.campaign;
    } else {
      const existing = campaigns[params.campaignSelection];
      if (!existing) {
        (ui as any)?.notifications?.warn?.(UI_TEXT.warnCampaignNameRequired);
        return { started: false };
      }
      const res = registerCampaign(campaigns, existing.name);
      campaigns = res.campaigns;
      campaign = res.campaign;
    }

    if (params.actorIds.length === 0) {
      (ui as any)?.notifications?.warn?.(UI_TEXT.warnNoParticipantsSelected);
      return { started: false };
    }

    const sessions = this.getSessions();
    const existingSession = findSessionByCampaign(sessions, campaign.id);
    if (existingSession && !params.forceReplace) {
      const prompt: MissclickPromptState = {
        campaignId: campaign.id,
        campaignName: campaign.name,
        existingPhase: existingSession.phase,
        existingUpdatedAt: existingSession.updatedAt,
        difficulty: params.difficulty,
        actorIds: [...params.actorIds],
      };
      this.setupDraft.missclickPrompt = prompt;
      if (this.windowApp?.rendered) this.windowApp.render(true);
      return { started: false, missclickPrompt: prompt };
    }

    const candidates = collectSceneCandidateActors();
    const participants: CampParticipant[] = params.actorIds
      .map((actorId) => {
        const match = candidates.find((c) => c.actor.id === actorId);
        const actor = match?.actor ?? (game as any)?.actors?.get?.(actorId);
        if (!actor) return null;
        return detectActorCapabilities(actor, match?.tokenId ?? "");
      })
      .filter((p): p is CampParticipant => p !== null);

    const newSession = createCampSession({
      id: generateId("camp"),
      campaignId: campaign.id,
      campaignName: campaign.name,
      sceneId: (canvas as any)?.scene?.id ?? "",
      difficulty: params.difficulty,
      participants,
    });

    const nextSessions = activateNewSession(sessions, newSession);
    this.setupDraft.missclickPrompt = null;
    this.setupDraft.deleteCampaignPrompt = null;
    this.setupDraft.showManager = false;
    this.setupDraft.selectedCampaignId = campaign.id;
    this.setupDraft.newCampaignName = "";

    await this.persistAndSync(campaigns, nextSessions);

    (game as any)?.socket?.emit?.(`module.${MODULE_ID}`, {
      action: SOCKET_CAMP_OPEN,
    } satisfies CampingSocketMessage);

    if (typeof document !== "undefined") {
      BannerService.getInstance().show({
        title: UI_TEXT.bannerCampStartTitle,
        subtitle: UI_TEXT.bannerCampStartSubtitle,
        crest: UI_TEXT.bannerCampStartCrest,
        type: "celestial",
        duration: CAMP_BANNER_DURATION_MS,
        broadcast: true,
      });
    }

    return { started: true };
  }

  public async resumeSavedSession(campaignId: string): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const campaigns = this.getCampaigns();
    const sessions = this.getSessions();
    const target = sessions[campaignId];
    if (!target) return;

    const updatedCampaigns = campaigns[campaignId]
      ? {
          ...campaigns,
          [campaignId]: { ...campaigns[campaignId], lastPlayedAt: Date.now() },
        }
      : campaigns;

    const nextSessions = resumeSession(
      sessions,
      campaignId,
      (canvas as any)?.scene?.id ?? ""
    );

    this.setupDraft.missclickPrompt = null;
    this.setupDraft.deleteCampaignPrompt = null;
    this.setupDraft.showManager = false;

    await this.persistAndSync(updatedCampaigns, nextSessions);

    if (nextSessions[campaignId]?.phase !== "night") {
      (game as any)?.socket?.emit?.(`module.${MODULE_ID}`, {
        action: SOCKET_CAMP_OPEN,
      } satisfies CampingSocketMessage);
    }
  }

  public async pauseCampaignSession(campaignId: string): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const sessions = this.getSessions();
    const target = sessions[campaignId];
    if (!target) return;

    const nextSessions = pauseSession(sessions, campaignId);
    this.setupDraft.showManager = true;
    await this.persistAndSync(this.getCampaigns(), nextSessions);
    (game as any)?.socket?.emit?.(`module.${MODULE_ID}`, {
      action: SOCKET_CAMP_CLOSE,
    } satisfies CampingSocketMessage);
    (ui as any)?.notifications?.info?.(UI_TEXT.infoCampPaused(target.campaignName));
  }

  public async discardCampaignSession(campaignId: string): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const nextSessions = removeSession(this.getSessions(), campaignId);
    await this.persistAndSync(this.getCampaigns(), nextSessions);
  }

  public async deleteCampaign(campaignId: string): Promise<boolean> {
    if (!(game as any)?.user?.isGM) return false;
    const campaigns = this.getCampaigns();
    const target = campaigns[campaignId];
    if (!target) return false;

    const next = deleteCampaignAndSession(campaigns, this.getSessions(), campaignId);
    this.setupDraft.deleteCampaignPrompt = null;
    this.setupDraft.missclickPrompt = null;

    const remaining = Object.values(next.campaigns).sort(
      (a, b) => b.lastPlayedAt - a.lastPlayedAt
    );
    this.setupDraft.selectedCampaignId = remaining.length > 0 ? remaining[0].id : "__new__";

    await this.persistAndSync(next.campaigns, next.sessions);
    if (next.removedWasActive) {
      (game as any)?.socket?.emit?.(`module.${MODULE_ID}`, {
        action: SOCKET_CAMP_CLOSE,
      } satisfies CampingSocketMessage);
    }
    (globalThis as any).ui?.notifications?.info?.(UI_TEXT.infoCampaignDeleted(target.name));
    return true;
  }

  private buildActorsMap(session: CampSession): Record<string, any> {
    const map: Record<string, any> = {};
    for (const p of session.participants) {
      const actor =
        (game as any)?.actors?.get?.(p.actorId) ??
        (globalThis as any).fromUuidSync?.(p.actorUuid);
      if (actor) map[p.actorUuid] = actor;
    }
    return map;
  }

  public async runMakingCampRolls(forceAdvance = false): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session || session.phase !== "making-camp") return;

    const pending = buildMakingCampRollParticipants(session);
    let workingSession = session;

    if (pending.length > 0 && !forceAdvance) {
      const outcome = await requestGroupCheckRoll(
        {
          participants: pending,
          dc: session.makingCampDc,
          showDc: true,
          rollMode: "publicroll",
          flavor: `${UI_TEXT.chatMakingCampTitle} (CD ${session.makingCampDc})`,
        },
        this.buildActorsMap(session)
      );

      if (outcome.cancelled) {
        (ui as any)?.notifications?.warn?.(UI_TEXT.warnRollCancelled);
        return;
      }

      workingSession = applyMakingCampResults(workingSession, outcome.results);
      await (ChatMessage as any).create({
        content: buildMakingCampCardHtml(workingSession),
        speaker: { alias: UI_TEXT.speakerAlias },
      });
    } else if (forceAdvance) {
      workingSession = applyMakingCampResults(
        workingSession,
        pending.map((p) => ({
          actorUuid: p.actorUuid,
          tokenId: p.tokenId,
          total: 0,
          passed: false,
        }))
      );
      await (ChatMessage as any).create({
        content: buildMakingCampCardHtml(workingSession),
        speaker: { alias: UI_TEXT.speakerAlias },
      });
    }

    workingSession = { ...workingSession, phase: "lookout", updatedAt: Date.now() };
    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [workingSession.campaignId]: workingSession,
    });
  }

  public async runLookoutRolls(): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session || session.phase !== "lookout") return;

    const lookouts = getLookoutParticipants(session);
    let workingSession = session;

    if (lookouts.length > 0) {
      const pending = buildLookoutRollParticipants(workingSession);
      let results: any[] = [];

      if (pending.length > 0) {
        const outcome = await requestGroupCheckRoll(
          {
            participants: pending,
            dc: workingSession.activityDc,
            showDc: true,
            rollMode: "publicroll",
            flavor: `${UI_TEXT.chatLookoutTitle} — INT (Survival) (CD ${workingSession.activityDc})`,
          },
          this.buildActorsMap(workingSession)
        );
        if (outcome.cancelled) {
          (ui as any)?.notifications?.warn?.(UI_TEXT.warnRollCancelled);
          return;
        }
        results = outcome.results;
      }

      workingSession = applyLookoutResults(workingSession, results);
      await (ChatMessage as any).create({
        content: buildLookoutCardHtml(workingSession),
        speaker: { alias: UI_TEXT.speakerAlias },
      });
    }

    workingSession = { ...workingSession, phase: "activities", updatedAt: Date.now() };
    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [workingSession.campaignId]: workingSession,
    });
  }

  public async runActivitiesRolls(forceAdvance = false): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session || session.phase !== "activities") return;

    const pending = buildActivitiesRollParticipants(session);
    let workingSession = session;
    let rollResults: any[] = [];

    if (pending.length > 0 && !forceAdvance) {
      const outcome = await requestGroupCheckRoll(
        {
          participants: pending,
          dc: workingSession.activityDc,
          showDc: true,
          rollMode: "publicroll",
          flavor: `${UI_TEXT.chatActivitiesTitle} (CD ${workingSession.activityDc})`,
        },
        this.buildActorsMap(workingSession)
      );

      if (outcome.cancelled) {
        (ui as any)?.notifications?.warn?.(UI_TEXT.warnRollCancelled);
        return;
      }
      rollResults = outcome.results;
    } else if (forceAdvance) {
      rollResults = pending.map((p) => ({
        actorUuid: p.actorUuid,
        tokenId: p.tokenId,
        total: 0,
        passed: false,
      }));
    }

    const bonusRolls: Record<string, number> = {};
    for (const p of getNonLookoutParticipants(workingSession)) {
      const res = rollResults.find((r) => r.actorUuid === p.actorUuid);
      const total = res ? res.total : p.activity.rollTotal;
      const passed = res
        ? total !== null && total >= workingSession.activityDc
        : p.activity.passed === true;
      if (!passed || (p.activity.bonusRollTotal !== null && p.activity.bonusRollTotal !== undefined && !res)) continue;

      const needsCookBonus =
        p.activity.activityId === "cook-food" &&
        COOK_SUB_OPTIONS.find((o) => o.value === p.activity.subOption)?.rollsBonusDice;
      const needsBrewBonus =
        p.activity.activityId === "brew-drinks" &&
        BREW_SUB_OPTIONS.find((o) => o.value === p.activity.subOption)?.rollsBonusDice;

      if (needsCookBonus || needsBrewBonus) {
        try {
          const roll = await new (Roll as any)(BONUS_DICE_FORMULA).evaluate();
          bonusRolls[p.id] = Number(roll.total) || 2;
        } catch {
          bonusRolls[p.id] = 3;
        }
      }
    }

    const previousAwards = [...workingSession.awardedInspiration];
    const resolved = applyActivityResultsAndResolveAwards(
      workingSession,
      rollResults,
      bonusRolls
    );
    workingSession = resolved.session;

    await this.syncInspirationAwardChanges(previousAwards, resolved.awards);

    await (ChatMessage as any).create({
      content: buildActivitiesCardHtml(workingSession, resolved.awards),
      speaker: { alias: UI_TEXT.speakerAlias },
    });

    workingSession = { ...workingSession, phase: "night", updatedAt: Date.now() };
    this.nightDraft.selectedLookoutIds = null;
    this.nightDraft.falseAlertDc = workingSession.activityDc;

    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [workingSession.campaignId]: workingSession,
    });
  }

  private async syncInspirationAwardChanges(
    previousAwards: CampAwardRecord[],
    nextAwards: CampAwardRecord[]
  ): Promise<void> {
    const prevKeys = new Set(previousAwards.map((a) => `${a.actorId}::${a.variant}`));
    const nextKeys = new Set(nextAwards.map((a) => `${a.actorId}::${a.variant}`));

    for (const a of previousAwards) {
      if (!nextKeys.has(`${a.actorId}::${a.variant}`)) {
        const actor = (game as any)?.actors?.get?.(a.actorId);
        if (actor) await revokeInspirationDie(actor, a.variant);
      }
    }

    for (const a of nextAwards) {
      if (!prevKeys.has(`${a.actorId}::${a.variant}`)) {
        const actor = (game as any)?.actors?.get?.(a.actorId);
        if (actor) await grantInspirationDie(actor, a.variant);
      }
    }
  }

  public async pullStealthFromSelectedToken(): Promise<number | null> {
    if (!(game as any)?.user?.isGM) return null;
    const tokens: any[] = ((canvas as any)?.tokens?.controlled ?? []).filter((t: any) =>
      Boolean(t?.actor)
    );
    if (tokens.length === 0) {
      (ui as any)?.notifications?.warn?.(UI_TEXT.warnNoSelectedCanvasToken);
      return null;
    }

    const actorsByUuid: Record<string, any> = {};
    const participants: SingleCheckParticipant[] = tokens.map((token: any) => {
      const actorUuid = String(token.actor.uuid ?? `Actor.${token.actor.id}`);
      actorsByUuid[actorUuid] = token.actor;
      return {
        actorUuid,
        tokenId: String(token.id ?? ""),
        actorName: String(token.name ?? token.actor.name ?? ""),
        rollType: "skill",
        key: "ste",
        abilityOverride: "dex",
      };
    });

    const outcome = await requestGroupCheckRoll(
      {
        participants,
        rollMode: "selfroll",
        fastForward: true,
        flavor: UI_TEXT.nightStealthGroupFlavor(
          tokens.length,
          tokens[0].name ?? tokens[0].actor.name
        ),
      },
      actorsByUuid
    );

    const lowest = resolveLowestStealthTotal(outcome.results);
    if (outcome.cancelled || lowest === null) return null;
    this.nightDraft.ambushDc = lowest;
    if (this.windowApp?.rendered) this.windowApp.render(true);
    (ui as any)?.notifications?.info?.(UI_TEXT.infoStealthGroupResult(lowest, tokens.length));
    return lowest;
  }

  public async triggerNightIncident(kind: "ambush" | "false-alert"): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session || session.phase !== "night") return;

    const lookouts = getLookoutParticipants(session);
    const defaultIds =
      lookouts.length > 0 ? lookouts.map((l) => l.id) : session.participants.map((p) => p.id);
    const targetIds =
      this.nightDraft.selectedLookoutIds && this.nightDraft.selectedLookoutIds.length > 0
        ? this.nightDraft.selectedLookoutIds
        : defaultIds;

    const dc =
      kind === "ambush"
        ? this.nightDraft.ambushDc
        : (this.nightDraft.falseAlertDc ?? session.activityDc);

    const rollParticipants = buildNightPerceptionParticipants(session, targetIds);
    const outcome = await requestGroupCheckRoll(
      {
        participants: rollParticipants,
        dc,
        showDc: !this.nightDraft.blind,
        rollMode: this.nightDraft.blind ? "blindroll" : "publicroll",
        flavor: UI_TEXT.nightPromptNeutralFlavor,
      },
      this.buildActorsMap(session)
    );

    if (outcome.cancelled) {
      (ui as any)?.notifications?.warn?.(UI_TEXT.warnRollCancelled);
      return;
    }

    const results = outcome.results.map((r) => {
      const p = session.participants.find((part) => part.actorUuid === r.actorUuid);
      return {
        participantId: p?.id ?? "",
        actorId: p?.actorId ?? "",
        name: p?.name ?? "Vigia",
        total: r.total,
        passed: r.total >= dc,
      };
    });

    const event: CampNightEvent = {
      id: generateId("night"),
      kind,
      dc,
      blind: this.nightDraft.blind,
      timestamp: Date.now(),
      results,
      overallPassed: results.some((r) => r.passed),
    };

    const nextSession = recordNightEvent(session, event);
    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [nextSession.campaignId]: nextSession,
    });

    await (ChatMessage as any).create({
      content: buildNightEventCardHtml(event, nextSession),
      speaker: { alias: UI_TEXT.speakerAlias },
    });

    if (kind === "ambush" && typeof document !== "undefined") {
      BannerService.getInstance().show({
        title: UI_TEXT.bannerAmbushTitle,
        subtitle: event.overallPassed
          ? UI_TEXT.bannerAmbushSubtitleDetected
          : UI_TEXT.bannerAmbushSubtitleSurprised,
        type: "encounter",
        duration: CAMP_BANNER_DURATION_MS,
        broadcast: true,
      });
    }
  }

  public async endCamp(applyLongRest: boolean): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session) return;

    const awardsToPreserve = [...session.awardedInspiration];
    const participantActorIds = session.participants.map((p) => p.actorId);

    await (ChatMessage as any).create({
      content: buildCampSummaryCardHtml(session, applyLongRest),
      speaker: { alias: UI_TEXT.speakerAlias },
    });

    const nextSessions = removeSession(this.getSessions(), session.campaignId);
    await this.persistAndSync(this.getCampaigns(), nextSessions);

    if (applyLongRest) {
      for (const actorId of participantActorIds) {
        const actor = (game as any)?.actors?.get?.(actorId);
        if (actor && typeof actor.longRest === "function") {
          try {
            await actor.longRest({ dialog: false, chat: true });
          } catch {
            try {
              await actor.longRest();
            } catch (err) {
              console.warn(`${MODULE_TITLE} | [Camping] longRest failed for ${actor.name}:`, err);
            }
          }
        }
      }

      // Re-apply Inspiration Dice earned tonight because DAE specialDuration=["longRest"] removes them during longRest()
      for (const award of awardsToPreserve) {
        const actor = (game as any)?.actors?.get?.(award.actorId);
        if (actor) {
          await grantInspirationDie(actor, award.variant);
        }
      }
    }

    (game as any)?.socket?.emit?.(`module.${MODULE_ID}`, {
      action: SOCKET_CAMP_CLOSE,
    } satisfies CampingSocketMessage);

    this.windowApp?.close?.();
    (ui as any)?.notifications?.info?.(UI_TEXT.infoCampEnded(session.campaignName));
  }

  public async gmRevertPhase(): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session) return;

    const { session: reverted, awardsToRevoke } = revertToPreviousPhase(session);
    for (const award of awardsToRevoke) {
      const actor = (game as any)?.actors?.get?.(award.actorId);
      if (actor) await revokeInspirationDie(actor, award.variant);
    }

    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [reverted.campaignId]: reverted,
    });

    if (reverted.phase !== "night") {
      (game as any)?.socket?.emit?.(`module.${MODULE_ID}`, {
        action: SOCKET_CAMP_OPEN,
      } satisfies CampingSocketMessage);
    }
  }

  public async gmToggleParticipantOutcome(participantId: string): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session) return;

    const res = toggleParticipantOutcomeManually(session, session.phase, participantId);
    for (const a of res.awardsToRevoke) {
      const actor = (game as any)?.actors?.get?.(a.actorId);
      if (actor) await revokeInspirationDie(actor, a.variant);
    }
    for (const a of res.awardsToGrant) {
      const actor = (game as any)?.actors?.get?.(a.actorId);
      if (actor) await grantInspirationDie(actor, a.variant);
    }

    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [res.session.campaignId]: res.session,
    });
  }

  public async gmResetParticipantRoll(participantId: string): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session) return;

    const res = resetParticipantRoll(session, session.phase, participantId);
    for (const a of res.awardsToRevoke) {
      const actor = (game as any)?.actors?.get?.(a.actorId);
      if (actor) await revokeInspirationDie(actor, a.variant);
    }

    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [res.session.campaignId]: res.session,
    });
  }

  public async gmAddParticipant(actorId: string): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session || !actorId) return;

    const candidates = collectSceneCandidateActors();
    const match = candidates.find((c) => c.actor.id === actorId);
    const actor = match?.actor ?? (game as any)?.actors?.get?.(actorId);
    if (!actor) return;

    const participant = detectActorCapabilities(actor, match?.tokenId ?? "");
    const next = addParticipantToSession(session, participant);
    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [next.campaignId]: next,
    });
  }

  public async gmRemoveParticipant(participantId: string): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session) return;

    const res = removeParticipantFromSession(session, participantId);
    for (const a of res.awardsToRevoke) {
      const actor = (game as any)?.actors?.get?.(a.actorId);
      if (actor) await revokeInspirationDie(actor, a.variant);
    }
    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [res.session.campaignId]: res.session,
    });
  }

  public async gmApproveSpell(spellEntryId: string, approve: boolean): Promise<void> {
    if (!(game as any)?.user?.isGM) return;
    const session = this.getVisibleSession();
    if (!session) return;

    const next = approveOrRejectCreativeSpell(session, spellEntryId, approve);
    await this.persistAndSync(this.getCampaigns(), {
      ...this.getSessions(),
      [next.campaignId]: next,
    });
  }

  // ============================================================================
  // Window HTML Rendering
  // ============================================================================

  public renderWindowHtml(): string {
    const isGM = Boolean((game as any)?.user?.isGM);
    const session = this.getVisibleSession();

    if (isGM && (!session || this.setupDraft.showManager)) {
      return this.renderGmManagerHtml(session);
    }
    if (!session) {
      return `<div class="et-camp-panel"><p class="et-camp-help">${escapeHtml(UI_TEXT.noSavedSessions)}</p></div>`;
    }

    return `
      ${this.renderTopbarHtml(session, isGM)}
      ${this.renderStepperHtml(session)}
      ${isGM && this.manageParticipantsOpen ? this.renderManageParticipantsHtml(session) : ""}
      ${this.renderSpellsDrawerHtml(session, isGM)}
      ${this.renderActivePhaseBodyHtml(session, isGM)}
    `;
  }

  private renderTopbarHtml(session: CampSession, isGM: boolean): string {
    const dcLabel =
      session.phase === "making-camp"
        ? UI_TEXT.makingCampDcBadgeLabel(session.makingCampDc)
        : UI_TEXT.activityDcBadgeLabel(session.activityDc);

    const gmButtons = isGM
      ? `
        ${
          session.phase !== "making-camp" && !(session.phase === "lookout" && session.makingCampSkipped)
            ? `<button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="gm-revert-phase"><i class="fa-solid fa-rotate-left"></i> ${escapeHtml(UI_TEXT.gmUndoPhaseBtn)}</button>`
            : ""
        }
        <button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="toggle-manage-participants"><i class="fa-solid fa-users"></i> ${escapeHtml(UI_TEXT.gmManageParticipantsBtn)}</button>
        <button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="pause-session"><i class="fa-solid fa-pause"></i> ${escapeHtml(UI_TEXT.pauseButton)}</button>
        <button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="open-manager"><i class="fa-solid fa-folder-open"></i> ${escapeHtml(UI_TEXT.sessionsToolbarBtn)}</button>
      `
      : "";

    return `
      <div class="et-camp-topbar">
        <div class="et-camp-brand">
          <div class="et-camp-brand-icon"><i class="fa-solid fa-campfire"></i></div>
          <div>
            <h2 class="et-camp-title">${escapeHtml(session.campaignName)}</h2>
            <p class="et-camp-subtitle">${escapeHtml(UI_TEXT.moduleBrand)} · ${escapeHtml(getPhaseLabelPtBr(session.phase))}</p>
          </div>
        </div>
        <div class="et-camp-topbar-actions">
          <span class="et-camp-dc-pill">${escapeHtml(dcLabel)}</span>
          ${gmButtons}
        </div>
      </div>
    `;
  }

  private renderStepperHtml(session: CampSession): string {
    const steps: Array<{ id: CampPhase; label: string }> = [
      { id: "making-camp", label: UI_TEXT.stepMakingCamp },
      { id: "lookout", label: UI_TEXT.stepLookout },
      { id: "activities", label: UI_TEXT.stepActivities },
      { id: "night", label: UI_TEXT.stepNight },
    ];
    const currentIndex = steps.findIndex((s) => s.id === session.phase);

    return `
      <div class="et-camp-stepper">
        ${steps
          .map((step, idx) => {
            const cls =
              idx === currentIndex
                ? "is-current"
                : idx < currentIndex || (step.id === "making-camp" && session.makingCampSkipped)
                  ? "is-done"
                  : "";
            return `<div class="et-camp-step ${cls}">${escapeHtml(step.label)}</div>`;
          })
          .join("")}
      </div>
    `;
  }

  private renderManageParticipantsHtml(session: CampSession): string {
    const existingIds = new Set(session.participants.map((p) => p.actorId));
    const available = collectSceneCandidateActors().filter((c) => !existingIds.has(c.actor.id));

    return `
      <div class="et-camp-panel">
        <div class="et-camp-panel-header">
          <h3 class="et-camp-panel-title">${escapeHtml(UI_TEXT.gmManageParticipantsBtn)}</h3>
        </div>
        <div class="et-camp-grid-2">
          <div class="et-camp-field">
            <label class="et-camp-label">${escapeHtml(UI_TEXT.gmAddParticipantLabel)}</label>
            <select class="et-camp-select" data-camp-field="add-participant-id">
              ${
                available.length > 0
                  ? available
                      .map(
                        (c) =>
                          `<option value="${escapeHtml(c.actor.id)}">${escapeHtml(c.actor.name)}</option>`
                      )
                      .join("")
                  : `<option value="">—</option>`
              }
            </select>
          </div>
          <div class="et-camp-field">
            <label class="et-camp-label">&nbsp;</label>
            <button type="button" class="et-camp-btn et-camp-btn-primary" data-camp-action="gm-add-participant" ${available.length === 0 ? "disabled" : ""}>
              <i class="fa-solid fa-user-plus"></i> ${escapeHtml(UI_TEXT.gmAddParticipantBtn)}
            </button>
          </div>
        </div>
        <div class="et-camp-gm-microbar">
          ${session.participants
            .map(
              (p) =>
                `<button type="button" class="et-camp-btn et-camp-btn-sm et-camp-btn-danger" data-camp-action="gm-remove-participant" data-participant-id="${escapeHtml(p.id)}">
                  <i class="fa-solid fa-user-minus"></i> ${escapeHtml(p.name)}
                </button>`
            )
            .join("")}
        </div>
      </div>
    `;
  }

  private renderGmManagerHtml(activeSession: CampSession | null): string {
    const campaigns = Object.values(this.getCampaigns()).sort(
      (a, b) => b.lastPlayedAt - a.lastPlayedAt
    );
    const sessions = Object.values(this.getSessions()).sort((a, b) => b.updatedAt - a.updatedAt);
    const candidates = collectSceneCandidateActors();
    const missclick = this.setupDraft.missclickPrompt;
    const deletePrompt = this.setupDraft.deleteCampaignPrompt;

    const missclickHtml = missclick
      ? `
        <div class="et-camp-warning-box">
          <strong><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(UI_TEXT.missclickTitle)}</strong>
          <p class="et-camp-help">${escapeHtml(
            UI_TEXT.missclickBody(
              missclick.campaignName,
              getPhaseLabelPtBr(missclick.existingPhase),
              formatTimestampPtBr(missclick.existingUpdatedAt)
            )
          )}</p>
          <div class="et-camp-warning-actions">
            <button type="button" class="et-camp-btn et-camp-btn-primary" data-camp-action="missclick-resume">
              <i class="fa-solid fa-play"></i> ${escapeHtml(UI_TEXT.missclickResumeBtn)}
            </button>
            <button type="button" class="et-camp-btn et-camp-btn-danger" data-camp-action="missclick-replace">
              <i class="fa-solid fa-arrows-rotate"></i> ${escapeHtml(UI_TEXT.missclickReplaceBtn)}
            </button>
            <button type="button" class="et-camp-btn" data-camp-action="missclick-cancel">${escapeHtml(UI_TEXT.cancelButton)}</button>
          </div>
        </div>
      `
      : "";

    const deletePromptHtml = deletePrompt
      ? `
        <div class="et-camp-warning-box">
          <strong><i class="fa-solid fa-trash"></i> ${escapeHtml(UI_TEXT.deleteCampaignConfirmTitle)}</strong>
          <p class="et-camp-help">${escapeHtml(
            UI_TEXT.deleteCampaignConfirmBody(deletePrompt.campaignName, deletePrompt.hasSession)
          )}</p>
          <div class="et-camp-warning-actions">
            <button type="button" class="et-camp-btn et-camp-btn-danger" data-camp-action="confirm-delete-campaign">
              <i class="fa-solid fa-trash"></i> ${escapeHtml(UI_TEXT.deleteCampaignConfirmBtn)}
            </button>
            <button type="button" class="et-camp-btn" data-camp-action="cancel-delete-campaign">${escapeHtml(UI_TEXT.cancelButton)}</button>
          </div>
        </div>
      `
      : "";

    const savedRows =
      sessions.length > 0
        ? sessions
            .map((s) => {
              const isAct = s.status === "active";
              return `
                <div class="et-camp-session-card ${isAct ? "is-active" : ""}">
                  <div>
                    <strong>${escapeHtml(s.campaignName)}</strong>
                    <span class="et-camp-pill ${isAct ? "is-ready" : ""}">${escapeHtml(isAct ? UI_TEXT.statusActive : UI_TEXT.statusPaused)}</span>
                    <div class="et-camp-subtitle">${escapeHtml(getPhaseLabelPtBr(s.phase))} · ${escapeHtml(UI_TEXT.dcBadgeLabel(s.activityDc))} · ${s.participants.length} p. · ${escapeHtml(formatTimestampPtBr(s.updatedAt))}</div>
                  </div>
                  <div class="et-camp-topbar-actions">
                    <button type="button" class="et-camp-btn et-camp-btn-sm et-camp-btn-primary" data-camp-action="resume-saved" data-campaign-id="${escapeHtml(s.campaignId)}">
                      <i class="fa-solid fa-play"></i> ${escapeHtml(UI_TEXT.resumeButton)}
                    </button>
                    <button type="button" class="et-camp-btn et-camp-btn-sm et-camp-btn-danger" data-camp-action="discard-saved" data-campaign-id="${escapeHtml(s.campaignId)}">
                      <i class="fa-solid fa-trash"></i> ${escapeHtml(UI_TEXT.discardButton)}
                    </button>
                  </div>
                </div>
              `;
            })
            .join("")
        : `<p class="et-camp-help">${escapeHtml(UI_TEXT.noSavedSessions)}</p>`;

    return `
      <div class="et-camp-topbar">
        <div class="et-camp-brand">
          <div class="et-camp-brand-icon"><i class="fa-solid fa-campfire"></i></div>
          <div>
            <h2 class="et-camp-title">${escapeHtml(UI_TEXT.managerTitle)}</h2>
            <p class="et-camp-subtitle">${escapeHtml(UI_TEXT.managerHelp)}</p>
          </div>
        </div>
        ${
          activeSession
            ? `<button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="close-manager"><i class="fa-solid fa-arrow-left"></i> Voltar ao Acampamento Ativo</button>`
            : ""
        }
      </div>

      ${missclickHtml}
      ${deletePromptHtml}

      <div class="et-camp-panel">
        <h3 class="et-camp-panel-title">${escapeHtml(UI_TEXT.savedSessionsTitle)}</h3>
        <div class="et-camp-session-list">${savedRows}</div>
      </div>

      <div class="et-camp-panel">
        <h3 class="et-camp-panel-title">${escapeHtml(UI_TEXT.newCampTitle)}</h3>
        <div class="et-camp-grid-2">
          <div class="et-camp-field">
            <label class="et-camp-label">${escapeHtml(UI_TEXT.campaignSelectLabel)}</label>
            <div class="et-camp-campaign-select-row">
              <select class="et-camp-select" data-camp-field="setup-campaign-id">
                ${campaigns
                  .map(
                    (c) =>
                      `<option value="${escapeHtml(c.id)}" ${this.setupDraft.selectedCampaignId === c.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`
                  )
                  .join("")}
                <option value="__new__" ${this.setupDraft.selectedCampaignId === "__new__" ? "selected" : ""}>${escapeHtml(UI_TEXT.campaignNewOption)}</option>
              </select>
              ${
                this.setupDraft.selectedCampaignId !== "__new__" &&
                Boolean(this.getCampaigns()[this.setupDraft.selectedCampaignId])
                  ? `<button type="button" class="et-camp-btn et-camp-btn-danger et-camp-btn-icon" data-camp-action="request-delete-campaign" title="${escapeHtml(UI_TEXT.deleteCampaignTooltip)}">
                      <i class="fa-solid fa-trash"></i>
                    </button>`
                  : ""
              }
            </div>
          </div>
          <div class="et-camp-field">
            <label class="et-camp-label">${escapeHtml(UI_TEXT.difficultyLabel)}</label>
            <select class="et-camp-select" data-camp-field="setup-difficulty">
              ${CAMPING_DIFFICULTY_OPTIONS.map(
                (opt) =>
                  `<option value="${escapeHtml(opt.value)}" ${this.setupDraft.difficulty === opt.value ? "selected" : ""}>${escapeHtml(opt.label)}</option>`
              ).join("")}
            </select>
          </div>
        </div>

        ${
          this.setupDraft.selectedCampaignId === "__new__"
            ? `<div class="et-camp-field">
                <input type="text" class="et-camp-input" data-camp-field="setup-new-campaign-name" placeholder="${escapeHtml(UI_TEXT.campaignNamePlaceholder)}" value="${escapeHtml(this.setupDraft.newCampaignName)}" />
              </div>`
            : ""
        }

        <p class="et-camp-help">${escapeHtml(
          CAMPING_DIFFICULTY_OPTIONS.find((o) => o.value === this.setupDraft.difficulty)?.description ?? ""
        )}</p>

        <div class="et-camp-field">
          <div class="et-camp-panel-header">
            <label class="et-camp-label">${escapeHtml(UI_TEXT.participantsLabel)}</label>
            <div class="et-camp-topbar-actions">
              <button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="setup-select-scene">${escapeHtml(UI_TEXT.selectSceneOnlyBtn)}</button>
              <button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="setup-select-all">${escapeHtml(UI_TEXT.selectAllParticipantsBtn)}</button>
              <button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="setup-clear-actors">${escapeHtml(UI_TEXT.clearParticipantsBtn)}</button>
            </div>
          </div>
          <div class="et-camp-token-picker">
            ${candidates
              .map((c) => {
                const selected = this.setupDraft.selectedActorIds.includes(c.actor.id);
                return `
                  <label class="et-camp-token-chip ${selected ? "is-selected" : ""}">
                    <input type="checkbox" data-camp-toggle-actor="${escapeHtml(c.actor.id)}" ${selected ? "checked" : ""} />
                    <img class="et-camp-avatar" src="${escapeHtml(c.actor.img)}" alt="${escapeHtml(c.actor.name)}" />
                    <span class="et-camp-token-info">
                      <span class="et-camp-token-name">${escapeHtml(c.actor.name)}</span>
                      ${!c.tokenId ? `<span class="et-camp-offscene-tag">${escapeHtml(UI_TEXT.offSceneBadge)}</span>` : ""}
                    </span>
                  </label>
                `;
              })
              .join("")}
          </div>
        </div>

        <div class="et-camp-footer">
          <button type="button" class="et-camp-btn" data-camp-action="close-window">${escapeHtml(UI_TEXT.cancelButton)}</button>
          <button type="button" class="et-camp-btn et-camp-btn-primary" data-camp-action="start-new-camp">
            <i class="fa-solid fa-campfire"></i> ${escapeHtml(UI_TEXT.startCampButton)}
          </button>
        </div>
      </div>
    `;
  }

  private renderSpellsDrawerHtml(session: CampSession, isGM: boolean): string {
    const activeCount = session.spells.filter((s) => s.approved).length;
    const pendingCount = session.spells.filter((s) => !s.approved).length;
    const partySpellNames = session.participants.flatMap((p) => p.knownSpellNames);
    const ownedPresets = new Set(detectPartyPresetSpells(partySpellNames));

    const headerBtn = `
      <div class="et-camp-panel-header">
        <button type="button" class="et-camp-btn et-camp-btn-azure et-camp-btn-sm" data-camp-action="toggle-spells-drawer">
          <i class="fa-solid fa-sparkles"></i> ${escapeHtml(UI_TEXT.spellsDrawerToggle)} (${activeCount}${pendingCount > 0 ? escapeHtml(UI_TEXT.spellsPendingSuffix(pendingCount)) : ""})
        </button>
      </div>
    `;

    if (!this.spellsDrawerOpen) return headerBtn;

    const presetChips = CAMP_SPELL_PRESETS.map((preset) => {
      const activeEntry = session.spells.find((s) => s.presetId === preset.id);
      const isActive = Boolean(activeEntry);
      const isOwned = ownedPresets.has(preset.id);
      return `
        <button type="button" class="et-camp-spell-chip ${isActive ? "is-active" : ""}" data-camp-action="toggle-preset-spell" data-preset-id="${escapeHtml(preset.id)}">
          <span class="et-camp-spell-name">
            <span><i class="fa-solid ${isActive ? "fa-check-circle" : "fa-circle"}"></i> ${escapeHtml(preset.name)}</span>
            ${isOwned ? `<span class="et-camp-pill is-azure">${escapeHtml(UI_TEXT.spellsPresetPartyOwned)}</span>` : ""}
          </span>
          <span class="et-camp-spell-desc">${escapeHtml(preset.description)}</span>
        </button>
      `;
    }).join("");

    const creativeEntries = session.spells
      .filter((s) => !s.presetId)
      .map((s) => {
        const effLabel =
          CREATIVE_SPELL_EFFECT_OPTIONS.find((o) => o.value === s.effectType)?.label ?? s.effectType;
        return `
          <div class="et-camp-creative-row">
            <div>
              <strong>${escapeHtml(s.name)}</strong> · <span class="et-camp-subtitle">${escapeHtml(effLabel)} (${escapeHtml(s.addedByName)})</span>
              ${!s.approved ? `<span class="et-camp-pill is-warning">${escapeHtml(UI_TEXT.spellsPendingApproval)}</span>` : `<span class="et-camp-pill is-ready">${escapeHtml(UI_TEXT.statusActive)}</span>`}
            </div>
            ${
              isGM
                ? `<div class="et-camp-topbar-actions">
                    ${!s.approved ? `<button type="button" class="et-camp-btn et-camp-btn-sm et-camp-btn-emerald" data-camp-action="gm-approve-spell" data-spell-id="${escapeHtml(s.id)}">${escapeHtml(UI_TEXT.spellsApproveBtn)}</button>` : ""}
                    <button type="button" class="et-camp-btn et-camp-btn-sm et-camp-btn-danger" data-camp-action="gm-reject-spell" data-spell-id="${escapeHtml(s.id)}">${escapeHtml(UI_TEXT.spellsRejectBtn)}</button>
                  </div>`
                : ""
            }
          </div>
        `;
      })
      .join("");

    return `
      ${headerBtn}
      <div class="et-camp-spells-drawer">
        <div class="et-camp-spell-chips">${presetChips}</div>
        ${creativeEntries}
        <div class="et-camp-grid-2">
          <input type="text" class="et-camp-input" data-camp-field="creative-spell-name" placeholder="${escapeHtml(UI_TEXT.spellsCreativeNamePlaceholder)}" />
          <select class="et-camp-select" data-camp-field="creative-spell-effect">
            ${CREATIVE_SPELL_EFFECT_OPTIONS.map(
              (o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`
            ).join("")}
          </select>
        </div>
        <div class="et-camp-grid-2">
          <select class="et-camp-select" data-camp-field="creative-spell-target">
            <option value="">${escapeHtml(UI_TEXT.spellsCreativeTargetAny)}</option>
            ${session.participants
              .map((p) => `<option value="${escapeHtml(p.actorId)}">${escapeHtml(p.name)}</option>`)
              .join("")}
          </select>
          <button type="button" class="et-camp-btn et-camp-btn-azure" data-camp-action="add-creative-spell">
            <i class="fa-solid fa-plus"></i> ${escapeHtml(UI_TEXT.spellsCreativeAddBtn)}
          </button>
        </div>
      </div>
    `;
  }

  private renderActivePhaseBodyHtml(session: CampSession, isGM: boolean): string {
    switch (session.phase) {
      case "making-camp":
        return this.renderMakingCampPhaseHtml(session, isGM);
      case "lookout":
        return this.renderLookoutPhaseHtml(session, isGM);
      case "activities":
        return this.renderActivitiesPhaseHtml(session, isGM);
      case "night":
        return this.renderNightPanelHtml(session);
    }
  }

  private renderMakingCampPhaseHtml(session: CampSession, isGM: boolean): string {
    const cards = session.participants
      .map((p) => {
        const canEdit = (isGM || userOwnsActor(p.actorId)) && p.makingCamp.rollTotal === null;
        const locked = p.makingCamp.ready || p.makingCamp.rollTotal !== null;
        const pillHtml =
          p.makingCamp.rollTotal !== null
            ? `<span class="et-camp-pill ${p.makingCamp.passed ? "is-success" : "is-failure"}">${escapeHtml(
                p.makingCamp.passed
                  ? UI_TEXT.statusRolledPass(p.makingCamp.rollTotal)
                  : UI_TEXT.statusRolledFail(p.makingCamp.rollTotal)
              )}</span>`
            : `<span class="et-camp-pill ${p.makingCamp.ready ? "is-ready" : ""}">${escapeHtml(
                p.makingCamp.ready ? UI_TEXT.statusReady : UI_TEXT.statusPending
              )}</span>`;

        const quickButtons = MAKING_CAMP_QUICK_SKILLS.map((sk) => {
          const isSel = p.makingCamp.skillKey === sk.key;
          return `<button type="button" class="et-camp-ability-pill ${isSel ? "is-selected" : ""}" data-camp-action="mc-select-skill" data-participant-id="${escapeHtml(p.id)}" data-skill-key="${escapeHtml(sk.key)}" data-default-ability="${escapeHtml(sk.defaultAbility)}" ${!canEdit || locked ? "disabled" : ""}>${escapeHtml(sk.label)}</button>`;
        }).join("");

        const abilityPills = (
          p.makingCamp.skillKey === "sur" ? MAKING_CAMP_ALLOWED_ABILITIES : ABILITY_KEYS
        )
          .map((ab) => {
            const isSel = p.makingCamp.ability === ab;
            return `<button type="button" class="et-camp-ability-pill ${isSel ? "is-selected" : ""}" data-camp-action="mc-select-ability" data-participant-id="${escapeHtml(p.id)}" data-ability="${escapeHtml(ab)}" ${!canEdit || locked ? "disabled" : ""}>${escapeHtml(ABILITY_LABELS[ab])}</button>`;
          })
          .join("");

        return `
          <div class="et-camp-participant-card ${p.makingCamp.ready ? "is-ready" : ""}" data-participant-id="${escapeHtml(p.id)}">
            <div class="et-camp-participant-head">
              <div class="et-camp-participant-identity">
                <img class="et-camp-avatar" src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" />
                <span class="et-camp-participant-name">${escapeHtml(p.name)}</span>
              </div>
              ${pillHtml}
            </div>

            <div class="et-camp-field">
              <span class="et-camp-label">${escapeHtml(UI_TEXT.makingCampSkillLabel)}</span>
              <div class="et-camp-ability-pills">${quickButtons}</div>
            </div>

            <div class="et-camp-field">
              <span class="et-camp-label">${escapeHtml(UI_TEXT.abilityOverrideLabel)}</span>
              <div class="et-camp-ability-pills">${abilityPills}</div>
            </div>

            <label class="et-camp-checkbox-row">
              <input type="checkbox" data-camp-action="mc-toggle-gear" data-participant-id="${escapeHtml(p.id)}" ${p.makingCamp.lacksCampingGear ? "checked" : ""} ${!canEdit || locked ? "disabled" : ""} />
              <span>${escapeHtml(UI_TEXT.makingCampNoGearLabel)}</span>
            </label>

            ${
              canEdit
                ? p.makingCamp.ready
                  ? `<button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="mc-set-ready" data-participant-id="${escapeHtml(p.id)}" data-ready="false">${escapeHtml(UI_TEXT.cancelReadyBtn)}</button>`
                  : `<button type="button" class="et-camp-btn et-camp-btn-sm et-camp-btn-emerald" data-camp-action="mc-set-ready" data-participant-id="${escapeHtml(p.id)}" data-ready="true">${escapeHtml(UI_TEXT.confirmReadyBtn)}</button>`
                : ""
            }

            ${
              isGM
                ? `<div class="et-camp-gm-microbar">
                    ${p.makingCamp.rollTotal !== null ? `<button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="gm-toggle-outcome" data-participant-id="${escapeHtml(p.id)}">${escapeHtml(UI_TEXT.gmTogglePassBtn)}</button>` : ""}
                    ${p.makingCamp.rollTotal !== null ? `<button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="gm-reroll-participant" data-participant-id="${escapeHtml(p.id)}">${escapeHtml(UI_TEXT.gmRerollBtn)}</button>` : ""}
                  </div>`
                : ""
            }
          </div>
        `;
      })
      .join("");

    const allReady = session.participants.every((p) => p.makingCamp.ready || p.makingCamp.rollTotal !== null);

    return `
      <div class="et-camp-panel">
        <div class="et-camp-panel-header">
          <h3 class="et-camp-panel-title">${escapeHtml(UI_TEXT.makingCampTitle)}</h3>
        </div>
        <p class="et-camp-help">${escapeHtml(UI_TEXT.makingCampHelp)}</p>
        <div class="et-camp-participant-grid">${cards}</div>
        ${
          isGM
            ? `<div class="et-camp-footer">
                <button type="button" class="et-camp-btn" data-camp-action="gm-force-making-camp">${escapeHtml(UI_TEXT.forceAdvanceMakingCampBtn)}</button>
                <button type="button" class="et-camp-btn et-camp-btn-primary" data-camp-action="gm-start-making-camp" ${!allReady ? "" : ""}>
                  <i class="fa-solid fa-dice-d20"></i> ${escapeHtml(UI_TEXT.startMakingCampRollsBtn)}
                </button>
              </div>`
            : `<div class="et-camp-waiting-banner"><i class="fa-solid fa-hourglass-half"></i> ${escapeHtml(UI_TEXT.statusWaitingGm)}</div>`
        }
      </div>
    `;
  }

  private renderLookoutPhaseHtml(session: CampSession, isGM: boolean): string {
    const cards = session.participants
      .map((p) => {
        const canEdit = (isGM || userOwnsActor(p.actorId)) && p.lookoutRollTotal === null;
        const locked = p.lookoutReady || p.lookoutRollTotal !== null;
        const mods = resolveLookoutRollModifiers(p, session.spells);

        const pill = p.isLookout
          ? `<span class="et-camp-pill is-warning"><i class="fa-solid fa-eye"></i> ${escapeHtml(UI_TEXT.statusLookoutYes)}</span>`
          : `<span class="et-camp-pill">${escapeHtml(UI_TEXT.statusLookoutNo)}</span>`;

        const readyPill = `<span class="et-camp-pill ${p.lookoutReady ? "is-ready" : ""}">${escapeHtml(
          p.lookoutReady ? UI_TEXT.statusReady : UI_TEXT.statusPending
        )}</span>`;

        const modPill = mods.autoSuccess
          ? `<span class="et-camp-pill is-ready">${escapeHtml(UI_TEXT.statusAutoPass)}</span>`
          : !p.lookoutHasGearOrMagic && mods.advantage
            ? `<span class="et-camp-pill is-azure">Vantagem (Magia)</span>`
            : "";

        return `
          <div class="et-camp-participant-card ${p.lookoutReady ? "is-ready" : ""}">
            <div class="et-camp-participant-head">
              <div class="et-camp-participant-identity">
                <img class="et-camp-avatar" src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" />
                <span class="et-camp-participant-name">${escapeHtml(p.name)}</span>
              </div>
              <div class="et-camp-topbar-actions">${pill}${readyPill}</div>
            </div>

            ${modPill ? `<div class="et-camp-topbar-actions">${modPill}</div>` : ""}

            <div class="et-camp-ability-pills">
              <button type="button" class="et-camp-btn et-camp-btn-sm ${p.isLookout ? "et-camp-btn-primary" : ""}" data-camp-action="lk-set-duty" data-participant-id="${escapeHtml(p.id)}" data-lookout="true" ${!canEdit || locked ? "disabled" : ""}>${escapeHtml(UI_TEXT.lookoutToggleYes)}</button>
              <button type="button" class="et-camp-btn et-camp-btn-sm ${!p.isLookout ? "et-camp-btn-emerald" : ""}" data-camp-action="lk-set-duty" data-participant-id="${escapeHtml(p.id)}" data-lookout="false" ${!canEdit || locked ? "disabled" : ""}>${escapeHtml(UI_TEXT.lookoutToggleNo)}</button>
            </div>

            ${
              p.isLookout
                ? `<label class="et-camp-checkbox-row">
                    <input type="checkbox" data-camp-action="lk-toggle-gear" data-participant-id="${escapeHtml(p.id)}" ${p.lookoutHasGearOrMagic ? "checked" : ""} ${!canEdit || locked ? "disabled" : ""} />
                    <span>${escapeHtml(UI_TEXT.lookoutBonusGearLabel)}</span>
                  </label>`
                : ""
            }

            ${
              canEdit
                ? p.lookoutReady
                  ? `<button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="lk-set-ready" data-participant-id="${escapeHtml(p.id)}" data-ready="false">${escapeHtml(UI_TEXT.cancelReadyBtn)}</button>`
                  : `<button type="button" class="et-camp-btn et-camp-btn-sm et-camp-btn-emerald" data-camp-action="lk-set-ready" data-participant-id="${escapeHtml(p.id)}" data-ready="true">${escapeHtml(UI_TEXT.confirmReadyBtn)}</button>`
                : ""
            }
          </div>
        `;
      })
      .join("");

    const lookoutsCount = getLookoutParticipants(session).length;

    return `
      <div class="et-camp-panel">
        <div class="et-camp-panel-header">
          <h3 class="et-camp-panel-title">${escapeHtml(UI_TEXT.lookoutTitle)}</h3>
        </div>
        <p class="et-camp-help">${escapeHtml(UI_TEXT.lookoutHelp)}</p>
        <div class="et-camp-participant-grid">${cards}</div>
        ${
          isGM
            ? `<div class="et-camp-footer">
                <span class="et-camp-help">${escapeHtml(UI_TEXT.lookoutCountLabel(lookoutsCount))} · ${escapeHtml(UI_TEXT.activityDcBadgeLabel(session.activityDc))}</span>
                <button type="button" class="et-camp-btn et-camp-btn-primary" data-camp-action="gm-start-lookout">
                  <i class="fa-solid fa-eye"></i> ${escapeHtml(
                    lookoutsCount > 0 ? UI_TEXT.startLookoutRollsBtn : UI_TEXT.skipLookoutToActivitiesBtn
                  )}
                </button>
              </div>`
            : `<div class="et-camp-waiting-banner"><i class="fa-solid fa-hourglass-half"></i> ${escapeHtml(UI_TEXT.statusWaitingGm)}</div>`
        }
      </div>
    `;
  }

  private renderActivitiesPhaseHtml(session: CampSession, isGM: boolean): string {
    const lookouts = session.participants.filter((p) => p.isLookout);
    const activeParticipants = session.participants.filter((p) => !p.isLookout);

    const lookoutStripHtml =
      lookouts.length > 0
        ? `
          <div class="et-camp-lookout-strip">
            <span class="et-camp-label"><i class="fa-solid fa-eye"></i> ${escapeHtml(UI_TEXT.lookoutExcludedStripTitle)}</span>
            <div class="et-camp-lookout-strip-list">
              ${lookouts
                .map(
                  (p) => `
                    <span class="et-camp-lookout-chip">
                      <img class="et-camp-avatar is-sm" src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" />
                      <span>${escapeHtml(p.name)}</span>
                      <span class="et-camp-pill is-warning">${escapeHtml(UI_TEXT.statusLookoutYes)}</span>
                    </span>
                  `
                )
                .join("")}
            </div>
          </div>
        `
        : "";

    const cards = activeParticipants
      .map((p) => {

        const canEdit = (isGM || userOwnsActor(p.actorId)) && p.activity.rollTotal === null;
        const locked = p.activity.ready || p.activity.rollTotal !== null;
        const def = CAMP_ACTIVITY_DEFINITIONS.find((d) => d.id === p.activity.activityId)!;
        const checkSpec = resolveActivityCheckSpec(p, session.spells);
        const eligibleAllies = getEligibleInspirationAllies(session, p.actorId);

        const pillHtml =
          p.activity.rollTotal !== null
            ? `<span class="et-camp-pill ${p.activity.passed ? "is-success" : "is-failure"}">${escapeHtml(
                p.activity.passed
                  ? UI_TEXT.statusRolledPass(p.activity.rollTotal)
                  : UI_TEXT.statusRolledFail(p.activity.rollTotal)
              )}</span>`
            : `<span class="et-camp-pill ${p.activity.ready ? "is-ready" : ""}">${escapeHtml(
                p.activity.ready ? UI_TEXT.statusReady : UI_TEXT.statusPending
              )}</span>`;

        const activityButtons = CAMP_ACTIVITY_DEFINITIONS.map((act) => {
          const isSel = p.activity.activityId === act.id;
          return `
            <button type="button" class="et-camp-activity-card ${isSel ? "is-selected" : ""}" data-camp-action="act-select-activity" data-participant-id="${escapeHtml(p.id)}" data-activity-id="${escapeHtml(act.id)}" data-default-ability="${escapeHtml(act.defaultAbility)}" ${!canEdit || locked ? "disabled" : ""}>
              <span class="et-camp-activity-title"><i class="${escapeHtml(act.icon)}"></i> ${escapeHtml(act.title)}</span>
              <span class="et-camp-activity-meta">${escapeHtml(act.testLabel)}</span>
            </button>
          `;
        }).join("");

        const abilityPills = ABILITY_KEYS.map((ab) => {
          const isSel = p.activity.abilityOverride === ab;
          return `<button type="button" class="et-camp-ability-pill ${isSel ? "is-selected" : ""}" data-camp-action="act-select-ability" data-participant-id="${escapeHtml(p.id)}" data-ability="${escapeHtml(ab)}" ${!canEdit || locked ? "disabled" : ""}>${escapeHtml(ABILITY_LABELS[ab])}</button>`;
        }).join("");

        let detailsHtml = "";
        if (p.activity.activityId === "cook-food" || p.activity.activityId === "brew-drinks") {
          const subOpts = p.activity.activityId === "cook-food" ? COOK_SUB_OPTIONS : BREW_SUB_OPTIONS;
          detailsHtml += `
            <select class="et-camp-select" data-camp-action="act-select-suboption" data-participant-id="${escapeHtml(p.id)}" ${!canEdit || locked ? "disabled" : ""}>
              ${subOpts
                .map(
                  (o) =>
                    `<option value="${escapeHtml(o.value)}" ${p.activity.subOption === o.value ? "selected" : ""}>${escapeHtml(o.label)}</option>`
                )
                .join("")}
            </select>
          `;
        }

        if (def.requiresTargetAlly) {
          detailsHtml += `
            <div class="et-camp-field">
              <label class="et-camp-label">${escapeHtml(UI_TEXT.targetAllyLabel)}</label>
              <select class="et-camp-select" data-camp-action="act-select-ally" data-participant-id="${escapeHtml(p.id)}" ${!canEdit || locked ? "disabled" : ""}>
                <option value="">— Selecione um aliado —</option>
                ${eligibleAllies
                  .map(
                    (ally) =>
                      `<option value="${escapeHtml(ally.actorId)}" ${p.activity.targetAllyActorId === ally.actorId ? "selected" : ""}>${escapeHtml(ally.name)}</option>`
                  )
                  .join("")}
              </select>
            </div>
          `;
        }

        if (
          (p.activity.activityId === "repair-item" || p.activity.activityId === "playGame") &&
          p.availableTools.length > 0
        ) {
          detailsHtml += `
            <div class="et-camp-field">
              <label class="et-camp-label">${escapeHtml(UI_TEXT.selectToolLabel)}</label>
              <select class="et-camp-select" data-camp-action="act-select-tool" data-participant-id="${escapeHtml(p.id)}" ${!canEdit || locked ? "disabled" : ""}>
                <option value="">Check direto de Atributo</option>
                ${p.availableTools
                  .map(
                    (t) =>
                      `<option value="${escapeHtml(t.key)}" data-tool-slug="${escapeHtml(t.slug)}" ${p.activity.toolKey === t.key ? "selected" : ""}>${escapeHtml(t.label)}</option>`
                  )
                  .join("")}
              </select>
            </div>
          `;
        }

        if (def.supportsCustomRoll) {
          const curType = p.activity.customRollType ?? "skill";
          const curKey = p.activity.customRollKey ?? "sur";
          detailsHtml += `
            ${
              p.activity.activityId === "improvised"
                ? `<input type="text" class="et-camp-input" data-camp-action="act-improvised-desc" data-participant-id="${escapeHtml(p.id)}" placeholder="${escapeHtml(UI_TEXT.improvisedDescPlaceholder)}" value="${escapeHtml(p.activity.improvisedDescription ?? "")}" ${!canEdit || locked ? "disabled" : ""} />`
                : ""
            }
            <div class="et-camp-grid-2">
              <select class="et-camp-select" data-camp-action="act-custom-type" data-participant-id="${escapeHtml(p.id)}" ${!canEdit || locked ? "disabled" : ""}>
                <option value="skill" ${curType === "skill" ? "selected" : ""}>Skill</option>
                <option value="ability" ${curType === "ability" ? "selected" : ""}>Ability Check</option>
                <option value="tool" ${curType === "tool" ? "selected" : ""}>Tool</option>
              </select>
              ${
                curType === "skill"
                  ? `<select class="et-camp-select" data-camp-action="act-custom-key" data-participant-id="${escapeHtml(p.id)}" ${!canEdit || locked ? "disabled" : ""}>
                      ${DND5E_SKILLS.map(
                        (s) =>
                          `<option value="${escapeHtml(s.key)}" ${curKey === s.key ? "selected" : ""}>${escapeHtml(s.label)}</option>`
                      ).join("")}
                    </select>`
                  : curType === "tool"
                    ? `<select class="et-camp-select" data-camp-action="act-custom-key" data-participant-id="${escapeHtml(p.id)}" ${!canEdit || locked ? "disabled" : ""}>
                        ${
                          p.availableTools.length > 0
                            ? p.availableTools
                                .map(
                                  (t) =>
                                    `<option value="${escapeHtml(t.key)}" ${curKey === t.key ? "selected" : ""}>${escapeHtml(t.label)}</option>`
                                )
                                .join("")
                            : `<option value="int">Tool Check (INT)</option>`
                        }
                      </select>`
                    : `<select class="et-camp-select" data-camp-action="act-custom-key" data-participant-id="${escapeHtml(p.id)}" ${!canEdit || locked ? "disabled" : ""}>
                        ${ABILITY_KEYS.map(
                          (ab) =>
                            `<option value="${escapeHtml(ab)}" ${curKey === ab ? "selected" : ""}>${escapeHtml(ABILITY_LABELS[ab])}</option>`
                        ).join("")}
                      </select>`
              }
            </div>
            ${
              p.activity.activityId === "improvised" && isGM
                ? `<label class="et-camp-checkbox-row">
                    <input type="checkbox" data-camp-action="act-improvised-grant-insp" data-participant-id="${escapeHtml(p.id)}" ${p.activity.improvisedGrantsInspiration ? "checked" : ""} />
                    <span>${escapeHtml(UI_TEXT.improvisedGrantInspLabel)}</span>
                  </label>`
                : ""
            }
          `;
        }

        const blessBadges: string[] = [];
        if (p.hasShowMustGoOn) {
          blessBadges.push(`<span class="et-camp-pill is-azure">✦ ${escapeHtml(BLESSING_SHOW_NAME)}</span>`);
        }
        if (p.hasSolitude) {
          blessBadges.push(`<span class="et-camp-pill is-azure">✦ ${escapeHtml(BLESSING_SOLITUDE_NAME)}</span>`);
        }
        if (checkSpec.advantage) {
          blessBadges.push(`<span class="et-camp-pill is-ready">Vantagem</span>`);
        }

        return `
          <div class="et-camp-participant-card ${p.activity.ready ? "is-ready" : ""}" data-participant-id="${escapeHtml(p.id)}">
            <div class="et-camp-participant-head">
              <div class="et-camp-participant-identity">
                <img class="et-camp-avatar" src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" />
                <span class="et-camp-participant-name">${escapeHtml(p.name)}</span>
              </div>
              ${pillHtml}
            </div>

            ${blessBadges.length > 0 ? `<div class="et-camp-topbar-actions">${blessBadges.join("")}</div>` : ""}

            <div class="et-camp-activity-grid">${activityButtons}</div>

            <div class="et-camp-field">
              <span class="et-camp-label">${escapeHtml(UI_TEXT.abilityOverrideLabel)} <strong>${escapeHtml(formatActivityRollLabel(checkSpec))}</strong></span>
              <div class="et-camp-ability-pills">${abilityPills}</div>
            </div>

            ${detailsHtml}

            ${
              canEdit
                ? p.activity.ready
                  ? `<button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="act-set-ready" data-participant-id="${escapeHtml(p.id)}" data-ready="false">${escapeHtml(UI_TEXT.cancelReadyBtn)}</button>`
                  : `<button type="button" class="et-camp-btn et-camp-btn-sm et-camp-btn-emerald" data-camp-action="act-set-ready" data-participant-id="${escapeHtml(p.id)}" data-ready="true">${escapeHtml(UI_TEXT.confirmReadyBtn)}</button>`
                : ""
            }

            ${
              isGM
                ? `<div class="et-camp-gm-microbar">
                    ${p.activity.rollTotal !== null ? `<button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="gm-toggle-outcome" data-participant-id="${escapeHtml(p.id)}">${escapeHtml(UI_TEXT.gmTogglePassBtn)}</button>` : ""}
                    ${p.activity.rollTotal !== null ? `<button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="gm-reroll-participant" data-participant-id="${escapeHtml(p.id)}">${escapeHtml(UI_TEXT.gmRerollBtn)}</button>` : ""}
                  </div>`
                : ""
            }
          </div>
        `;
      })
      .join("");

    return `
      <div class="et-camp-panel">
        <div class="et-camp-panel-header">
          <h3 class="et-camp-panel-title">${escapeHtml(UI_TEXT.activitiesTitle)}</h3>
        </div>
        <p class="et-camp-help">${escapeHtml(UI_TEXT.activitiesHelp)}</p>
        ${lookoutStripHtml}
        ${
          activeParticipants.length > 0
            ? `<div class="et-camp-participant-grid is-activities">${cards}</div>`
            : `<p class="et-camp-help">${escapeHtml(UI_TEXT.lookoutExcludedNotice)}</p>`
        }
        ${
          isGM
            ? `<div class="et-camp-footer">
                <button type="button" class="et-camp-btn" data-camp-action="gm-force-activities">${escapeHtml(UI_TEXT.forceAdvanceActivitiesBtn)}</button>
                <button type="button" class="et-camp-btn et-camp-btn-primary" data-camp-action="gm-start-activities">
                  <i class="fa-solid fa-dice-d20"></i> ${escapeHtml(UI_TEXT.startActivitiesRollsBtn)}
                </button>
              </div>`
            : `<div class="et-camp-waiting-banner"><i class="fa-solid fa-hourglass-half"></i> ${escapeHtml(UI_TEXT.statusWaitingGm)}</div>`
        }
      </div>
    `;
  }

  private renderNightPanelHtml(session: CampSession): string {
    const lookouts = getLookoutParticipants(session);
    const selectable = lookouts.length > 0 ? lookouts : session.participants;
    const selectedIds =
      this.nightDraft.selectedLookoutIds && this.nightDraft.selectedLookoutIds.length > 0
        ? this.nightDraft.selectedLookoutIds
        : selectable.map((p) => p.id);

    const lookoutChips = selectable
      .map((p) => {
        const checked = selectedIds.includes(p.id);
        const mods = resolveNightPerceptionModifiers(p, session.spells);
        const modTag = mods.advantage
          ? `<span class="et-camp-pill is-ready">Vantagem</span>`
          : mods.disadvantage
            ? `<span class="et-camp-pill is-failure">Desvantagem</span>`
            : `<span class="et-camp-pill">Normal</span>`;
        return `
          <label class="et-camp-token-chip ${checked ? "is-selected" : ""}">
            <input type="checkbox" data-camp-night-lookout="${escapeHtml(p.id)}" ${checked ? "checked" : ""} />
            <img class="et-camp-avatar" src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" />
            <span>${escapeHtml(p.name)}</span>
            ${modTag}
          </label>
        `;
      })
      .join("");

    const eventsLog =
      session.nightEvents.length > 0
        ? session.nightEvents
            .map((e) => {
              const label = e.kind === "ambush" ? UI_TEXT.nightAmbushTitle : UI_TEXT.nightFalseAlertTitle;
              const status = e.overallPassed ? "Percebido" : "Falha";
              return `<div class="et-camp-creative-row">
                <span><strong>${escapeHtml(label)}</strong> (CD ${e.dc})</span>
                <span class="et-camp-pill ${e.overallPassed ? "is-success" : "is-failure"}">${escapeHtml(status)}</span>
              </div>`;
            })
            .join("")
        : `<p class="et-camp-help">Nenhum incidente disparado ainda.</p>`;

    const falseDc = this.nightDraft.falseAlertDc ?? session.activityDc;

    return `
      <div class="et-camp-panel">
        <div class="et-camp-panel-header">
          <h3 class="et-camp-panel-title">${escapeHtml(UI_TEXT.nightPanelTitle)}</h3>
        </div>
        <p class="et-camp-help">${escapeHtml(UI_TEXT.nightPanelHelp)}</p>

        ${lookouts.length === 0 ? `<div class="et-camp-warning-box">${escapeHtml(UI_TEXT.nightNoLookoutsWarn)}</div>` : ""}

        <div class="et-camp-field">
          <label class="et-camp-label">${escapeHtml(UI_TEXT.nightLookoutSelectLabel)}</label>
          <div class="et-camp-token-picker">${lookoutChips}</div>
        </div>

        <label class="et-camp-checkbox-row">
          <input type="checkbox" data-camp-field="night-blind" ${this.nightDraft.blind ? "checked" : ""} />
          <span>${escapeHtml(UI_TEXT.nightBlindToggleLabel)}</span>
        </label>

        <div class="et-camp-night-actions">
          <div class="et-camp-panel">
            <h4 class="et-camp-panel-title"><i class="fa-solid fa-skull"></i> ${escapeHtml(UI_TEXT.nightAmbushTitle)}</h4>
            <div class="et-camp-field">
              <label class="et-camp-label">${escapeHtml(UI_TEXT.nightAmbushDcLabel)}</label>
              <input type="number" class="et-camp-input" data-camp-field="night-ambush-dc" value="${this.nightDraft.ambushDc}" min="1" max="40" />
            </div>
            <button type="button" class="et-camp-btn et-camp-btn-sm" data-camp-action="night-pull-stealth">
              <i class="fa-solid fa-user-secret"></i> ${escapeHtml(UI_TEXT.nightPullStealthBtn)}
            </button>
            <button type="button" class="et-camp-btn et-camp-btn-danger" data-camp-action="night-trigger-ambush">
              <i class="fa-solid fa-swords"></i> ${escapeHtml(UI_TEXT.nightTriggerAmbushBtn)}
            </button>
          </div>

          <div class="et-camp-panel">
            <h4 class="et-camp-panel-title"><i class="fa-solid fa-moon"></i> ${escapeHtml(UI_TEXT.nightFalseAlertTitle)}</h4>
            <div class="et-camp-field">
              <label class="et-camp-label">${escapeHtml(UI_TEXT.nightFalseAlertDcLabel)}</label>
              <input type="number" class="et-camp-input" data-camp-field="night-false-dc" value="${falseDc}" min="1" max="40" />
            </div>
            <button type="button" class="et-camp-btn et-camp-btn-azure" data-camp-action="night-trigger-false-alert">
              <i class="fa-solid fa-ear-listen"></i> ${escapeHtml(UI_TEXT.nightTriggerFalseAlertBtn)}
            </button>
          </div>
        </div>

        <div class="et-camp-field">
          <label class="et-camp-label">${escapeHtml(UI_TEXT.nightEventsLogTitle)}</label>
          ${eventsLog}
        </div>

        <div class="et-camp-footer">
          <label class="et-camp-checkbox-row">
            <input type="checkbox" data-camp-field="night-apply-long-rest" ${this.nightDraft.applyLongRest ? "checked" : ""} />
            <span>${escapeHtml(UI_TEXT.nightApplyLongRestLabel)}</span>
          </label>
          <button type="button" class="et-camp-btn et-camp-btn-primary" data-camp-action="end-camp">
            <i class="fa-solid fa-sun"></i> ${escapeHtml(UI_TEXT.endCampBtn)}
          </button>
        </div>
      </div>
    `;
  }

  // ============================================================================
  // DOM Event Binding
  // ============================================================================

  public bindWindowEvents(root: HTMLElement): void {
    if (root.dataset?.etCampEventsBound === "true") return;
    if (root.dataset) root.dataset.etCampEventsBound = "true";

    root.addEventListener("input", (ev) => {
      const target = ev.target as HTMLElement;
      if (target?.dataset?.campField === "setup-new-campaign-name") {
        this.setupDraft.newCampaignName = (target as HTMLInputElement).value;
      }
    });

    root.addEventListener("change", async (ev) => {
      const target = ev.target as HTMLElement;
      const field = target.dataset.campField;

      if (field === "setup-campaign-id") {
        this.setupDraft.selectedCampaignId = (target as HTMLSelectElement).value;
        this.setupDraft.deleteCampaignPrompt = null;
        this.windowApp?.render(true);
        return;
      }
      if (field === "setup-difficulty") {
        this.setupDraft.difficulty = (target as HTMLSelectElement).value as CampDifficultyMode;
        this.windowApp?.render(true);
        return;
      }
      if (field === "setup-new-campaign-name") {
        this.setupDraft.newCampaignName = (target as HTMLInputElement).value;
        return;
      }
      if (field === "night-blind") {
        this.nightDraft.blind = (target as HTMLInputElement).checked;
        return;
      }
      if (field === "night-ambush-dc") {
        this.nightDraft.ambushDc = Number((target as HTMLInputElement).value) || 10;
        return;
      }
      if (field === "night-false-dc") {
        this.nightDraft.falseAlertDc = Number((target as HTMLInputElement).value) || 10;
        return;
      }
      if (field === "night-apply-long-rest") {
        this.nightDraft.applyLongRest = (target as HTMLInputElement).checked;
        return;
      }

      const actorToggleId = target.dataset.campToggleActor;
      if (actorToggleId) {
        const checked = (target as HTMLInputElement).checked;
        this.setupDraft.selectedActorIds = checked
          ? Array.from(new Set([...this.setupDraft.selectedActorIds, actorToggleId]))
          : this.setupDraft.selectedActorIds.filter((id) => id !== actorToggleId);
        target.closest?.(".et-camp-token-chip")?.classList.toggle("is-selected", checked);
        return;
      }

      const nightLookoutId = target.dataset.campNightLookout;
      if (nightLookoutId) {
        const checked = (target as HTMLInputElement).checked;
        const session = this.getVisibleSession();
        const lookouts = session ? getLookoutParticipants(session) : [];
        const base =
          this.nightDraft.selectedLookoutIds ??
          (lookouts.length > 0 ? lookouts : session?.participants ?? []).map((p) => p.id);
        this.nightDraft.selectedLookoutIds = checked
          ? Array.from(new Set([...base, nightLookoutId]))
          : base.filter((id) => id !== nightLookoutId);
        target.closest?.(".et-camp-token-chip")?.classList.toggle("is-selected", checked);
        return;
      }

      const action = target.dataset.campAction;
      const participantId = target.dataset.participantId;
      if (!action || !participantId) return;
      const session = this.getVisibleSession();
      const participant = session?.participants.find((p) => p.id === participantId);
      if (!session || !participant) return;

      if (action === "mc-toggle-gear") {
        await this.dispatchPlayerOrGmAction({
          type: "setMakingCampChoice",
          participantId,
          rollType: participant.makingCamp.rollType,
          skillKey: participant.makingCamp.skillKey,
          ability: participant.makingCamp.ability,
          lacksCampingGear: (target as HTMLInputElement).checked,
        });
      } else if (action === "lk-toggle-gear") {
        await this.dispatchPlayerOrGmAction({
          type: "setLookoutChoice",
          participantId,
          isLookout: participant.isLookout,
          lookoutHasGearOrMagic: (target as HTMLInputElement).checked,
        });
      } else if (action === "act-select-suboption") {
        await this.dispatchPlayerOrGmAction({
          type: "setActivityChoice",
          participantId,
          patch: { subOption: (target as HTMLSelectElement).value as any },
        });
      } else if (action === "act-select-ally") {
        await this.dispatchPlayerOrGmAction({
          type: "setActivityChoice",
          participantId,
          patch: { targetAllyActorId: (target as HTMLSelectElement).value || undefined },
        });
      } else if (action === "act-select-tool") {
        const sel = target as HTMLSelectElement;
        const opt = sel.selectedOptions[0];
        await this.dispatchPlayerOrGmAction({
          type: "setActivityChoice",
          participantId,
          patch: {
            toolKey: sel.value || undefined,
            toolSlug: opt?.dataset?.toolSlug || undefined,
          },
        });
      } else if (action === "act-improvised-desc") {
        await this.dispatchPlayerOrGmAction({
          type: "setActivityChoice",
          participantId,
          patch: { improvisedDescription: (target as HTMLInputElement).value },
        });
      } else if (action === "act-custom-type") {
        const customRollType = (target as HTMLSelectElement).value as CheckRollType;
        const customRollKey =
          customRollType === "skill"
            ? "sur"
            : customRollType === "ability"
              ? participant.activity.abilityOverride
              : participant.availableTools[0]?.key ?? "int";
        await this.dispatchPlayerOrGmAction({
          type: "setActivityChoice",
          participantId,
          patch: { customRollType, customRollKey },
        });
      } else if (action === "act-custom-key") {
        await this.dispatchPlayerOrGmAction({
          type: "setActivityChoice",
          participantId,
          patch: { customRollKey: (target as HTMLSelectElement).value },
        });
      } else if (action === "act-improvised-grant-insp") {
        await this.dispatchPlayerOrGmAction({
          type: "setActivityChoice",
          participantId,
          patch: { improvisedGrantsInspiration: (target as HTMLInputElement).checked },
        });
      }
    });

    root.addEventListener("click", async (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLElement>("[data-camp-action]");
      if (!btn) return;
      if (btn.tagName === "SELECT" || btn.tagName === "INPUT") return;

      const action = btn.dataset.campAction;
      if (!action) return;

      if (typeof document !== "undefined") {
        DesignSystemSound.getInstance().play("tabSwitch");
      }

      if (action === "close-window") {
        this.windowApp?.close?.();
        return;
      }
      if (action === "open-manager") {
        this.initializeSetupDraftDefaults();
        this.setupDraft.showManager = true;
        this.windowApp?.render(true);
        return;
      }
      if (action === "close-manager") {
        this.setupDraft.showManager = false;
        this.windowApp?.render(true);
        return;
      }
      if (action === "toggle-spells-drawer") {
        this.spellsDrawerOpen = !this.spellsDrawerOpen;
        this.windowApp?.render(true);
        return;
      }
      if (action === "toggle-manage-participants") {
        this.manageParticipantsOpen = !this.manageParticipantsOpen;
        this.windowApp?.render(true);
        return;
      }
      if (
        action === "setup-select-scene" ||
        action === "setup-select-all" ||
        action === "setup-clear-actors"
      ) {
        const candidates = collectSceneCandidateActors();
        if (action === "setup-select-scene") {
          this.setupDraft.selectedActorIds = candidates
            .filter((c) => Boolean(c.tokenId))
            .map((c) => c.actor.id);
        } else if (action === "setup-select-all") {
          this.setupDraft.selectedActorIds = candidates.map((c) => c.actor.id);
        } else {
          this.setupDraft.selectedActorIds = [];
        }
        const selectedSet = new Set(this.setupDraft.selectedActorIds);
        root.querySelectorAll<HTMLInputElement>("[data-camp-toggle-actor]").forEach((cb) => {
          const actorId = cb.dataset.campToggleActor ?? "";
          const isSel = selectedSet.has(actorId);
          cb.checked = isSel;
          cb.closest?.(".et-camp-token-chip")?.classList.toggle("is-selected", isSel);
        });
        return;
      }

      if (action === "start-new-camp") {
        const nameInput = root.querySelector<HTMLInputElement>(
          '[data-camp-field="setup-new-campaign-name"]'
        );
        if (nameInput) this.setupDraft.newCampaignName = nameInput.value;
        await this.requestStartCamp({
          campaignSelection: this.setupDraft.selectedCampaignId,
          newCampaignName: this.setupDraft.newCampaignName,
          difficulty: this.setupDraft.difficulty,
          actorIds: this.setupDraft.selectedActorIds,
        });
        return;
      }
      if (action === "missclick-resume" && this.setupDraft.missclickPrompt) {
        await this.resumeSavedSession(this.setupDraft.missclickPrompt.campaignId);
        return;
      }
      if (action === "missclick-replace" && this.setupDraft.missclickPrompt) {
        const p = this.setupDraft.missclickPrompt;
        await this.requestStartCamp({
          campaignSelection: p.campaignId,
          difficulty: p.difficulty,
          actorIds: p.actorIds,
          forceReplace: true,
        });
        return;
      }
      if (action === "missclick-cancel") {
        this.setupDraft.missclickPrompt = null;
        this.windowApp?.render(true);
        return;
      }
      if (action === "request-delete-campaign") {
        const campaign = this.getCampaigns()[this.setupDraft.selectedCampaignId];
        if (!campaign) return;
        this.setupDraft.missclickPrompt = null;
        this.setupDraft.deleteCampaignPrompt = {
          campaignId: campaign.id,
          campaignName: campaign.name,
          hasSession: Boolean(this.getSessions()[campaign.id]),
        };
        this.windowApp?.render(true);
        return;
      }
      if (action === "confirm-delete-campaign" && this.setupDraft.deleteCampaignPrompt) {
        await this.deleteCampaign(this.setupDraft.deleteCampaignPrompt.campaignId);
        return;
      }
      if (action === "cancel-delete-campaign") {
        this.setupDraft.deleteCampaignPrompt = null;
        this.windowApp?.render(true);
        return;
      }
      if (action === "resume-saved" && btn.dataset.campaignId) {
        await this.resumeSavedSession(btn.dataset.campaignId);
        return;
      }
      if (action === "discard-saved" && btn.dataset.campaignId) {
        await this.discardCampaignSession(btn.dataset.campaignId);
        return;
      }
      if (action === "pause-session") {
        const s = this.getVisibleSession();
        if (s) await this.pauseCampaignSession(s.campaignId);
        return;
      }

      const session = this.getVisibleSession();
      if (!session) return;

      if (action === "toggle-preset-spell" && btn.dataset.presetId) {
        await this.dispatchPlayerOrGmAction({
          type: "togglePresetSpell",
          presetId: btn.dataset.presetId,
          addedByName: (game as any)?.user?.name ?? "Jogador",
          isGM: Boolean((game as any)?.user?.isGM),
        });
        return;
      }
      if (action === "add-creative-spell") {
        const nameEl = root.querySelector<HTMLInputElement>('[data-camp-field="creative-spell-name"]');
        const effEl = root.querySelector<HTMLSelectElement>('[data-camp-field="creative-spell-effect"]');
        const targetEl = root.querySelector<HTMLSelectElement>('[data-camp-field="creative-spell-target"]');
        const spellName = nameEl?.value.trim() ?? "";
        if (!spellName) return;
        await this.dispatchPlayerOrGmAction({
          type: "addCreativeSpell",
          spellId: generateId("spell"),
          name: spellName,
          effectType: (effEl?.value as CampSpellEffectType) ?? "narrative",
          targetActorId: targetEl?.value || undefined,
          addedByName: (game as any)?.user?.name ?? "Jogador",
          isGM: Boolean((game as any)?.user?.isGM),
          phaseHint: session.phase,
        });
        return;
      }
      if (action === "gm-approve-spell" && btn.dataset.spellId) {
        await this.gmApproveSpell(btn.dataset.spellId, true);
        return;
      }
      if (action === "gm-reject-spell" && btn.dataset.spellId) {
        await this.gmApproveSpell(btn.dataset.spellId, false);
        return;
      }
      if (action === "gm-revert-phase") {
        await this.gmRevertPhase();
        return;
      }
      if (action === "gm-add-participant") {
        const sel = root.querySelector<HTMLSelectElement>('[data-camp-field="add-participant-id"]');
        if (sel?.value) await this.gmAddParticipant(sel.value);
        return;
      }
      if (action === "gm-remove-participant" && btn.dataset.participantId) {
        await this.gmRemoveParticipant(btn.dataset.participantId);
        return;
      }
      if (action === "gm-toggle-outcome" && btn.dataset.participantId) {
        await this.gmToggleParticipantOutcome(btn.dataset.participantId);
        return;
      }
      if (action === "gm-reroll-participant" && btn.dataset.participantId) {
        await this.gmResetParticipantRoll(btn.dataset.participantId);
        return;
      }
      if (action === "gm-start-making-camp") {
        await this.runMakingCampRolls(false);
        return;
      }
      if (action === "gm-force-making-camp") {
        await this.runMakingCampRolls(true);
        return;
      }
      if (action === "gm-start-lookout") {
        await this.runLookoutRolls();
        return;
      }
      if (action === "gm-start-activities") {
        await this.runActivitiesRolls(false);
        return;
      }
      if (action === "gm-force-activities") {
        await this.runActivitiesRolls(true);
        return;
      }
      if (action === "night-pull-stealth") {
        await this.pullStealthFromSelectedToken();
        return;
      }
      if (action === "night-trigger-ambush") {
        await this.triggerNightIncident("ambush");
        return;
      }
      if (action === "night-trigger-false-alert") {
        await this.triggerNightIncident("false-alert");
        return;
      }
      if (action === "end-camp") {
        await this.endCamp(this.nightDraft.applyLongRest);
        return;
      }

      const participantId = btn.dataset.participantId;
      const participant = session.participants.find((p) => p.id === participantId);
      if (!participantId || !participant) return;

      if (action === "mc-select-skill") {
        const skillKey = btn.dataset.skillKey ?? "sur";
        const defaultAbility = (btn.dataset.defaultAbility as Dnd5eAbilityKey) ?? "wis";
        await this.dispatchPlayerOrGmAction({
          type: "setMakingCampChoice",
          participantId,
          rollType: "skill",
          skillKey,
          ability: defaultAbility,
          lacksCampingGear: participant.makingCamp.lacksCampingGear,
        });
      } else if (action === "mc-select-ability") {
        const ability = (btn.dataset.ability as Dnd5eAbilityKey) ?? "wis";
        await this.dispatchPlayerOrGmAction({
          type: "setMakingCampChoice",
          participantId,
          rollType: participant.makingCamp.rollType,
          skillKey: participant.makingCamp.skillKey,
          ability,
          lacksCampingGear: participant.makingCamp.lacksCampingGear,
        });
      } else if (action === "mc-set-ready") {
        await this.dispatchPlayerOrGmAction({
          type: "setMakingCampReady",
          participantId,
          ready: btn.dataset.ready === "true",
        });
      } else if (action === "lk-set-duty") {
        await this.dispatchPlayerOrGmAction({
          type: "setLookoutChoice",
          participantId,
          isLookout: btn.dataset.lookout === "true",
          lookoutHasGearOrMagic: participant.lookoutHasGearOrMagic,
        });
      } else if (action === "lk-set-ready") {
        await this.dispatchPlayerOrGmAction({
          type: "setLookoutReady",
          participantId,
          ready: btn.dataset.ready === "true",
        });
      } else if (action === "act-select-activity") {
        const activityId = btn.dataset.activityId as CampActivityId;
        const defaultAbility = (btn.dataset.defaultAbility as Dnd5eAbilityKey) ?? "wis";
        const subOption =
          activityId === "cook-food"
            ? COOK_SUB_OPTIONS[0].value
            : activityId === "brew-drinks"
              ? BREW_SUB_OPTIONS[0].value
              : undefined;
        await this.dispatchPlayerOrGmAction({
          type: "setActivityChoice",
          participantId,
          patch: {
            activityId,
            abilityOverride: defaultAbility,
            subOption,
            targetAllyActorId: undefined,
          },
        });
      } else if (action === "act-select-ability") {
        await this.dispatchPlayerOrGmAction({
          type: "setActivityChoice",
          participantId,
          patch: { abilityOverride: (btn.dataset.ability as Dnd5eAbilityKey) ?? "wis" },
        });
      } else if (action === "act-set-ready") {
        const ready = btn.dataset.ready === "true";
        if (ready) {
          const def = CAMP_ACTIVITY_DEFINITIONS.find(
            (d) => d.id === participant.activity.activityId
          );
          if (def?.requiresTargetAlly && !participant.activity.targetAllyActorId) {
            (ui as any)?.notifications?.warn?.(UI_TEXT.warnSelectAllyRequired);
            return;
          }
        }
        await this.dispatchPlayerOrGmAction({
          type: "setActivityReady",
          participantId,
          ready,
        });
      }
    });
  }
}

/**
 * Registers the Camping System feature during module initialization.
 */
export function registerCampingFeature(): void {
  CampingManager.getInstance().init();
}
