import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  BLESSED_INSPIRATION_DIE_NAME,
  BLESSED_INSPIRATION_DIE_UUID,
  CampingManager,
  INSPIRATION_DIE_NAME,
  INSPIRATION_DIE_UUID,
  UI_TEXT,
  activateNewSession,
  addCreativeSpell,
  addParticipantToSession,
  applyActivityResultsAndResolveAwards,
  applyLookoutResults,
  applyMakingCampResults,
  applyPlayerActionToSession,
  approveOrRejectCreativeSpell,
  buildActivitiesCardHtml,
  buildActivitiesRollParticipants,
  buildCampSummaryCardHtml,
  buildLookoutRollParticipants,
  buildMakingCampRollParticipants,
  buildNightEventCardHtml,
  buildNightPerceptionParticipants,
  calculateActivityDcFromFailures,
  createCampParticipant,
  createCampSession,
  deleteCampaignAndSession,
  detectPartyPresetSpells,
  findInspirationDieItemOnActor,
  getEligibleInspirationAllies,
  grantInspirationDie,
  hasCampingGear,
  pauseSession,
  recordNightEvent,
  registerCampaign,
  removeParticipantFromSession,
  resetParticipantRoll,
  resolveActivityCheckSpec,
  resolveLowestStealthTotal,
  resolveNightPerceptionModifiers,
  resolveVisibleSessionForClient,
  resumeSession,
  revertToPreviousPhase,
  revokeInspirationDie,
  toggleParticipantOutcomeManually,
  togglePresetSpell,
  type CampCampaign,
  type CampSession,
} from "../src/features/camping";
import {
  COMPONENT_CONTRACTS,
  auditAgenticTokens,
} from "../src/features/design-system/agentic-tokens";

function makeActorMock(id: string, name: string, options: { items?: any[]; effects?: any[]; owners?: string[] } = {}) {
  const items: any[] = [...(options.items ?? [])];
  const effects: any[] = [...(options.effects ?? [])];
  const ownership: Record<string, number> = {};
  for (const u of options.owners ?? []) {
    ownership[u] = 3;
  }

  return {
    id,
    uuid: `Actor.${id}`,
    name,
    type: "character",
    img: "icons/svg/mystery-man.svg",
    hasPlayerOwner: true,
    isOwner: true,
    ownership,
    items,
    effects,
    createEmbeddedDocuments: vi.fn(async (docType: string, docs: any[]) => {
      if (docType === "Item") {
        const created = docs.map((d, idx) => {
          const itemObj = {
            ...d,
            id: d.id ?? `item-${items.length + idx + 1}`,
            update: vi.fn(async (patch: Record<string, any>) => {
              if ("system.uses.spent" in patch) {
                itemObj.system.uses.spent = patch["system.uses.spent"];
              }
            }),
          };
          items.push(itemObj);
          return itemObj;
        });
        return created;
      }
      if (docType === "ActiveEffect") {
        const created = docs.map((d, idx) => {
          const effObj = {
            ...d,
            id: `eff-${effects.length + idx + 1}`,
            update: vi.fn(async (patch: Record<string, any>) => {
              Object.assign(effObj, patch);
            }),
          };
          effects.push(effObj);
          return effObj;
        });
        return created;
      }
      return [];
    }),
    deleteEmbeddedDocuments: vi.fn(async (docType: string, ids: string[]) => {
      if (docType === "ActiveEffect") {
        for (const effId of ids) {
          const idx = effects.findIndex((e) => e.id === effId);
          if (idx >= 0) effects.splice(idx, 1);
        }
      }
    }),
    longRest: vi.fn(async () => {
      // Simulate DAE specialDuration: ["longRest"] stripping the effect during long rest
      for (let i = effects.length - 1; i >= 0; i--) {
        if (effects[i].name === INSPIRATION_DIE_NAME || effects[i].name === BLESSED_INSPIRATION_DIE_NAME) {
          effects.splice(i, 1);
        }
      }
      return { longRest: true };
    }),
    rollSkill: vi.fn().mockResolvedValue([{ total: 14 }]),
    rollAbilityCheck: vi.fn().mockResolvedValue([{ total: 13 }]),
    rollToolCheck: vi.fn().mockResolvedValue([{ total: 12 }]),
  };
}

describe("Camping System — Multi-Campaign, Rules, Blessings, Spells & UI Contracts", () => {
  const originalGame = (globalThis as any).game;
  const originalUi = (globalThis as any).ui;
  const originalCanvas = (globalThis as any).canvas;
  const originalChatMessage = (globalThis as any).ChatMessage;
  const originalFromUuid = (globalThis as any).fromUuid;
  const originalDocument = (globalThis as any).document;

  beforeEach(() => {
    CampingManager.getInstance().resetState();
  });

  afterEach(() => {
    (globalThis as any).game = originalGame;
    (globalThis as any).ui = originalUi;
    (globalThis as any).canvas = originalCanvas;
    (globalThis as any).ChatMessage = originalChatMessage;
    (globalThis as any).fromUuid = originalFromUuid;
    (globalThis as any).document = originalDocument;
    vi.restoreAllMocks();
  });

  it("AC-047: Registers campaigns explicitly, pauses prior active camp on switch, and flags missclicks @spec:AC-047", async () => {
    let campaigns: Record<string, CampCampaign> = {};
    let sessions: Record<string, CampSession> = {};

    const campA = registerCampaign(campaigns, "Torre Sem Fim", 100);
    campaigns = campA.campaigns;
    const campB = registerCampaign(campaigns, "Avernus", 200);
    campaigns = campB.campaigns;

    const p1 = createCampParticipant({
      actorId: "a1",
      actorUuid: "Actor.a1",
      tokenId: "t1",
      name: "Glauber",
      img: "a.png",
    });

    const sessionA = createCampSession({
      id: "s-a",
      campaignId: campA.campaign.id,
      campaignName: campA.campaign.name,
      sceneId: "scene-1",
      difficulty: "15",
      participants: [p1],
      now: 100,
    });
    sessions = activateNewSession(sessions, sessionA, 100);
    expect(sessions[campA.campaign.id].status).toBe("active");

    // Starting Campaign B auto-pauses Campaign A without losing its data
    const sessionB = createCampSession({
      id: "s-b",
      campaignId: campB.campaign.id,
      campaignName: campB.campaign.name,
      sceneId: "scene-2",
      difficulty: "10",
      participants: [p1],
      now: 200,
    });
    sessions = activateNewSession(sessions, sessionB, 200);
    expect(sessions[campA.campaign.id].status).toBe("paused");
    expect(sessions[campA.campaign.id].makingCampDc).toBe(15);
    expect(sessions[campB.campaign.id].status).toBe("active");

    // Manager missclick guard when trying to start another camp on a campaign with an existing session
    const worldSettings: Record<string, any> = {
      campCampaigns: campaigns,
      campSessions: sessions,
    };
    const actor = makeActorMock("a1", "Glauber", { owners: ["u1"] });

    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true, viewedScene: "scene-1" },
      actors: {
        contents: [actor],
        get: (id: string) => (id === "a1" ? actor : null),
        [Symbol.iterator]: function* () {
          yield actor;
        },
      },
      settings: {
        get: (_m: string, key: string) => worldSettings[key],
        set: vi.fn(async (_m: string, key: string, val: any) => {
          worldSettings[key] = val;
        }),
      },
      socket: { emit: vi.fn(), on: vi.fn() },
    };
    (globalThis as any).canvas = { scene: { id: "scene-1" }, tokens: { placeables: [] } };

    const mgr = CampingManager.getInstance();
    const attempt = await mgr.requestStartCamp({
      campaignSelection: campA.campaign.id,
      difficulty: "10",
      actorIds: ["a1"],
      forceReplace: false,
    });
    expect(attempt.started).toBe(false);
    expect(attempt.missclickPrompt?.campaignId).toBe(campA.campaign.id);
    // Campaign A was NOT overwritten
    expect(mgr.getSessions()[campA.campaign.id].id).toBe("s-a");

    // Resuming Campaign A pauses Campaign B and restores Campaign A
    await mgr.resumeSavedSession(campA.campaign.id);
    expect(mgr.getSessions()[campA.campaign.id].status).toBe("active");
    expect(mgr.getSessions()[campB.campaign.id].status).toBe("paused");

    // Pure deleteCampaignAndSession removes both campaign and session, leaving others intact
    const pureDeleted = deleteCampaignAndSession(
      mgr.getCampaigns(),
      mgr.getSessions(),
      campA.campaign.id
    );
    expect(pureDeleted.removedWasActive).toBe(true);
    expect(pureDeleted.campaigns[campA.campaign.id]).toBeUndefined();
    expect(pureDeleted.sessions[campA.campaign.id]).toBeUndefined();
    expect(pureDeleted.campaigns[campB.campaign.id]).toBeDefined();
    expect(pureDeleted.sessions[campB.campaign.id]).toBeDefined();

    // Manager.deleteCampaign persists deletion, emits SOCKET_CAMP_CLOSE for active camp, and removes from selectbox
    const deleted = await mgr.deleteCampaign(campA.campaign.id);
    expect(deleted).toBe(true);
    expect(mgr.getCampaigns()[campA.campaign.id]).toBeUndefined();
    expect(mgr.getSessions()[campA.campaign.id]).toBeUndefined();
    expect(worldSettings.campCampaigns[campA.campaign.id]).toBeUndefined();
    expect((globalThis as any).game.socket.emit).toHaveBeenCalledWith(
      "module.endless-tower",
      { action: "CAMP_CLOSE" }
    );
    const renderedManagerHtml = mgr.renderWindowHtml();
    expect(renderedManagerHtml).not.toContain(`value="${campA.campaign.id}"`);
    expect(renderedManagerHtml).toContain(`value="${campB.campaign.id}"`);
    expect(renderedManagerHtml).toContain(`data-camp-action="request-delete-campaign"`);
  });

  it("AC-048: Isolates campaign visibility for repeated players and injects #players button below Request Trade @spec:AC-048", () => {
    const pRepeated = createCampParticipant({
      actorId: "a1",
      actorUuid: "Actor.a1",
      tokenId: "t1",
      name: "Glauber",
      img: "a.png",
    });
    const sessionA = createCampSession({
      id: "s-a",
      campaignId: "camp-a",
      campaignName: "Camp A",
      sceneId: "scene-a",
      difficulty: "10",
      participants: [pRepeated],
      now: 100,
    });
    const sessionB = createCampSession({
      id: "s-b",
      campaignId: "camp-b",
      campaignName: "Camp B",
      sceneId: "scene-b",
      difficulty: "15",
      participants: [pRepeated],
      now: 200,
    });
    const sessions = activateNewSession(activateNewSession({}, sessionA, 100), sessionB, 200);

    // Repeated player only sees active Camp B when viewing Camp B's scene, never paused Camp A
    expect(
      resolveVisibleSessionForClient(sessions, {
        isGM: false,
        ownedActorIds: ["a1"],
        viewedSceneId: "scene-b",
      })?.campaignId
    ).toBe("camp-b");

    // Unrelated player sees nothing
    expect(
      resolveVisibleSessionForClient(sessions, {
        isGM: false,
        ownedActorIds: ["other-actor"],
        viewedSceneId: "scene-b",
      })
    ).toBeNull();

    // DOM injection below Request Trade (lightweight mock DOM for Node environment)
    const createMockEl = (tag: string) => {
      const classes = new Set<string>();
      let _className = "";
      let _innerHTML = "";
      const el: any = {
        tagName: tag.toUpperCase(),
        id: "",
        type: "",
        textContent: "",
        children: [] as any[],
        parentElement: null as any,
        get className() {
          return _className;
        },
        set className(val: string) {
          _className = val;
          classes.clear();
          for (const c of val.split(/\s+/).filter(Boolean)) classes.add(c);
        },
        get innerHTML() {
          return _innerHTML;
        },
        set innerHTML(val: string) {
          _innerHTML = val;
          el.textContent = val.replace(/<[^>]+>/g, " ").trim();
        },
        classList: {
          add: (c: string) => classes.add(c),
          remove: (c: string) => classes.delete(c),
          toggle: (c: string, force?: boolean) => {
            if (force === true) classes.add(c);
            else if (force === false) classes.delete(c);
            else if (classes.has(c)) classes.delete(c);
            else classes.add(c);
          },
          contains: (c: string) => classes.has(c),
        },
        addEventListener: vi.fn(),
        appendChild: (child: any) => {
          child.parentElement = el;
          el.children.push(child);
          return child;
        },
        insertAdjacentElement: (_pos: string, sibling: any) => {
          const parent = el.parentElement;
          if (!parent) return;
          const idx = parent.children.indexOf(el);
          sibling.parentElement = parent;
          parent.children.splice(idx + 1, 0, sibling);
        },
        querySelector: (selector: string): any => {
          if (selector.startsWith("#")) {
            const targetId = selector.slice(1);
            const findId = (node: any): any => {
              if (node.id === targetId) return node;
              for (const ch of node.children) {
                const found = findId(ch);
                if (found) return found;
              }
              return null;
            };
            return findId(el);
          }
          if (selector.startsWith(".")) {
            const targetClass = selector.slice(1);
            const findCls = (node: any): any => {
              if (node.classList.contains(targetClass)) return node;
              for (const ch of node.children) {
                const found = findCls(ch);
                if (found) return found;
              }
              return null;
            };
            return findCls(el);
          }
          return null;
        },
        querySelectorAll: (selector: string): any[] => {
          const results: any[] = [];
          const walk = (node: any) => {
            if (node.tagName.toLowerCase() === selector.toLowerCase()) results.push(node);
            for (const ch of node.children) walk(ch);
          };
          walk(el);
          return results;
        },
        remove: () => {
          if (!el.parentElement) return;
          el.parentElement.children = el.parentElement.children.filter((c: any) => c !== el);
        },
      };
      return el;
    };

    (globalThis as any).document = {
      createElement: createMockEl,
      getElementById: () => null,
    };

    const playersEl = createMockEl("div");
    playersEl.id = "players";
    const list = createMockEl("div");
    list.id = "players-active";
    const tradeBtn = createMockEl("button");
    tradeBtn.textContent = "Request Trade";
    list.appendChild(tradeBtn);
    playersEl.appendChild(list);

    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true, viewedScene: "scene-b" },
      settings: { get: () => sessions },
      actors: { contents: [], [Symbol.iterator]: function* () {} },
    };

    const mgr = CampingManager.getInstance();
    mgr.injectPlayersButton(playersEl);
    const buttons = Array.from(list.querySelectorAll("button"));
    expect(buttons).toHaveLength(2);
    expect(buttons[1].classList.contains("et-camp-players-btn")).toBe(true);
    expect(buttons[1].classList.contains("is-active")).toBe(true);
    expect(buttons[1].textContent).toContain(UI_TEXT.playersButtonActive);
  });

  it("AC-049: Computes Making Camp skip mode (DC 5), failures->DC (5/10/15), Create Bonfire, and gear disadvantage @spec:AC-049", () => {
    expect(hasCampingGear(["Backpack", "Bedroll", "Rope"])).toBe(true);
    expect(hasCampingGear(["Leather Armor", "Dagger"])).toBe(false);

    expect(calculateActivityDcFromFailures(0, 0)).toBe(5);
    expect(calculateActivityDcFromFailures(1, 0)).toBe(10);
    expect(calculateActivityDcFromFailures(2, 0)).toBe(15);
    expect(calculateActivityDcFromFailures(2, 1)).toBe(10);

    const p1 = createCampParticipant({
      actorId: "a1",
      actorUuid: "Actor.a1",
      tokenId: "t1",
      name: "P1",
      img: "a.png",
      lacksCampingGear: true,
    });
    const p2 = createCampParticipant({
      actorId: "a2",
      actorUuid: "Actor.a2",
      tokenId: "t2",
      name: "P2",
      img: "b.png",
    });

    // Skip mode jumps straight to lookout with DC 5
    const skipped = createCampSession({
      id: "s-skip",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "skip",
      participants: [p1, p2],
    });
    expect(skipped.phase).toBe("lookout");
    expect(skipped.makingCampSkipped).toBe(true);
    expect(skipped.activityDc).toBe(5);

    // Normal mode with alternate skills (without rigid lock) + Create Bonfire reducing 1 failure
    let session = createCampSession({
      id: "s-mc",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "15",
      participants: [p1, p2],
    });
    session = applyPlayerActionToSession(session, {
      type: "setMakingCampChoice",
      participantId: "a1",
      rollType: "skill",
      skillKey: "ath",
      ability: "str",
      lacksCampingGear: true,
    });
    session = togglePresetSpell(session, "create-bonfire", "Mago", false);

    const rollReqs = buildMakingCampRollParticipants(session);
    expect(rollReqs.find((r) => r.actorUuid === "Actor.a1")?.disadvantage).toBe(true);
    expect(rollReqs.find((r) => r.actorUuid === "Actor.a1")?.abilityOverride).toBe("str");

    // 2 raw failures minus 1 Create Bonfire => 1 net failure => DC 10
    session = applyMakingCampResults(session, [
      { actorUuid: "Actor.a1", tokenId: "t1", total: 11, passed: false },
      { actorUuid: "Actor.a2", tokenId: "t2", total: 14, passed: false },
    ]);
    expect(session.activityDc).toBe(10);
  });

  it("AC-050: Handles Lookout lobby selection, INT (Survival), Alarm advantage, Tiny Hut auto-success, and failure flag @spec:AC-050", () => {
    const p1 = createCampParticipant({
      actorId: "a1",
      actorUuid: "Actor.a1",
      tokenId: "t1",
      name: "Vigia1",
      img: "a.png",
    });
    const p2 = createCampParticipant({
      actorId: "a2",
      actorUuid: "Actor.a2",
      tokenId: "t2",
      name: "Vigia2",
      img: "b.png",
    });
    let session = createCampSession({
      id: "s-lk",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "skip",
      participants: [p1, p2],
    });
    session.activityDc = 10;

    session = applyPlayerActionToSession(session, {
      type: "setLookoutChoice",
      participantId: "a1",
      isLookout: true,
      lookoutHasGearOrMagic: false,
    });
    session = togglePresetSpell(session, "alarm", "Ranger", false);

    const lookoutReqs = buildLookoutRollParticipants(session);
    expect(lookoutReqs).toHaveLength(1);
    expect(lookoutReqs[0].key).toBe("sur");
    expect(lookoutReqs[0].abilityOverride).toBe("int");
    expect(lookoutReqs[0].advantage).toBe(true);

    // Failed lookout check sets lookoutFailed = true
    session = applyLookoutResults(session, [
      { actorUuid: "Actor.a1", tokenId: "t1", total: 7, passed: false },
    ]);
    expect(session.participants[0].lookoutFailed).toBe(true);

    // Tiny Hut auto-passes lookouts without needing a roll
    let hutSession = createCampSession({
      id: "s-hut",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "skip",
      participants: [p1],
    });
    hutSession = applyPlayerActionToSession(hutSession, {
      type: "setLookoutChoice",
      participantId: "a1",
      isLookout: true,
      lookoutHasGearOrMagic: false,
    });
    hutSession = togglePresetSpell(hutSession, "tiny-hut", "Wizard", false);
    expect(buildLookoutRollParticipants(hutSession)).toHaveLength(0);
    hutSession = applyLookoutResults(hutSession, []);
    expect(hutSession.participants[0].lookoutAutoPassed).toBe(true);
    expect(hutSession.participants[0].lookoutPassed).toBe(true);
    expect(hutSession.participants[0].lookoutFailed).toBe(false);
  });

  it("AC-051: Resolves all Camp Activities, Cook/Brew 1d4+1 cards, Play a Game (multi & solo), and Improvised @spec:AC-051", () => {
    const p1 = createCampParticipant({
      actorId: "a1",
      actorUuid: "Actor.a1",
      tokenId: "t1",
      name: "Cozinheiro",
      img: "a.png",
    });
    const p2 = createCampParticipant({
      actorId: "a2",
      actorUuid: "Actor.a2",
      tokenId: "t2",
      name: "Jogador1",
      img: "b.png",
    });
    const p3 = createCampParticipant({
      actorId: "a3",
      actorUuid: "Actor.a3",
      tokenId: "t3",
      name: "Jogador2",
      img: "c.png",
    });
    const p4 = createCampParticipant({
      actorId: "a4",
      actorUuid: "Actor.a4",
      tokenId: "t4",
      name: "Criativo",
      img: "d.png",
    });

    let session = createCampSession({
      id: "s-act",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "skip",
      participants: [p1, p2, p3, p4],
    });
    session.phase = "activities";
    session.activityDc = 10;

    // p1 is lookout -> excluded from activities and ally inspiration list
    session = applyPlayerActionToSession(session, {
      type: "setLookoutChoice",
      participantId: "a1",
      isLookout: true,
      lookoutHasGearOrMagic: false,
    });
    const alliesForP2 = getEligibleInspirationAllies(session, "a2");
    expect(alliesForP2.map((a) => a.actorId)).toEqual(["a3", "a4"]);

    // p2 & p3 play a game, p4 improvised with GM grant checkbox
    session = applyPlayerActionToSession(session, {
      type: "setActivityChoice",
      participantId: "a2",
      patch: { activityId: "playGame", abilityOverride: "int" },
    });
    session = applyPlayerActionToSession(session, {
      type: "setActivityChoice",
      participantId: "a3",
      patch: { activityId: "playGame", abilityOverride: "int" },
    });
    session = applyPlayerActionToSession(session, {
      type: "setActivityChoice",
      participantId: "a4",
      patch: {
        activityId: "improvised",
        customRollType: "skill",
        customRollKey: "arc",
        abilityOverride: "str",
        improvisedDescription: "Erguer cristal arcano",
        improvisedGrantsInspiration: true,
      },
    });

    const actReqs = buildActivitiesRollParticipants(session);
    expect(actReqs.find((r) => r.actorUuid === "Actor.a4")?.abilityOverride).toBe("str");

    const { session: resolved, awards } = applyActivityResultsAndResolveAwards(
      session,
      [
        { actorUuid: "Actor.a2", tokenId: "t2", total: 18, passed: true },
        { actorUuid: "Actor.a3", tokenId: "t3", total: 18, passed: true },
        { actorUuid: "Actor.a4", tokenId: "t4", total: 12, passed: true },
      ],
      {}
    );

    // Tied top players both win Play a Game, and improvised with GM checkbox grants Normal die
    expect(awards.map((a) => `${a.actorId}:${a.variant}`)).toEqual([
      "a2:normal",
      "a3:normal",
      "a4:normal",
    ]);

    // Cook Food 1d4+1 rendering
    const pCook = createCampParticipant({
      actorId: "c1",
      actorUuid: "Actor.c1",
      tokenId: "tc1",
      name: "Chef",
      img: "a.png",
    });
    let cookSession = createCampSession({
      id: "s-cook",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "skip",
      participants: [pCook],
    });
    cookSession.phase = "activities";
    cookSession = applyPlayerActionToSession(cookSession, {
      type: "setActivityChoice",
      participantId: "c1",
      patch: { activityId: "cook-food", subOption: "stretch-rations", abilityOverride: "wis" },
    });
    const cookResolved = applyActivityResultsAndResolveAwards(
      cookSession,
      [{ actorUuid: "Actor.c1", tokenId: "tc1", total: 14, passed: true }],
      { c1: 4 }
    );
    const cardHtml = buildActivitiesCardHtml(cookResolved.session, cookResolved.awards);
    expect(cardHtml).toContain("et-camping-chat-card");
    expect(cardHtml).toContain("+4 (1d4 + 1)");
    expect(cardHtml).not.toMatch(/\bstyle\s*=/i);

    // 1-player Play a Game rolls against activityDc
    const soloGame = applyActivityResultsAndResolveAwards(
      {
        ...cookSession,
        activityDc: 12,
        participants: [
          {
            ...pCook,
            activity: { ...pCook.activity, activityId: "playGame", abilityOverride: "int" },
          },
        ],
      },
      [{ actorUuid: "Actor.c1", tokenId: "tc1", total: 10, passed: false }]
    );
    expect(soloGame.awards).toEqual([]);
  });

  it("AC-053: Applies O Show Tem Que Continuar & Solitude, distinguishes Normal vs Blessed dice, and survives longRest() @spec:AC-053", async () => {
    const normalTemplate = {
      name: INSPIRATION_DIE_NAME,
      type: "feat",
      system: { identifier: "dado-de-Inspiracao-do-descanso", uses: { max: "1", spent: 1 } },
      effects: [{ name: INSPIRATION_DIE_NAME, disabled: false, transfer: false, changes: [] }],
      toObject() {
        return JSON.parse(JSON.stringify(this));
      },
    };
    const blessedTemplate = {
      name: BLESSED_INSPIRATION_DIE_NAME,
      type: "feat",
      system: { identifier: "dado-de-Inspiracao-do-descanso", uses: { max: "1", spent: 1 } },
      effects: [{ name: BLESSED_INSPIRATION_DIE_NAME, disabled: false, transfer: false, changes: [] }],
      toObject() {
        return JSON.parse(JSON.stringify(this));
      },
    };

    (globalThis as any).fromUuid = vi.fn(async (uuid: string) => {
      if (uuid === INSPIRATION_DIE_UUID) return normalTemplate;
      if (uuid === BLESSED_INSPIRATION_DIE_UUID) return blessedTemplate;
      return null;
    });

    // Bard has O Show Tem Que Continuar AND already holds an exhausted Normal die (same identifier!)
    const bard = makeActorMock("bard", "Bardo", {
      items: [
        {
          id: "existing-normal",
          name: INSPIRATION_DIE_NAME,
          system: { identifier: "dado-de-Inspiracao-do-descanso", uses: { max: "1", spent: 1 } },
          update: vi.fn(async (p) => {
            bard.items[0].system.uses.spent = p["system.uses.spent"];
          }),
        },
      ],
    });
    const ally = makeActorMock("ally", "Aliado");
    const monk = makeActorMock("monk", "Monge");

    // Verify Normal vs Blessed distinction despite identical system.identifier
    expect(findInspirationDieItemOnActor(bard, "normal")?.id).toBe("existing-normal");
    expect(findInspirationDieItemOnActor(bard, "blessed")).toBeNull();

    await grantInspirationDie(bard, "blessed");
    const blessedOnBard = findInspirationDieItemOnActor(bard, "blessed");
    expect(blessedOnBard).not.toBeNull();
    expect(blessedOnBard.system.uses.spent).toBe(0);
    expect(bard.effects.some((e) => e.name === BLESSED_INSPIRATION_DIE_NAME && !e.disabled)).toBe(
      true
    );

    // Pure blessing calculation:
    // 1) Play Music with O Show Tem Que Continuar -> ally gets Normal AND performer gets Blessed
    // 2) Relax in Solitude with Solitude -> automatic advantage AND performer gets Blessed
    const pBard = createCampParticipant({
      actorId: "bard",
      actorUuid: "Actor.bard",
      tokenId: "t-bard",
      name: "Bardo",
      img: "a.png",
      hasShowMustGoOn: true,
    });
    const pAlly = createCampParticipant({
      actorId: "ally",
      actorUuid: "Actor.ally",
      tokenId: "t-ally",
      name: "Aliado",
      img: "b.png",
    });
    const pMonk = createCampParticipant({
      actorId: "monk",
      actorUuid: "Actor.monk",
      tokenId: "t-monk",
      name: "Monge",
      img: "c.png",
      hasSolitude: true,
    });

    let session = createCampSession({
      id: "s-bless",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "skip",
      participants: [pBard, pAlly, pMonk],
    });
    session.phase = "activities";
    session.activityDc = 10;

    session = applyPlayerActionToSession(session, {
      type: "setActivityChoice",
      participantId: "bard",
      patch: { activityId: "play-music", abilityOverride: "dex", targetAllyActorId: "ally" },
    });
    session = applyPlayerActionToSession(session, {
      type: "setActivityChoice",
      participantId: "ally",
      patch: { activityId: "repair-item", abilityOverride: "int" },
    });
    session = applyPlayerActionToSession(session, {
      type: "setActivityChoice",
      participantId: "monk",
      patch: { activityId: "relax-solitude", abilityOverride: "wis" },
    });

    expect(resolveActivityCheckSpec(session.participants[2], session.spells).advantage).toBe(true);

    const resolved = applyActivityResultsAndResolveAwards(session, [
      { actorUuid: "Actor.bard", tokenId: "t-bard", total: 15, passed: true },
      { actorUuid: "Actor.ally", tokenId: "t-ally", total: 11, passed: true },
      { actorUuid: "Actor.monk", tokenId: "t-monk", total: 14, passed: true },
    ]);

    expect(resolved.awards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ actorId: "ally", variant: "normal" }),
        expect.objectContaining({ actorId: "bard", variant: "blessed" }),
        expect.objectContaining({ actorId: "monk", variant: "blessed" }),
      ])
    );

    // End Camp with longRest() preserves newly earned Inspiration Die ActiveEffect
    const sessionsStore: Record<string, CampSession> = {
      c1: { ...resolved.session, phase: "night" },
    };
    const actorsMap: Record<string, any> = { bard, ally, monk };
    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true },
      actors: { get: (id: string) => actorsMap[id] ?? null },
      settings: {
        get: (_m: string, k: string) => (k === "campSessions" ? sessionsStore : {}),
        set: vi.fn(async (_m: string, k: string, val: any) => {
          if (k === "campSessions") Object.assign(sessionsStore, val);
        }),
      },
      socket: { emit: vi.fn(), on: vi.fn() },
    };
    (globalThis as any).ChatMessage = { create: vi.fn().mockResolvedValue({}) };
    (globalThis as any).ui = { notifications: { info: vi.fn(), warn: vi.fn() } };

    await grantInspirationDie(ally, "normal");
    await grantInspirationDie(monk, "blessed");
    await CampingManager.getInstance().endCamp(true);

    expect(bard.longRest).toHaveBeenCalled();
    expect(ally.effects.some((e) => e.name === INSPIRATION_DIE_NAME)).toBe(true);
    expect(bard.effects.some((e) => e.name === BLESSED_INSPIRATION_DIE_NAME)).toBe(true);
    expect(monk.effects.some((e) => e.name === BLESSED_INSPIRATION_DIE_NAME)).toBe(true);
  });

  it("AC-054: Supports instant preset spell toggles, party spell detection, and GM approval for creative spells @spec:AC-054", () => {
    expect(detectPartyPresetSpells(["Create Bonfire", "Goodberry", "Fireball"])).toEqual([
      "create-bonfire",
      "goodberry",
    ]);

    const p1 = createCampParticipant({
      actorId: "a1",
      actorUuid: "Actor.a1",
      tokenId: "t1",
      name: "Druid",
      img: "a.png",
    });
    let session = createCampSession({
      id: "s-sp",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "10",
      participants: [p1],
    });

    // Preset activates immediately
    session = togglePresetSpell(session, "create-bonfire", "Druid", false);
    expect(session.spells[0].approved).toBe(true);

    // GM can uncheck any preset
    session = togglePresetSpell(session, "create-bonfire", "GM", true);
    expect(session.spells).toHaveLength(0);

    // Player creative spell with mechanical effect starts pending until GM approves
    session = addCreativeSpell(session, {
      id: "sp-1",
      name: "Mold Earth Trench",
      effectType: "makingCampAutoSuccess",
      addedByName: "Druid",
      isGM: false,
      phaseHint: "making-camp",
    });
    expect(session.spells[0].approved).toBe(false);
    expect(calculateActivityDcFromFailures(1, 0)).toBe(10);

    session = approveOrRejectCreativeSpell(session, "sp-1", true);
    expect(session.spells[0].approved).toBe(true);
  });

  it("AC-055 & AC-056: Handles Night Watch Ambush/False Alert modifiers (adv/dis cancellation) and End Camp summary @spec:AC-055 @spec:AC-056", async () => {
    const p1 = createCampParticipant({
      actorId: "a1",
      actorUuid: "Actor.a1",
      tokenId: "t1",
      name: "VigiaFalhou",
      img: "a.png",
    });
    p1.isLookout = true;
    p1.lookoutFailed = true;

    const p2 = createCampParticipant({
      actorId: "a2",
      actorUuid: "Actor.a2",
      tokenId: "t2",
      name: "VigiaPassou",
      img: "b.png",
    });
    p2.isLookout = true;
    p2.lookoutFailed = false;

    let session = createCampSession({
      id: "s-night",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "skip",
      participants: [p1, p2],
    });
    session.phase = "night";

    // Without Alarm: p1 has disadvantage, p2 normal
    expect(resolveNightPerceptionModifiers(p1, session.spells)).toEqual({
      advantage: false,
      disadvantage: true,
    });
    expect(resolveNightPerceptionModifiers(p2, session.spells)).toEqual({
      advantage: false,
      disadvantage: false,
    });

    // With Alarm: p1 disadvantage cancels with Alarm advantage -> normal; p2 gains advantage
    session = togglePresetSpell(session, "alarm", "Wizard", false);
    const reqs = buildNightPerceptionParticipants(session, ["a1", "a2"]);
    expect(reqs[0].advantage).toBe(false);
    expect(reqs[0].disadvantage).toBe(false);
    expect(reqs[1].advantage).toBe(true);
    expect(reqs[1].disadvantage).toBe(false);

    const nightEvent = {
      id: "ne-1",
      kind: "false-alert" as const,
      dc: 10,
      blind: true,
      timestamp: 1000,
      results: [{ participantId: "a1", actorId: "a1", name: "VigiaFalhou", total: 8, passed: false }],
      overallPassed: false,
    };
    session = recordNightEvent(session, nightEvent);

    const nightCard = buildNightEventCardHtml(nightEvent, session);
    expect(nightCard).toContain(UI_TEXT.chatFalseAlertFailure);

    const summaryCard = buildCampSummaryCardHtml(session, true);
    expect(summaryCard).toContain(UI_TEXT.chatSummaryTitle);
    expect(summaryCard).toContain("Dados de Inspiração preservados");

    // Lowest Stealth helper returns minimum across group
    expect(resolveLowestStealthTotal([])).toBeNull();
    expect(
      resolveLowestStealthTotal([
        { actorUuid: "Actor.g1", tokenId: "tg1", total: 14, passed: true },
        { actorUuid: "Actor.g2", tokenId: "tg2", total: 7, passed: true },
        { actorUuid: "Actor.g3", tokenId: "tg3", total: 19, passed: true },
      ])
    ).toBe(7);

    // pullStealthFromSelectedToken rolls all 3 controlled tokens privately (selfroll) and takes minimum
    const rollSpy = vi
      .fn()
      .mockResolvedValueOnce([{ total: 14 }])
      .mockResolvedValueOnce([{ total: 7 }])
      .mockResolvedValueOnce([{ total: 19 }]);
    const goblinActor = { id: "g1", uuid: "Actor.g1", name: "Goblin", rollSkill: rollSpy };
    (globalThis as any).game = {
      user: { isGM: true, id: "gm" },
      modules: { get: () => null },
      settings: { get: () => ({}) },
      actors: { get: () => goblinActor },
    };
    (globalThis as any).canvas = {
      tokens: {
        controlled: [
          { id: "tg1", name: "Goblin 1", actor: goblinActor },
          { id: "tg2", name: "Goblin 2", actor: goblinActor },
          { id: "tg3", name: "Goblin 3", actor: goblinActor },
        ],
      },
    };
    (globalThis as any).ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
    const lowest = await CampingManager.getInstance().pullStealthFromSelectedToken();
    expect(lowest).toBe(7);
    expect(rollSpy).toHaveBeenCalledTimes(3);
    for (const call of rollSpy.mock.calls) {
      expect(call[2]).toEqual({ rollMode: "selfroll" });
    }
  });

  it("AC-057 & AC-058: Supports Undo/Overrides/Participant Edits and F5/Crash Partial-Roll Resumption @spec:AC-057 @spec:AC-058", async () => {
    const p1 = createCampParticipant({
      actorId: "a1",
      actorUuid: "Actor.a1",
      tokenId: "t1",
      name: "P1",
      img: "a.png",
    });
    const p2 = createCampParticipant({
      actorId: "a2",
      actorUuid: "Actor.a2",
      tokenId: "t2",
      name: "P2",
      img: "b.png",
    });

    let session = createCampSession({
      id: "s-undo",
      campaignId: "c1",
      campaignName: "C1",
      sceneId: "sc1",
      difficulty: "10",
      participants: [p1],
    });

    // Cancel ready before roll
    session = applyPlayerActionToSession(session, {
      type: "setMakingCampReady",
      participantId: "a1",
      ready: true,
    });
    session = applyPlayerActionToSession(session, {
      type: "setMakingCampReady",
      participantId: "a1",
      ready: false,
    });
    expect(session.participants[0].makingCamp.ready).toBe(false);

    // Partial roll saved before crash -> only pending participants are queued on resume
    session = addParticipantToSession(session, p2);
    session = applyMakingCampResults(session, [
      { actorUuid: "Actor.a1", tokenId: "t1", total: 14, passed: true },
    ]);
    const pendingAfterCrash = buildMakingCampRollParticipants(session);
    expect(pendingAfterCrash).toHaveLength(1);
    expect(pendingAfterCrash[0].actorUuid).toBe("Actor.a2");

    // Manual toggle & reset + revert phase revoking awards
    session.phase = "activities";
    session.activityDc = 10;
    session = applyPlayerActionToSession(session, {
      type: "setActivityChoice",
      participantId: "a1",
      patch: { activityId: "relax-solitude", abilityOverride: "wis" },
    });
    session = applyActivityResultsAndResolveAwards(session, [
      { actorUuid: "Actor.a1", tokenId: "t1", total: 8, passed: false },
    ]).session;

    const toggled = toggleParticipantOutcomeManually(session, "activities", "a1");
    expect(toggled.awardsToGrant).toHaveLength(1);

    // GM manual override (Alternar Sucesso/Falha) survives re-running/advancing activities without new roll results
    const preservedStandard = applyActivityResultsAndResolveAwards(toggled.session, [], {});
    expect(preservedStandard.session.participants[0].activity.passed).toBe(true);
    expect(preservedStandard.awards).toHaveLength(1);

    // Same override preservation holds for Play a Game
    const gameSessionBase = applyPlayerActionToSession(
      { ...session, participants: [{ ...p1, activity: { ...p1.activity, activityId: "playGame" } }, p2] },
      { type: "setActivityChoice", participantId: "a2", patch: { activityId: "playGame", abilityOverride: "int" } }
    );
    const rolledGame = applyActivityResultsAndResolveAwards(gameSessionBase, [
      { actorUuid: "Actor.a1", tokenId: "t1", total: 9, passed: false },
      { actorUuid: "Actor.a2", tokenId: "t2", total: 14, passed: true },
    ]).session;
    const toggledGame = toggleParticipantOutcomeManually(rolledGame, "activities", "a1");
    const preservedGame = applyActivityResultsAndResolveAwards(toggledGame.session, [], {});
    expect(preservedGame.session.participants[0].activity.passed).toBe(true);
    expect(preservedGame.session.participants[1].activity.passed).toBe(true);

    const resetRes = resetParticipantRoll(toggled.session, "activities", "a1");
    expect(resetRes.awardsToRevoke).toHaveLength(1);
    expect(resetRes.session.participants[0].activity.ready).toBe(false);

    // Refazer unlocks ready state in making-camp and lookout too
    const resetMc = resetParticipantRoll(
      { ...session, participants: [{ ...p1, makingCamp: { ...p1.makingCamp, ready: true, rollTotal: 8, passed: false } }] },
      "making-camp",
      "a1"
    );
    expect(resetMc.session.participants[0].makingCamp.ready).toBe(false);

    const resetLk = resetParticipantRoll(
      { ...session, participants: [{ ...p1, isLookout: true, lookoutReady: true, lookoutRollTotal: 8, lookoutPassed: false }] },
      "lookout",
      "a1"
    );
    expect(resetLk.session.participants[0].lookoutReady).toBe(false);

    const reverted = revertToPreviousPhase(toggled.session);
    expect(reverted.session.phase).toBe("lookout");
    expect(reverted.awardsToRevoke).toHaveLength(1);

    const removed = removeParticipantFromSession(toggled.session, "a1");
    expect(removed.awardsToRevoke).toHaveLength(1);

    // Revoke item helper sets spent=1 and deletes active effect
    const actor = makeActorMock("a1", "P1");
    await revokeInspirationDie(actor, "normal");
    expect(actor.effects).toHaveLength(0);
  });

  it("AC-059: Complies with Celestial Chronicle Design System contracts (P-011) and PT-BR/EN text rules (P-012) @spec:AC-059", () => {
    const contract = COMPONENT_CONTRACTS["chat-feature-card"];
    expect(contract.selectors).toContain(".et-camping-chat-card");

    const audit = auditAgenticTokens();
    expect(audit.passed).toBe(true);

    const rootDir = path.resolve(__dirname, "..");
    const campingCss = fs.readFileSync(
      path.join(rootDir, "styles/design-system/camping.css"),
      "utf-8"
    );
    expect(campingCss).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(campingCss).toContain(".et-camp-players-btn");

    const adapterTs = fs.readFileSync(
      path.join(rootDir, "src/features/camping/adapter.ts"),
      "utf-8"
    );
    expect(adapterTs).not.toMatch(/\bstyle\s*=\s*["']/);
    expect(adapterTs).not.toMatch(/\b(EpicRolls5e|MonksTokenBar)\b/);

    // PT-BR player copy preserving EN spell/skill/ability identifiers + Camp Start banner copy/icon
    expect(UI_TEXT.startCampButton).toBe("Iniciar Acampamento");
    expect(UI_TEXT.startMakingCampRollsBtn).toBe("Montar Acampamento");
    expect(UI_TEXT.nightPromptNeutralFlavor).toContain("WIS (Perception)");
    expect(UI_TEXT.bannerCampStartTitle).toBe("ACAMPAMENTO");
    expect(UI_TEXT.bannerCampStartSubtitle).toBe("O grupo se prepara para repor as energias");
    expect(UI_TEXT.bannerCampStartCrest).toContain("fa-campfire");
    expect(UI_TEXT.bannerCampStartCrest).not.toContain("fa-crown");

    // Natural PT-BR singular/plural helpers (no "(s)")
    expect(UI_TEXT.chatMakingCampResultSummary(0, 5, 0)).toContain("0 falhas");
    expect(UI_TEXT.chatMakingCampResultSummary(1, 10, 0)).toContain("1 falha");
    expect(UI_TEXT.chatMakingCampResultSummary(1, 5, 1)).toContain("1 falha reduzida");
    expect(UI_TEXT.chatMakingCampResultSummary(2, 10, 2)).toContain("2 falhas reduzidas");
    expect(UI_TEXT.lookoutCountLabel(1)).toBe("1 vigia marcado");
    expect(UI_TEXT.lookoutCountLabel(2)).toBe("2 vigias marcados");
    expect(UI_TEXT.chatSummaryStats(1, 1)).toBe("1 participante · 1 incidente noturno");
    expect(UI_TEXT.chatSummaryStats(3, 2)).toBe("3 participantes · 2 incidentes noturnos");

    // Layout & badge CSS guarantees: Foundry button height reset, soft rounded rectangles, fixed-width chat badge column
    expect(campingCss).toContain(".et-camp-root button");
    expect(campingCss).toContain("height: auto !important");
    expect(campingCss).toContain("flex-wrap: wrap");
    expect(campingCss).not.toContain("border-radius: var(--et-radius-pill)");

    const chatCss = fs.readFileSync(
      path.join(rootDir, "styles/design-system/chat.css"),
      "utf-8"
    );
    expect(chatCss).toContain("grid-template-columns: minmax(0, 1fr)");
    expect(chatCss).toContain("border-radius: var(--et-radius-sm)");

    // Rendered window checks: Lookout removes "(Vantagem ativa)", Activities isolates lookouts in strip
    const pLookout = createCampParticipant({
      actorId: "a1",
      actorUuid: "Actor.a1",
      tokenId: "t1",
      name: "Vigia",
      img: "a.png",
    });
    pLookout.isLookout = true;
    pLookout.lookoutHasGearOrMagic = true;
    const pCamper = createCampParticipant({
      actorId: "a2",
      actorUuid: "Actor.a2",
      tokenId: "",
      name: "Camper",
      img: "b.png",
    });
    const uiSession = createCampSession({
      id: "s-ui",
      campaignId: "c-ui",
      campaignName: "UI Test",
      sceneId: "sc1",
      difficulty: "10",
      participants: [pLookout, pCamper],
    });
    uiSession.phase = "lookout";
    (globalThis as any).game = {
      user: { isGM: true, id: "gm", viewedScene: "sc1" },
      settings: {
        get: vi.fn((_mod: string, key: string) =>
          key === "campSessions" ? { "c-ui": uiSession } : { "c-ui": { id: "c-ui", name: "UI Test", createdAt: 1, lastPlayedAt: 1 } }
        ),
      },
      actors: new Map(),
      users: { contents: [] },
    };
    const mgr = CampingManager.getInstance();
    mgr.resetState();
    const lookoutHtml = mgr.renderWindowHtml();
    expect(lookoutHtml).not.toContain("(Vantagem ativa)");
    expect(lookoutHtml).toContain("1 vigia marcado");

    // Tiny Hut renders Auto-Sucesso badge in its own strip below the header so participant name never truncates
    uiSession.spells = [
      {
        id: "preset-tiny-hut",
        presetId: "tiny-hut",
        name: "Leomund's Tiny Hut",
        effectType: "lookoutAutoSuccess",
        addedByName: "GM",
        approved: true,
        phaseHint: "lookout",
      },
    ];
    mgr.resetState();
    const hutLookoutHtml = mgr.renderWindowHtml();
    expect(hutLookoutHtml).toContain(UI_TEXT.statusAutoPass);
    const headerBlockMatch = hutLookoutHtml.match(/<div class="et-camp-participant-head">[\s\S]*?<\/div>\s*<\/div>/);
    expect(headerBlockMatch?.[0] ?? "").not.toContain(UI_TEXT.statusAutoPass);
    uiSession.spells = [];

    uiSession.phase = "activities";
    mgr.resetState();
    const activitiesHtml = mgr.renderWindowHtml();
    expect(activitiesHtml).toContain("et-camp-lookout-strip");
    expect(activitiesHtml).toContain("et-camp-participant-grid is-activities");

    // Idempotent DOM listener binding prevents exponential re-render freeze on rapid toggles
    const listeners: Record<string, Array<(ev: any) => void>> = {};
    const mockRoot: any = {
      dataset: {},
      addEventListener: vi.fn((type: string, fn: (ev: any) => void) => {
        listeners[type] ??= [];
        listeners[type].push(fn);
      }),
    };
    mgr.bindWindowEvents(mockRoot);
    mgr.bindWindowEvents(mockRoot);
    mgr.bindWindowEvents(mockRoot);
    expect(listeners.change).toHaveLength(1);
    expect(listeners.click).toHaveLength(1);
    expect(listeners.input).toHaveLength(1);
  });
});
