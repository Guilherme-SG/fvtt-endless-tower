import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { MODULE_ID } from "../src/constants";
import {
  KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG,
  KNOWLEDGE_REVOLT_INSTANCE_FLAG,
  KNOWLEDGE_REVOLT_INT_DISADV_FLAG,
  KNOWLEDGE_REVOLT_MACRO_FLAG,
  KNOWLEDGE_REVOLT_STUDY_ADV_FLAG,
  KNOWLEDGE_REVOLT_TEMPLATE_FLAG,
  UI_TEXT,
  buildCreatorTacticalIntelSummary,
  buildKnowledgeRevoltActorUpdate,
  buildKnowledgeRevoltCardHtml,
  buildKnowledgeRevoltItems,
  canTriggerRevealingWhispers,
  computeKnowledgeRevoltStats,
  computeSummonInitiative,
  dismissKnowledgeRevolt,
  ensureKnowledgeRevoltAssets,
  executeKnowledgeRevoltControlItem,
  findNearestUnoccupiedGridPosition,
  getKnowledgeRevoltControlAction,
  handleIncomingAttackForWhispers,
  handleMentalChallenge,
  handleStudyGrappled,
  resetKnowledgeRevoltState,
  shouldDismissKnowledgeRevolt,
  summonKnowledgeRevolt,
} from "../src/features/knowledge-revolt";
import { resetRollDispatcherState } from "../src/features/roll-dispatcher";

function makeMockEffectsCollection(initial: any[] = []) {
  const list = [...initial];
  return {
    contents: list,
    [Symbol.iterator]: () => list[Symbol.iterator](),
    find: (fn: (item: any) => boolean) => list.find(fn),
    filter: (fn: (item: any) => boolean) => list.filter(fn),
    push: (item: any) => list.push(item),
    removeByIds: (ids: string[]) => {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (ids.includes(list[i].id)) list.splice(i, 1);
      }
    },
  };
}

describe("Knowledge Revolt (Revolta do Conhecimento)", () => {
  beforeEach(() => {
    resetKnowledgeRevoltState();
    resetRollDispatcherState();
  });

  afterEach(() => {
    delete (globalThis as any).game;
    delete (globalThis as any).canvas;
    delete (globalThis as any).ui;
    delete (globalThis as any).ChatMessage;
    delete (globalThis as any).Actor;
    delete (globalThis as any).Macro;
    delete (globalThis as any).Roll;
    delete (globalThis as any).foundry;
    vi.restoreAllMocks();
  });

  it("AC-038: Computes Profile A scaled stats (INT offense, WIS defense, Tiny hover 30ft) @spec:AC-038", () => {
    // Tier 2 Wizard (Lv 5, PB +3, INT 18 (+4), WIS 12 (+1))
    const wizardStats = computeKnowledgeRevoltStats({
      actorId: "actor-wiz",
      name: "Vaelen",
      level: 5,
      prof: 3,
      intScore: 18,
      wisScore: 12,
    });

    expect(wizardStats.name).toBe("Fragmento Revolto de Vaelen");
    expect(wizardStats.size).toBe("tiny");
    expect(wizardStats.tokenWidth).toBe(0.5);
    expect(wizardStats.tokenHeight).toBe(0.5);
    expect(wizardStats.flySpeedFt).toBe(30);
    expect(wizardStats.hover).toBe(true);
    expect(wizardStats.walkSpeedFt).toBe(0);
    expect(wizardStats.abilities).toEqual({
      str: 4,
      dex: 12,
      con: 10,
      int: 18,
      wis: 12,
      cha: 6,
    });
    expect(wizardStats.ac).toBe(12); // 11 + 1
    expect(wizardStats.maxHp).toBe(18); // 5*3 + 1*3
    expect(wizardStats.attackBonus).toBe(7); // 3 + 4
    expect(wizardStats.damageDiceCount).toBe(2); // 1 + floor(3/2)
    expect(wizardStats.damageFlatBonus).toBe(4);
    expect(wizardStats.damageFormula).toBe("2d6 + 4");
    expect(wizardStats.reachFt).toBe(15);
    expect(wizardStats.reactionDc).toBe(15); // 8 + 3 + 4
    expect(wizardStats.challengeDc).toBe(16); // 13 + 3

    // Low-INT / Low-WIS caster floor safety (Lv 1, PB +2, INT 6 (-2), WIS 8 (-1))
    const lowStats = computeKnowledgeRevoltStats({
      actorId: "actor-sorc",
      name: "Kael",
      level: 1,
      prof: 2,
      intScore: 6,
      wisScore: 8,
    });
    expect(lowStats.abilities.int).toBe(8);
    expect(lowStats.abilities.wis).toBe(8);
    expect(lowStats.ac).toBe(11);
    expect(lowStats.maxHp).toBe(8); // minHp floor
    expect(lowStats.attackBonus).toBe(2); // minAttackBonus floor
    expect(lowStats.damageFormula).toBe("2d6"); // no negative flat damage
    expect(lowStats.reactionDc).toBe(10); // 8 + 2 + 0
    expect(lowStats.challengeDc).toBe(15); // 13 + 2
  });

  it("AC-039: Builds D&D 5e v5 actor payload and 3 items (1 Force attack + 2 zero-damage tactical features) @spec:AC-039", () => {
    const stats = computeKnowledgeRevoltStats({
      actorId: "actor-1",
      name: "Elara",
      level: 7,
      prof: 3,
      intScore: 16,
      wisScore: 14,
    });

    const actorUpdate = buildKnowledgeRevoltActorUpdate(stats);
    expect(actorUpdate["system.abilities.wis.proficient"]).toBe(1);
    expect(actorUpdate["system.attributes.ac.flat"]).toBe(13);
    expect(actorUpdate["system.attributes.hp.max"]).toBe(27);
    expect(actorUpdate["system.attributes.movement.fly"]).toBe(30);
    expect(actorUpdate["system.attributes.movement.hover"]).toBe(true);
    expect(actorUpdate["system.details.type.value"]).toBe("construct");
    expect(actorUpdate["system.traits.size"]).toBe("tiny");
    expect(actorUpdate["system.traits.di.value"]).toEqual(["poison"]);
    expect(actorUpdate["system.traits.ci.value"]).toEqual(
      expect.arrayContaining(["poisoned", "exhaustion", "petrified", "paralyzed", "charmed", "frightened"])
    );
    expect(actorUpdate["system.traits.ci.value"]).not.toContain("grappled");
    expect(actorUpdate["system.traits.ci.value"]).not.toContain("restrained");

    const items = buildKnowledgeRevoltItems(stats);
    expect(items).toHaveLength(6);

    const [whip, whispers, rebuke, ctrlChallenge, ctrlStudy, ctrlDismiss] = items;
    expect(whip.name).toBe(UI_TEXT.attackItemName);
    expect(whip.system.range.value).toBe(15);
    const whipAct = whip.system.activities.etKrGlyphWhip001;
    expect(whipAct.type).toBe("attack");
    expect(whipAct.attack.type.value).toBe("melee");
    expect(whipAct.attack.type.classification).toBe("spell");
    expect(whipAct.attack.bonus).toBe(String(stats.attackBonus));
    expect(whipAct.damage.parts[0].types).toEqual(["force"]);

    expect(whispers.name).toBe(UI_TEXT.whispersItemName);
    expect(whispers.system.description.value).toContain("+1d4");
    expect(whispers.system.description.value).toContain("Uma única vez por rodada");
    expect(whispers.system.activities).toBeUndefined();

    expect(rebuke.name).toBe(UI_TEXT.rebukeItemName);
    expect(rebuke.system.activation.type).toBe("reaction");
    expect(rebuke.system.range.value).toBe(30);
    const rebukeAct = rebuke.system.activities.etKrRebuke000001;
    expect(rebukeAct.type).toBe("save");
    expect(rebukeAct.save.ability).toEqual(["wis"]);
    expect(rebukeAct.save.dc.formula).toBe(String(stats.reactionDc));
    expect(rebukeAct.damage.parts).toEqual([]);

    expect(ctrlChallenge.flags[MODULE_ID][KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG]).toBe(
      "mental-challenge"
    );
    expect(ctrlStudy.flags[MODULE_ID][KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG]).toBe("study-grappled");
    expect(ctrlDismiss.flags[MODULE_ID][KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG]).toBe("dismiss");
  });

  it("AC-040: Finds nearest unoccupied grid cell and places initiative immediately after creator @spec:AC-040", () => {
    const gridSize = 100;
    const creatorRect = { x: 200, y: 200, width: 100, height: 100 };
    // Block top (200,100) and left (100,200) cells
    const occupied = [
      creatorRect,
      { x: 200, y: 100, width: 100, height: 100 },
      { x: 100, y: 200, width: 100, height: 100 },
    ];

    const pos = findNearestUnoccupiedGridPosition(creatorRect, occupied, gridSize, 0.5, 0.5);
    const summonRect = { x: pos.x, y: pos.y, width: 50, height: 50 };

    for (const occ of occupied) {
      const overlaps =
        summonRect.x < occ.x + occ.width &&
        summonRect.x + summonRect.width > occ.x &&
        summonRect.y < occ.y + occ.height &&
        summonRect.y + summonRect.height > occ.y;
      expect(overlaps).toBe(false);
    }

    // Cardinal adjacent cell distance (100px away from creator center)
    const distX = Math.abs(pos.x + 25 - 250);
    const distY = Math.abs(pos.y + 25 - 250);
    expect(Math.max(distX, distY)).toBe(100);

    expect(computeSummonInitiative(15)).toBe(14.99);
    expect(computeSummonInitiative(0)).toBe(-0.01);
    expect(computeSummonInitiative(null)).toBeNull();
  });

  it("AC-041: Enforces Revealing Whispers strictly once per round globally and evaluates dismissal triggers @spec:AC-041", async () => {
    const baseWhisperInput = {
      isConstructAlive: true,
      isConstructGrappled: false,
      isConstructIncapacitated: false,
      targetActorId: "creator-1",
      creatorActorId: "creator-1",
      attackerActorId: "enemy-1",
      constructActorId: "construct-1",
      isAttackerHostileToCreator: true,
      distanceFeet: 20,
      currentRound: 2,
      lastUsedRound: null as number | null,
    };

    expect(canTriggerRevealingWhispers(baseWhisperInput)).toBe(true);
    // Blocked on same round for extra attack or second enemy
    expect(
      canTriggerRevealingWhispers({
        ...baseWhisperInput,
        attackerActorId: "enemy-2",
        lastUsedRound: 2,
      })
    ).toBe(false);
    // Allowed again on next round
    expect(
      canTriggerRevealingWhispers({
        ...baseWhisperInput,
        currentRound: 3,
        lastUsedRound: 2,
      })
    ).toBe(true);
    // Blocked when grappled, incapacitated, or out of 30ft range
    expect(canTriggerRevealingWhispers({ ...baseWhisperInput, isConstructGrappled: true })).toBe(false);
    expect(canTriggerRevealingWhispers({ ...baseWhisperInput, isConstructIncapacitated: true })).toBe(
      false
    );
    expect(canTriggerRevealingWhispers({ ...baseWhisperInput, distanceFeet: 35 })).toBe(false);

    // Dismissal triggers
    expect(
      shouldDismissKnowledgeRevolt({ constructHp: 12, creatorHp: 20, creatorIncapacitated: false })
    ).toEqual({ dismiss: false, reason: null });
    expect(
      shouldDismissKnowledgeRevolt({ constructHp: 0, creatorHp: 20, creatorIncapacitated: false })
    ).toEqual({ dismiss: true, reason: "construct-zero-hp" });
    expect(
      shouldDismissKnowledgeRevolt({ constructHp: 12, creatorHp: 0, creatorIncapacitated: false })
    ).toEqual({ dismiss: true, reason: "creator-zero-hp" });
    expect(
      shouldDismissKnowledgeRevolt({ constructHp: 12, creatorHp: 20, creatorIncapacitated: true })
    ).toEqual({ dismiss: true, reason: "creator-incapacitated" });
    expect(
      shouldDismissKnowledgeRevolt({
        constructHp: 12,
        creatorHp: 20,
        creatorIncapacitated: false,
        combatEnded: true,
      })
    ).toEqual({ dismiss: true, reason: "combat-ended" });

    // Integration test: 3 enemies/extra attacks on round 1 -> ONLY the 1st attack gets +1d4
    const stats = computeKnowledgeRevoltStats({
      actorId: "creator-1",
      name: "Vaelen",
      level: 5,
      prof: 3,
      intScore: 18,
      wisScore: 12,
    });
    const flagsStore: Record<string, any> = {
      [MODULE_ID]: {
        [KNOWLEDGE_REVOLT_INSTANCE_FLAG]: {
          instanceId: "inst-whisp-1",
          creatorActorId: "creator-1",
          creatorTokenId: "tok-creator",
          combatId: "combat-1",
          stats,
          whispersUsedRound: null,
        },
      },
    };
    const constructTokenDoc = {
      id: "tok-construct",
      x: 100,
      y: 100,
      width: 0.5,
      height: 0.5,
      disposition: -1,
      flags: flagsStore,
      getFlag: (mod: string, key: string) => flagsStore[mod]?.[key],
      setFlag: vi.fn(async (mod: string, key: string, val: any) => {
        flagsStore[mod] = { ...(flagsStore[mod] ?? {}), [key]: val };
      }),
      combatant: { combat: { id: "combat-1", round: 1 } },
      actor: { id: "construct-actor", system: { attributes: { hp: { value: 18 } } }, statuses: new Set() },
    };
    const mockScene = {
      id: "scene-1",
      grid: { size: 100, distance: 5 },
      tokens: { contents: [constructTokenDoc] },
    };
    const creatorTargetToken = {
      id: "tok-creator",
      x: 200,
      y: 100,
      width: 1,
      height: 1,
      disposition: 1,
      parent: mockScene,
      actor: { id: "creator-1", name: "Vaelen" },
      combatant: { combat: { id: "combat-1", round: 1 } },
    };
    const enemy1Token = {
      id: "tok-enemy-1",
      x: 300,
      y: 100,
      width: 1,
      height: 1,
      disposition: -1,
      parent: mockScene,
      actor: { id: "enemy-1", name: "Goblin 1" },
    };
    const enemy2Token = {
      id: "tok-enemy-2",
      x: 300,
      y: 200,
      width: 1,
      height: 1,
      disposition: -1,
      parent: mockScene,
      actor: { id: "enemy-2", name: "Goblin 2" },
    };

    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true },
      users: { activeGM: { id: "gm-1", isGM: true } },
    };
    (globalThis as any).ChatMessage = {
      create: vi.fn().mockResolvedValue({}),
      getWhisperRecipients: vi.fn(() => [{ id: "gm-1" }]),
    };
    (globalThis as any).Roll = class {
      total = 3;
      async evaluate() {
        return this;
      }
    };

    const wfFar: any = {
      token: { ...enemy1Token, x: 900, y: 100 },
      actor: enemy1Token.actor,
      targets: new Set([creatorTargetToken]),
    };
    expect(await handleIncomingAttackForWhispers(wfFar)).toBe(false);

    const wf1: any = { token: enemy1Token, actor: enemy1Token.actor, targets: new Set([creatorTargetToken]) };
    const wf1Extra: any = { token: enemy1Token, actor: enemy1Token.actor, targets: new Set([creatorTargetToken]) };
    const wf2: any = { token: enemy2Token, actor: enemy2Token.actor, targets: new Set([creatorTargetToken]) };

    expect(await handleIncomingAttackForWhispers(wf1)).toBe(true);
    expect(wf1.bonusAttackRoll).toBe("3");

    // Extra Attack from enemy 1 and attack from enemy 2 on same round MUST NOT trigger
    expect(await handleIncomingAttackForWhispers(wf1Extra)).toBe(false);
    expect(wf1Extra.bonusAttackRoll).toBeUndefined();
    expect(await handleIncomingAttackForWhispers(wf2)).toBe(false);
    expect(wf2.bonusAttackRoll).toBeUndefined();
  });

  it("AC-042: Idempotently provisions template actor & macro, spawns unlinked scaled token, applies INT disadvantage, and cleans up @spec:AC-042", async () => {
    const worldActors: any[] = [];
    const worldMacros: any[] = [];

    const creatorEffects = makeMockEffectsCollection();
    const creatorActor = {
      id: "actor-creator",
      uuid: "Actor.actor-creator",
      name: "Vaelen",
      isOwner: true,
      system: {
        details: { level: 5 },
        attributes: { prof: 3, hp: { value: 34, max: 34 } },
        abilities: { int: { value: 18 }, wis: { value: 14 } },
      },
      effects: creatorEffects,
      createEmbeddedDocuments: vi.fn(async (_type: string, docs: any[]) => {
        const created = docs.map((d, idx) => ({
          ...d,
          id: `eff-${creatorEffects.contents.length + idx + 1}`,
          getFlag: (mod: string, key: string) => d.flags?.[mod]?.[key],
        }));
        created.forEach((c) => creatorEffects.push(c));
        return created;
      }),
      deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
        creatorEffects.removeByIds(ids);
        return ids;
      }),
    };
    worldActors.push(creatorActor);

    const combatants: any[] = [];
    const mockCombat = {
      id: "combat-scene-1",
      round: 1,
      createEmbeddedDocuments: vi.fn(async (_type: string, docs: any[]) => {
        const created = docs.map((d, idx) => ({ ...d, id: `cmbt-${idx + 1}`, combat: mockCombat }));
        combatants.push(...created);
        return created;
      }),
      deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => ids),
    };

    const sceneTokens: any[] = [
      {
        id: "tok-creator",
        x: 200,
        y: 200,
        width: 1,
        height: 1,
        disposition: 1,
        actor: creatorActor,
        combatant: { id: "cmbt-creator", initiative: 14, combat: mockCombat },
      },
    ];

    const syntheticActorUpdate = vi.fn().mockResolvedValue({});
    const syntheticActorCreateItems = vi.fn().mockResolvedValue([]);

    const mockScene = {
      id: "scene-1",
      grid: { size: 100, distance: 5 },
      tokens: {
        contents: sceneTokens,
        get: (id: string) => sceneTokens.find((t) => t.id === id) ?? null,
      },
      createEmbeddedDocuments: vi.fn(async (_type: string, docs: any[]) => {
        const created = docs.map((d, idx) => {
          const tokenDoc = {
            ...d,
            id: `tok-summon-${idx + 1}`,
            getFlag: (mod: string, key: string) => d.flags?.[mod]?.[key],
            combatant: { id: "cmbt-1", combat: mockCombat },
            actor: {
              id: "synth-actor-1",
              items: { contents: [] },
              update: syntheticActorUpdate,
              createEmbeddedDocuments: syntheticActorCreateItems,
              deleteEmbeddedDocuments: vi.fn(),
            },
          };
          sceneTokens.push(tokenDoc);
          return tokenDoc;
        });
        return created;
      }),
      deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
        for (let i = sceneTokens.length - 1; i >= 0; i -= 1) {
          if (ids.includes(sceneTokens[i].id)) sceneTokens.splice(i, 1);
        }
        return ids;
      }),
    };

    (globalThis as any).Actor = {
      create: vi.fn(async (data: any) => {
        const actor = {
          ...data,
          id: `actor-template-${worldActors.length + 1}`,
          getFlag: (mod: string, key: string) => data.flags?.[mod]?.[key],
        };
        worldActors.push(actor);
        return actor;
      }),
    };
    (globalThis as any).Macro = {
      create: vi.fn(async (data: any) => {
        const macro = {
          ...data,
          id: `macro-${worldMacros.length + 1}`,
          getFlag: (mod: string, key: string) => data.flags?.[mod]?.[key],
        };
        worldMacros.push(macro);
        return macro;
      }),
    };
    (globalThis as any).ChatMessage = {
      create: vi.fn().mockResolvedValue({}),
      getWhisperRecipients: vi.fn(() => [{ id: "gm-1" }]),
    };
    (globalThis as any).ui = { notifications: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } };
    (globalThis as any).foundry = { utils: { randomID: () => "kr-inst-001" } };
    (globalThis as any).canvas = { scene: mockScene, grid: { size: 100, distance: 5 }, tokens: { controlled: [] } };
    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true },
      users: { activeGM: { id: "gm-1", isGM: true } },
      actors: { contents: worldActors, get: (id: string) => worldActors.find((a) => a.id === id) },
      macros: { contents: worldMacros },
      scenes: { contents: [mockScene], get: (id: string) => (id === "scene-1" ? mockScene : null) },
      settings: { get: () => undefined },
    };

    // Idempotent provisioning (2 calls -> still 1 template actor & 1 macro)
    const firstProvision = await ensureKnowledgeRevoltAssets();
    const secondProvision = await ensureKnowledgeRevoltAssets();
    expect(firstProvision.templateActor.id).toBe(secondProvision.templateActor.id);
    expect(firstProvision.macro.id).toBe(secondProvision.macro.id);
    expect((globalThis as any).Actor.create).toHaveBeenCalledTimes(1);
    expect((globalThis as any).Macro.create).toHaveBeenCalledTimes(1);
    expect(firstProvision.templateActor.getFlag(MODULE_ID, KNOWLEDGE_REVOLT_TEMPLATE_FLAG)).toBe(true);
    expect(firstProvision.macro.getFlag(MODULE_ID, KNOWLEDGE_REVOLT_MACRO_FLAG)).toBe(true);

    // Summon unlinked scaled token
    const summoned = await summonKnowledgeRevolt({
      creatorToken: sceneTokens[0],
      scene: mockScene,
      interactive: false,
    });
    expect(summoned).not.toBeNull();
    expect(summoned!.tokenDoc.actorLink).toBe(false);
    expect(summoned!.tokenDoc.width).toBe(0.5);
    expect(summoned!.tokenDoc.height).toBe(0.5);
    expect(syntheticActorUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Fragmento Revolto de Vaelen",
        "system.attributes.ac.flat": 13,
        "system.attributes.hp.max": 21,
      })
    );
    expect(syntheticActorCreateItems).toHaveBeenCalledTimes(1);
    expect(mockCombat.createEmbeddedDocuments).toHaveBeenCalledWith("Combatant", [
      expect.objectContaining({ initiative: 13.99 }),
    ]);

    // Disadvantage Active Effect created on creator
    expect(creatorEffects.contents).toHaveLength(1);
    expect(creatorEffects.contents[0].getFlag(MODULE_ID, KNOWLEDGE_REVOLT_INT_DISADV_FLAG)).toBe(
      "kr-inst-001"
    );

    // Dismiss removes token, combatant, and creator effect
    const dismissed = await dismissKnowledgeRevolt(
      { instanceId: "kr-inst-001", sceneId: "scene-1", tokenId: summoned!.tokenDoc.id },
      "manual"
    );
    expect(dismissed).toBe(true);
    expect(creatorEffects.contents).toHaveLength(0);
    expect(mockScene.deleteEmbeddedDocuments).toHaveBeenCalledWith("Token", [summoned!.tokenDoc.id]);
    expect(mockCombat.deleteEmbeddedDocuments).toHaveBeenCalledWith("Combatant", ["cmbt-1"]);
  });

  it("AC-044: Resolves Mental Challenge dismissal and Study Grappled ally advantage vs enemy GM intel whisper @spec:AC-044", async () => {
    const creatorEffects = makeMockEffectsCollection();
    const creatorActor = {
      id: "creator-1",
      uuid: "Actor.creator-1",
      name: "Vaelen",
      isOwner: true,
      hasPlayerOwner: true,
      effects: creatorEffects,
      system: {
        spells: { spell1: { value: 2, max: 4 }, spell3: { value: 1, max: 2 } },
        traits: { dr: { value: ["fire"] }, di: { value: [] } },
        abilities: {
          str: { save: { value: -1 } },
          dex: { save: { value: 2 } },
          con: { save: { value: 1 } },
          int: { save: { value: 7 } },
          wis: { save: { value: 4 } },
          cha: { save: { value: 0 } },
        },
      },
      rollAbilityCheck: vi.fn().mockResolvedValue([{ total: 18 }]),
      createEmbeddedDocuments: vi.fn(async (_type: string, docs: any[]) => {
        const created = docs.map((d, idx) => ({
          ...d,
          id: `eff-${creatorEffects.contents.length + idx + 1}`,
          getFlag: (mod: string, key: string) => d.flags?.[mod]?.[key],
        }));
        created.forEach((c) => creatorEffects.push(c));
        return created;
      }),
      deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
        creatorEffects.removeByIds(ids);
        return ids;
      }),
    };

    const stats = computeKnowledgeRevoltStats({
      actorId: "creator-1",
      name: "Vaelen",
      level: 5,
      prof: 3,
      intScore: 18,
      wisScore: 12,
    });

    const constructTokenDoc = {
      id: "tok-construct",
      disposition: -1,
      getFlag: (mod: string, key: string) =>
        mod === MODULE_ID && key === KNOWLEDGE_REVOLT_INSTANCE_FLAG
          ? {
              instanceId: "inst-study-1",
              creatorActorId: "creator-1",
              creatorTokenId: "tok-creator",
              combatId: null,
              stats,
              whispersUsedRound: null,
            }
          : undefined,
      actor: {
        id: "construct-1",
        statuses: new Set(["grappled"]),
      },
    };
    const creatorTokenDoc = { id: "tok-creator", disposition: 1, actor: creatorActor };
    const mockScene = {
      id: "scene-1",
      tokens: {
        contents: [creatorTokenDoc, constructTokenDoc],
        get: (id: string) =>
          id === "tok-construct"
            ? constructTokenDoc
            : id === "tok-creator"
              ? creatorTokenDoc
              : null,
      },
      deleteEmbeddedDocuments: vi.fn().mockResolvedValue(["tok-construct"]),
    };

    const chatMessages: any[] = [];
    (globalThis as any).ChatMessage = {
      create: vi.fn(async (payload: any) => {
        chatMessages.push(payload);
        return payload;
      }),
      getWhisperRecipients: vi.fn(() => [{ id: "gm-1" }]),
    };
    (globalThis as any).ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
    (globalThis as any).canvas = { scene: mockScene, tokens: { controlled: [] } };
    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true },
      modules: { get: () => ({ active: false }) },
      settings: { get: () => "publicroll" },
      actors: { get: (id: string) => (id === "creator-1" ? creatorActor : null) },
      scenes: { contents: [mockScene], get: () => mockScene },
    };

    // 1. Ally grapples and succeeds Investigation (DC 16) -> creator gets Study Advantage effect
    const allyToken = {
      id: "tok-ally",
      disposition: 1,
      actor: {
        id: "ally-1",
        uuid: "Actor.ally-1",
        name: "Bram",
        isOwner: true,
        hasPlayerOwner: true,
        rollSkill: vi.fn().mockResolvedValue([{ total: 17 }]),
      },
    };
    const allyStudy = await handleStudyGrappled(
      { instanceId: "inst-study-1", sceneId: "scene-1", tokenId: "tok-construct" },
      allyToken
    );
    expect(allyStudy).toEqual({ success: true, total: 17, isAlly: true });
    expect(
      creatorEffects.contents.some(
        (e) => e.getFlag(MODULE_ID, KNOWLEDGE_REVOLT_STUDY_ADV_FLAG) === "inst-study-1"
      )
    ).toBe(true);

    // 2. Enemy grapples and succeeds Investigation (DC 16) -> GM receives whispered tactical intel
    const enemyToken = {
      id: "tok-enemy",
      disposition: -1,
      actor: {
        id: "enemy-1",
        uuid: "Actor.enemy-1",
        name: "Cultista",
        isOwner: true,
        hasPlayerOwner: false,
        rollSkill: vi.fn().mockResolvedValue([{ total: 19 }]),
      },
    };
    const enemyStudy = await handleStudyGrappled(
      { instanceId: "inst-study-1", sceneId: "scene-1", tokenId: "tok-construct" },
      enemyToken
    );
    expect(enemyStudy).toEqual({ success: true, total: 19, isAlly: false });
    const gmWhisper = chatMessages.find((m) => Array.isArray(m.whisper) && m.whisper.length > 0);
    expect(gmWhisper).toBeDefined();
    expect(gmWhisper.content).toContain("N1: 2/4");
    expect(gmWhisper.content).toContain("fire");
    expect(gmWhisper.content).toContain("INT +7 / FOR -1");

    // 3. Creator runs Mental Challenge (consumes study advantage -> advantage: true & disadvantage: true) and succeeds -> dismisses construct
    const challenge = await handleMentalChallenge({
      instanceId: "inst-study-1",
      sceneId: "scene-1",
      tokenId: "tok-construct",
    });
    expect(challenge).toEqual({ success: true, total: 18 });
    expect(creatorActor.rollAbilityCheck).toHaveBeenCalledWith(
      expect.objectContaining({ ability: "int", advantage: true, disadvantage: true }),
      { configure: false },
      { rollMode: "publicroll" }
    );
    expect(mockScene.deleteEmbeddedDocuments).toHaveBeenCalledWith("Token", ["tok-construct"]);

    // Tactical intel summary formatting with empty slots/resistances
    const emptyIntel = buildCreatorTacticalIntelSummary({
      spellSlots: [],
      resistances: [],
      immunities: [],
      saves: { int: 5, str: -1 },
    });
    expect(emptyIntel).toContain(UI_TEXT.intelNoSlots);
    expect(emptyIntel).toContain(UI_TEXT.intelNoResistances);
  });

  it("AC-045: Satisfies P-003, P-011, P-013 and P-014 contracts for knowledge-revolt card and files @spec:AC-045", () => {
    const stats = computeKnowledgeRevoltStats({
      actorId: "creator-1",
      name: "Vaelen",
      level: 5,
      prof: 3,
      intScore: 18,
      wisScore: 12,
    });
    const html = buildKnowledgeRevoltCardHtml(stats, "inst-1", "scene-1", "tok-1");
    expect(html).toContain('class="et-knowledge-revolt-card"');
    expect(html).not.toMatch(/\bstyle\s*=\s*["']/i);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}(?![a-zA-Z0-9_-])/);

    const adapterPath = path.resolve(__dirname, "../src/features/knowledge-revolt/adapter.ts");
    const adapterContent = fs.readFileSync(adapterPath, "utf-8");
    expect(adapterContent).toContain("requestSingleCheck");
    expect(adapterContent).not.toMatch(/\b(EpicRolls5e|MonksTokenBar)\b/);
    expect(adapterContent).not.toMatch(/\bgame\.combat\b/);
  });

  it("AC-046: Sends summon card as GM-only whisper and executes all 3 control features from the creature sheet @spec:AC-046", async () => {
    const creatorEffects = makeMockEffectsCollection();
    const creatorActor = {
      id: "creator-1",
      uuid: "Actor.creator-1",
      name: "Vaelen",
      isOwner: true,
      hasPlayerOwner: true,
      effects: creatorEffects,
      system: {
        details: { level: 5 },
        attributes: { prof: 3, hp: { value: 30, max: 30 } },
        abilities: { int: { value: 18 }, wis: { value: 12 } },
      },
      rollAbilityCheck: vi.fn().mockResolvedValue([{ total: 10 }]),
      createEmbeddedDocuments: vi.fn(async (_type: string, docs: any[]) => {
        const created = docs.map((d, idx) => ({
          ...d,
          id: `eff-${creatorEffects.contents.length + idx + 1}`,
          getFlag: (mod: string, key: string) => d.flags?.[mod]?.[key],
        }));
        created.forEach((c) => creatorEffects.push(c));
        return created;
      }),
      deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
        creatorEffects.removeByIds(ids);
        return ids;
      }),
    };

    const templateActor = {
      id: "tmpl-1",
      name: UI_TEXT.templateActorName,
      img: "icons/sundries/books/book-embossed-bound-brown.webp",
      getFlag: (mod: string, key: string) =>
        mod === MODULE_ID && key === KNOWLEDGE_REVOLT_TEMPLATE_FLAG,
    };
    const existingMacro = {
      id: "macro-1",
      name: UI_TEXT.macroName,
      getFlag: (mod: string, key: string) =>
        mod === MODULE_ID && key === KNOWLEDGE_REVOLT_MACRO_FLAG,
    };

    const embeddedItems: any[] = [];
    const sceneTokens: any[] = [
      { id: "tok-creator", x: 100, y: 100, width: 1, height: 1, disposition: 1, actor: creatorActor },
    ];

    const mockScene: any = {
      id: "scene-1",
      grid: { size: 100, distance: 5 },
      tokens: {
        contents: sceneTokens,
        get: (id: string) => sceneTokens.find((t) => t.id === id) ?? null,
      },
      createEmbeddedDocuments: vi.fn(async (_type: string, docs: any[]) => {
        const created = docs.map((d) => {
          const tokenDoc: any = {
            ...d,
            id: "tok-kr-sheet",
            parent: mockScene,
            getFlag: (mod: string, key: string) => d.flags?.[mod]?.[key],
            actor: {
              id: "synth-kr-sheet",
              statuses: new Set(["grappled"]),
              items: { contents: embeddedItems },
              update: vi.fn().mockResolvedValue({}),
              deleteEmbeddedDocuments: vi.fn(),
              createEmbeddedDocuments: vi.fn(async (_t: string, items: any[]) => {
                for (const item of items) {
                  embeddedItems.push({
                    ...item,
                    actor: tokenDoc.actor,
                    getFlag: (mod: string, key: string) => item.flags?.[mod]?.[key],
                  });
                }
                return embeddedItems;
              }),
            },
          };
          tokenDoc.actor.token = tokenDoc;
          sceneTokens.push(tokenDoc);
          return tokenDoc;
        });
        return created;
      }),
      deleteEmbeddedDocuments: vi.fn().mockResolvedValue(["tok-kr-sheet"]),
    };

    const chatCalls: any[] = [];
    (globalThis as any).ChatMessage = {
      create: vi.fn(async (payload: any) => {
        chatCalls.push(payload);
        return payload;
      }),
      getWhisperRecipients: vi.fn(() => [{ id: "gm-1" }]),
    };
    (globalThis as any).ui = { notifications: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } };
    (globalThis as any).foundry = { utils: { randomID: () => "kr-sheet-001" } };
    (globalThis as any).canvas = { scene: mockScene, grid: { size: 100, distance: 5 }, tokens: { controlled: [] } };
    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true, targets: new Set() },
      users: { activeGM: { id: "gm-1", isGM: true }, contents: [{ id: "gm-1", isGM: true }] },
      modules: { get: () => ({ active: false }) },
      settings: { get: () => "publicroll" },
      actors: {
        contents: [creatorActor, templateActor],
        get: (id: string) => (id === "creator-1" ? creatorActor : null),
      },
      macros: { contents: [existingMacro] },
      scenes: { contents: [mockScene], get: () => mockScene },
    };

    await summonKnowledgeRevolt({ creatorToken: sceneTokens[0], scene: mockScene, interactive: false });

    // 1. Summon card is whispered strictly to GMs
    expect(chatCalls.length).toBeGreaterThanOrEqual(1);
    expect(chatCalls[0].content).toContain("et-knowledge-revolt-card");
    expect(chatCalls[0].whisper).toEqual([{ id: "gm-1" }]);

    // 2. All 3 control items exist on the creature sheet and are recognized
    const challengeItem = embeddedItems.find(
      (i) => getKnowledgeRevoltControlAction(i) === "mental-challenge"
    );
    const studyItem = embeddedItems.find(
      (i) => getKnowledgeRevoltControlAction(i) === "study-grappled"
    );
    const dismissItem = embeddedItems.find((i) => getKnowledgeRevoltControlAction(i) === "dismiss");
    expect(challengeItem).toBeDefined();
    expect(studyItem).toBeDefined();
    expect(dismissItem).toBeDefined();

    // 3. Clicking Mental Challenge on sheet triggers INT check
    expect(await executeKnowledgeRevoltControlItem(challengeItem)).toBe(true);
    expect(creatorActor.rollAbilityCheck).toHaveBeenCalledTimes(1);

    // 4. Clicking Study Grappled on sheet triggers Investigation check for the grappler
    const allyToken = {
      id: "tok-ally",
      disposition: 1,
      actor: {
        id: "ally-1",
        uuid: "Actor.ally-1",
        name: "Bram",
        isOwner: true,
        hasPlayerOwner: true,
        rollSkill: vi.fn().mockResolvedValue([{ total: 18 }]),
      },
    };
    expect(await executeKnowledgeRevoltControlItem(studyItem, allyToken)).toBe(true);
    expect(allyToken.actor.rollSkill).toHaveBeenCalledTimes(1);

    // 5. Clicking Dismiss on sheet dismisses the construct and cleans up creator effects
    expect(await executeKnowledgeRevoltControlItem(dismissItem)).toBe(true);
    expect(mockScene.deleteEmbeddedDocuments).toHaveBeenCalledWith("Token", ["tok-kr-sheet"]);
    expect(creatorEffects.contents).toHaveLength(0);
  });
});
