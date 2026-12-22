import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  resolveConfiguredRollEngine,
  mapFoundryRollModeToMonks,
  buildMonksContestedPayload,
  buildEpicRollsContestedPayload,
  buildMonksSingleCheckPayload,
  buildEpicRollsSingleCheckPayload,
  extractMonksContestedTotals,
  extractEpicRollsContestedTotals,
  extractMonksSingleTotal,
  extractEpicRollsSingleTotal,
  extractSkillRollTotal,
  requestContestedSkillRoll,
  requestGroupCheckRoll,
  requestSingleCheckRoll,
  requestSingleCheck,
  attachRollDispatcherSocketListener,
  attachRollDispatcherHooks,
  registerAbilityOverride,
  clearAbilityOverride,
  groupParticipantsByCheck,
  buildMonksGroupPayload,
  buildEpicRollsGroupPayload,
  extractMonksGroupResults,
  isBlindOrPrivateRollMode,
  resetRollDispatcherState,
  SOCKET_ACTION_MTB_CONTESTED_REQUEST,
  SOCKET_ACTION_MTB_CONTESTED_RESULT,
  SOCKET_ACTION_MTB_GROUP_REQUEST,
  SOCKET_ACTION_MTB_GROUP_RESULT,
  SOCKET_ACTION_MTB_SINGLE_REQUEST,
  SOCKET_ACTION_MTB_SINGLE_RESULT,
  type ContestedSkillRequest,
  type SingleCheckRequest,
} from "../src/features/roll-dispatcher";
import { determineContestWinner } from "../src/features/combat-maneuvers";
import { MODULE_ID } from "../src/constants";

function makeBaseRequest(overrides: Partial<ContestedSkillRequest> = {}): ContestedSkillRequest {
  return {
    attackerActorUuid: "Actor.att001",
    attackerTokenId: "TokenAtt01",
    attackerSkill: "ath",
    defenderActorUuid: "Actor.def001",
    defenderTokenId: "TokenDef01",
    defenderSkill: "acr",
    rollMode: "publicroll",
    flavor: "Manobra: Agarrar: Guerreiro vs Ladino",
    ...overrides,
  };
}

describe("RollDispatcher — Unified Midi-QoL Roll Routing", () => {
  const originalGame = (globalThis as any).game;
  const originalUi = (globalThis as any).ui;
  const originalFoundry = (globalThis as any).foundry;

  beforeEach(() => {
    resetRollDispatcherState();
  });

  afterEach(() => {
    (globalThis as any).game = originalGame;
    (globalThis as any).ui = originalUi;
    (globalThis as any).foundry = originalFoundry;
    vi.restoreAllMocks();
  });

  it("AC-031: Resolves roll engine from Midi-QoL playerRollSaves and module availability @spec:AC-031", () => {
    expect(
      resolveConfiguredRollEngine(
        { playerRollSaves: "mtb" },
        { midiActive: true, mtbAvailable: true, rerAvailable: true }
      )
    ).toEqual({ configured: "mtb", active: "mtb", fallbackUsed: false });

    expect(
      resolveConfiguredRollEngine(
        { playerRollSaves: "rer" },
        { midiActive: true, mtbAvailable: true, rerAvailable: true }
      )
    ).toEqual({ configured: "rer", active: "rer", fallbackUsed: false });

    // Missing MTB falls back to native while preserving configured metadata
    expect(
      resolveConfiguredRollEngine(
        { playerRollSaves: "mtb" },
        { midiActive: true, mtbAvailable: false, rerAvailable: true }
      )
    ).toEqual({ configured: "mtb", active: "native", fallbackUsed: true });

    // Missing Epic Rolls falls back to native
    expect(
      resolveConfiguredRollEngine(
        { playerRollSaves: "rer" },
        { midiActive: true, mtbAvailable: true, rerAvailable: false }
      )
    ).toEqual({ configured: "rer", active: "native", fallbackUsed: true });

    // Chat / none / inactive Midi-QoL uses native without flagging an unexpected fallback
    expect(
      resolveConfiguredRollEngine(
        { playerRollSaves: "chat" },
        { midiActive: true, mtbAvailable: true, rerAvailable: true }
      )
    ).toEqual({ configured: "native", active: "native", fallbackUsed: false });

    expect(
      resolveConfiguredRollEngine(
        { playerRollSaves: "mtb" },
        { midiActive: false, mtbAvailable: true, rerAvailable: true }
      )
    ).toEqual({ configured: "native", active: "native", fallbackUsed: false });
  });

  it("AC-032: Builds Monk's Token Bar contested payload, maps visibility modes, and extracts totals @spec:AC-032", () => {
    expect(mapFoundryRollModeToMonks("publicroll")).toBe("roll");
    expect(mapFoundryRollModeToMonks("gmroll")).toBe("gmroll");
    expect(mapFoundryRollModeToMonks("blindroll")).toBe("blindroll");
    expect(mapFoundryRollModeToMonks("selfroll")).toBe("selfroll");
    expect(mapFoundryRollModeToMonks(undefined)).toBe("roll");

    const req = makeBaseRequest({
      attackerAdvantage: true,
      defenderDisadvantage: true,
      rollMode: "blindroll",
    });

    const payload = buildMonksContestedPayload(req);
    expect(payload.request0).toEqual({
      token: "TokenAtt01",
      request: "skill:ath",
      advantage: true,
      disadvantage: false,
    });
    expect(payload.request1).toEqual({
      token: "TokenDef01",
      request: "skill:acr",
      advantage: false,
      disadvantage: true,
    });
    expect(payload.options).toEqual({
      silent: true,
      fastForward: false,
      rollMode: "blindroll",
      flavor: req.flavor,
    });

    // Extracts by matching token ID or UUID suffix, including tie preservation
    const totals = extractMonksContestedTotals(
      [
        { id: "TokenDef01", uuid: "Scene.1.Token.TokenDef01", roll: { total: 16 } },
        { id: "other", uuid: "Scene.1.Token.TokenAtt01", roll: { total: 16 } },
      ],
      "TokenAtt01",
      "TokenDef01"
    );
    expect(totals).toEqual({ attackerTotal: 16, defenderTotal: 16 });
    expect(determineContestWinner(totals!.attackerTotal, totals!.defenderTotal)).toBe("defender");
  });

  it("AC-033: Dispatches contested roll via Monk's Token Bar directly as GM and via socket relay as Player @spec:AC-033", async () => {
    const requestContestedRollMock = vi.fn((_r0, _r1, opts) => {
      opts.callback({
        tokenresults: [
          { id: "TokenAtt01", roll: { total: 19 } },
          { id: "TokenDef01", roll: { total: 14 } },
        ],
      });
      return Promise.resolve({ id: "ChatMsg1" });
    });

    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true },
      users: { activeGM: { id: "gm-1", isGM: true, active: true } },
      modules: { get: (id: string) => (id === "midi-qol" ? { active: true } : null) },
      settings: { get: () => ({ playerRollSaves: "mtb" }) },
      MonksTokenBar: { requestContestedRoll: requestContestedRollMock },
    };
    (globalThis as any).ui = { notifications: { warn: vi.fn() } };

    const req = makeBaseRequest();
    const attacker = { rollSkill: vi.fn() };
    const defender = { rollSkill: vi.fn() };

    // 1. Direct GM path
    const gmOutcome = await requestContestedSkillRoll(req, { attacker, defender });
    expect(gmOutcome).toEqual({ attackerTotal: 19, defenderTotal: 14, engine: "mtb" });
    expect(requestContestedRollMock).toHaveBeenCalledTimes(1);
    expect(requestContestedRollMock.mock.calls[0][2]).toMatchObject({
      silent: true,
      fastForward: false,
      rollMode: "roll",
    });
    expect(attacker.rollSkill).not.toHaveBeenCalled();

    // 2. Non-GM Player socket relay path -> active GM handles MTB -> socket returns result
    const listeners: Array<(data: any) => Promise<void>> = [];
    const gmUser = { id: "gm-1", isGM: true, active: true };
    const playerUser = { id: "player-1", isGM: false, active: true };

    const mockSocket = {
      on: (_channel: string, cb: (data: any) => Promise<void>) => {
        listeners.push(cb);
      },
      emit: vi.fn((_channel: string, payload: any) => {
        if (payload.action === SOCKET_ACTION_MTB_CONTESTED_REQUEST) {
          // Simulate GM client receiving request and emitting response
          (globalThis as any).game.user = gmUser;
          Promise.all(listeners.map((fn) => fn(payload))).then(() => {
            (globalThis as any).game.user = playerUser;
          });
        } else if (payload.action === SOCKET_ACTION_MTB_CONTESTED_RESULT) {
          (globalThis as any).game.user = playerUser;
          for (const fn of listeners) {
            void fn(payload);
          }
        }
      }),
    };

    (globalThis as any).foundry = { utils: { randomID: () => "req-socket-123" } };
    (globalThis as any).game = {
      user: playerUser,
      users: { activeGM: gmUser },
      modules: { get: (id: string) => (id === "midi-qol" ? { active: true } : null) },
      settings: { get: () => ({ playerRollSaves: "mtb" }) },
      MonksTokenBar: { requestContestedRoll: requestContestedRollMock },
      socket: mockSocket,
    };

    attachRollDispatcherSocketListener(true);
    const playerOutcome = await requestContestedSkillRoll(req, { attacker, defender });

    expect(mockSocket.emit).toHaveBeenCalledWith(
      `module.${MODULE_ID}`,
      expect.objectContaining({
        action: SOCKET_ACTION_MTB_CONTESTED_REQUEST,
        requestId: "req-socket-123",
      })
    );
    expect(playerOutcome).toEqual({ attackerTotal: 19, defenderTotal: 14, engine: "mtb" });

    // 3. Fallback to native when player starts MTB roll without any active GM
    (globalThis as any).game.users = { activeGM: null, find: () => null };
    const nativeAttacker = { rollSkill: vi.fn().mockResolvedValue({ total: 15 }) };
    const nativeDefender = { rollSkill: vi.fn().mockResolvedValue({ total: 12 }) };
    const fallbackOutcome = await requestContestedSkillRoll(req, {
      attacker: nativeAttacker,
      defender: nativeDefender,
    });
    expect(fallbackOutcome).toEqual({ attackerTotal: 15, defenderTotal: 12, engine: "native" });
    expect((globalThis as any).ui.notifications.warn).toHaveBeenCalled();
  });

  it("AC-034: Executes via Epic Rolls 5e when Midi-QoL is set to 'rer', handling cancel and fallback @spec:AC-034", async () => {
    const req = makeBaseRequest({ rollMode: "gmroll" });
    const epicPayload = buildEpicRollsContestedPayload(req);
    expect(epicPayload.options.blindRoll).toBe(true);
    expect(epicPayload.type).toBe("skill.ath");
    expect(epicPayload.contest).toBe("skill.acr");

    const epicRequestRoll = vi.fn().mockResolvedValue({
      cancelled: false,
      results: [
        { actor: { uuid: "Actor.att001" }, value: 18 },
        { actor: { uuid: "Actor.def001" }, roll: { total: 11 } },
      ],
    });

    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true },
      modules: { get: (id: string) => (id === "midi-qol" ? { active: true } : null) },
      settings: { get: () => ({ playerRollSaves: "rer" }) },
    };
    (globalThis as any).ui = {
      notifications: { warn: vi.fn() },
      EpicRolls5e: { requestRoll: epicRequestRoll },
    };

    const attacker = { rollSkill: vi.fn().mockResolvedValue({ total: 14 }) };
    const defender = { rollSkill: vi.fn().mockResolvedValue({ total: 10 }) };

    const successOutcome = await requestContestedSkillRoll(req, { attacker, defender });
    expect(successOutcome).toEqual({ attackerTotal: 18, defenderTotal: 11, engine: "rer" });
    expect(extractEpicRollsContestedTotals(epicRequestRoll.mock.results[0].value, "a", "b")).toBeNull();

    // Cancelled path returns cancelled: true cleanly
    epicRequestRoll.mockResolvedValueOnce({ cancelled: true, results: [] });
    const cancelledOutcome = await requestContestedSkillRoll(req, { attacker, defender });
    expect(cancelledOutcome.cancelled).toBe(true);
    expect(cancelledOutcome.engine).toBe("rer");

    // Error path falls back to native rollSkill
    epicRequestRoll.mockRejectedValueOnce(new Error("Epic Rolls UI crashed"));
    const errorFallback = await requestContestedSkillRoll(req, { attacker, defender });
    expect(errorFallback).toEqual({ attackerTotal: 14, defenderTotal: 10, engine: "native" });
    expect((globalThis as any).ui.notifications.warn).toHaveBeenCalled();
  });

  it("AC-035: Executes native D&D 5e actor.rollSkill supporting Roll or Roll[] return and defender-wins-tie @spec:AC-035", async () => {
    expect(extractSkillRollTotal([{ total: 17 }])).toBe(17);
    expect(extractSkillRollTotal({ total: 12 })).toBe(12);

    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true },
      modules: { get: () => ({ active: false }) },
      settings: { get: () => ({ playerRollSaves: "chat" }) },
    };
    (globalThis as any).ui = { notifications: { warn: vi.fn() } };

    const attacker = { rollSkill: vi.fn().mockResolvedValue([{ total: 13 }]) };
    const defender = { rollSkill: vi.fn().mockResolvedValue({ total: 13 }) };

    const outcome = await requestContestedSkillRoll(makeBaseRequest({ rollMode: "blindroll" }), {
      attacker,
      defender,
    });

    expect(outcome).toEqual({ attackerTotal: 13, defenderTotal: 13, engine: "native" });
    expect(attacker.rollSkill).toHaveBeenCalledWith(
      expect.objectContaining({ skill: "ath" }),
      { configure: false },
      { rollMode: "blindroll" }
    );
    expect(defender.rollSkill).toHaveBeenCalledWith(
      expect.objectContaining({ skill: "acr" }),
      { configure: false },
      { rollMode: "blindroll" }
    );
    expect(determineContestWinner(outcome.attackerTotal, outcome.defenderTotal)).toBe("defender");
  });

  it("AC-036: Delegates combat-maneuvers contested rolls exclusively to roll-dispatcher @spec:AC-036", () => {
    const adapterPath = path.resolve(__dirname, "../src/features/combat-maneuvers/adapter.ts");
    const content = fs.readFileSync(adapterPath, "utf-8");

    expect(content).toContain("requestContestedSkillRoll");
    expect(content).not.toMatch(/\b(EpicRolls5e|MonksTokenBar)\b/);
  });

  it("AC-052: Dispatches group/single checks across MTB, Epic Rolls, and native with alternate ability hook interception @spec:AC-052", async () => {
    const hooksRegistry: Record<string, Array<(...args: any[]) => void>> = {};
    (globalThis as any).Hooks = {
      on: (name: string, fn: (...args: any[]) => void) => {
        hooksRegistry[name] ??= [];
        hooksRegistry[name].push(fn);
      },
      once: vi.fn(),
    };

    attachRollDispatcherHooks(true);
    registerAbilityOverride("Actor.a1", "str");

    const preRollConfig = {
      subject: { uuid: "Actor.a1" },
      skill: "sur",
      ability: "wis",
    };
    for (const fn of hooksRegistry["dnd5e.preRollSkill"] ?? []) {
      fn(preRollConfig);
    }
    expect(preRollConfig.ability).toBe("str");

    clearAbilityOverride("Actor.a1");

    // Batching heterogeneous checks
    const batches = groupParticipantsByCheck([
      { actorUuid: "Actor.a1", tokenId: "t1", rollType: "skill", key: "sur", abilityOverride: "str" },
      { actorUuid: "Actor.a2", tokenId: "t2", rollType: "skill", key: "sur", abilityOverride: "wis" },
      { actorUuid: "Actor.a3", tokenId: "t3", rollType: "ability", key: "wis" },
    ]);
    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(2);
    expect(batches[1]).toHaveLength(1);

    // 1. Monk's Token Bar group check (GM)
    const mtbReqPayload = buildMonksGroupPayload(batches[0], {
      participants: batches[0],
      dc: 10,
      showDc: true,
      rollMode: "publicroll",
      flavor: "Montagem",
    });
    expect(mtbReqPayload.options.request).toBe("skill:sur");
    expect(mtbReqPayload.options.dc).toBe(10);

    const requestRollMock = vi.fn((tokens, opts) => {
      opts.callback({
        tokenresults: [
          { id: "t1", roll: { total: 14 } },
          { id: "t2", roll: { total: 8 } },
        ],
      });
      return Promise.resolve({ id: "msg-mtb" });
    });

    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true },
      users: { activeGM: { id: "gm-1", isGM: true, active: true } },
      modules: { get: (id: string) => (id === "midi-qol" ? { active: true } : null) },
      settings: { get: () => ({ playerRollSaves: "mtb" }) },
      MonksTokenBar: { requestRoll: requestRollMock, requestContestedRoll: vi.fn() },
      socket: { emit: vi.fn(), on: vi.fn() },
    };

    const mtbOutcome = await requestGroupCheckRoll({
      participants: batches[0],
      dc: 10,
      showDc: true,
      rollMode: "publicroll",
    });
    expect(mtbOutcome.engine).toBe("mtb");
    expect(mtbOutcome.results).toEqual([
      { actorUuid: "Actor.a1", tokenId: "t1", total: 14, passed: true },
      { actorUuid: "Actor.a2", tokenId: "t2", total: 8, passed: false },
    ]);

    // 2. Epic Rolls group check
    const epicGroupPayload = buildEpicRollsGroupPayload(batches[1], {
      participants: batches[1],
      dc: 10,
      showDc: false,
      rollMode: "blindroll",
    });
    expect(epicGroupPayload.type).toBe("check.wis");
    expect(epicGroupPayload.options.blindRoll).toBe(true);

    (globalThis as any).game.settings = { get: () => ({ playerRollSaves: "rer" }) };
    (globalThis as any).ui = {
      notifications: { warn: vi.fn() },
      EpicRolls5e: {
        requestRoll: vi.fn().mockResolvedValue({
          cancelled: false,
          results: [{ actor: { uuid: "Actor.a3" }, value: 16 }],
        }),
      },
    };
    const rerOutcome = await requestSingleCheckRoll(batches[1][0], {
      dc: 10,
      rollMode: "publicroll",
    });
    expect(rerOutcome.engine).toBe("rer");
    expect(rerOutcome.result).toEqual({
      actorUuid: "Actor.a3",
      tokenId: "t3",
      total: 16,
      passed: true,
    });

    // 3. Native fallback with abilityOverride and tool checks
    (globalThis as any).game.settings = { get: () => ({ playerRollSaves: "chat" }) };
    const nativeActor = {
      rollSkill: vi.fn().mockResolvedValue([{ total: 15 }]),
    };
    const nativeOutcome = await requestGroupCheckRoll(
      {
        participants: [batches[0][0]],
        dc: 12,
        rollMode: "publicroll",
      },
      { "Actor.a1": nativeActor }
    );
    expect(nativeOutcome.engine).toBe("native");
    expect(nativeActor.rollSkill).toHaveBeenCalledWith(
      expect.objectContaining({ skill: "sur", ability: "str" }),
      { configure: false },
      { rollMode: "publicroll" }
    );

    // 4. Private selfroll group check + distinguishing duplicate actor UUIDs by tokenId
    expect(isBlindOrPrivateRollMode("selfroll")).toBe(true);
    const enemyBatch = [
      { actorUuid: "Actor.goblin", tokenId: "tok-g1", rollType: "skill" as const, key: "ste" },
      { actorUuid: "Actor.goblin", tokenId: "tok-g2", rollType: "skill" as const, key: "ste" },
      { actorUuid: "Actor.goblin", tokenId: "tok-g3", rollType: "skill" as const, key: "ste" },
    ];
    const selfPayload = buildMonksGroupPayload(enemyBatch, {
      participants: enemyBatch,
      rollMode: "selfroll",
      fastForward: true,
      flavor: "Stealth do Grupo (3 inimigos)",
    });
    expect(selfPayload.options.rollMode).toBe("selfroll");
    expect(selfPayload.options.fastForward).toBe(true);

    const extractedGroup = extractMonksGroupResults(
      [
        { id: "tok-g1", actor: { id: "goblin", uuid: "Actor.goblin" }, roll: { total: 14 } },
        { id: "tok-g2", actor: { id: "goblin", uuid: "Actor.goblin" }, roll: { total: 7 } },
        { id: "tok-g3", actor: { id: "goblin", uuid: "Actor.goblin" }, roll: { total: 19 } },
      ],
      enemyBatch
    );
    expect(extractedGroup?.map((r) => `${r.tokenId}:${r.total}`)).toEqual([
      "tok-g1:14",
      "tok-g2:7",
      "tok-g3:19",
    ]);
  });

  it("AC-043: Dispatches single ability/skill checks through mtb, rer, and native engines @spec:AC-043", async () => {
    const singleReq: SingleCheckRequest = {
      actorUuid: "Actor.creator001",
      tokenId: "tok-creator001",
      kind: "ability",
      key: "int",
      dc: 16,
      disadvantage: true,
      rollMode: "publicroll",
      flavor: "Desafio Mental",
    };

    const mtbPayload = buildMonksSingleCheckPayload(singleReq);
    expect(mtbPayload.tokens).toEqual([
      { id: "tok-creator001", advantage: false, disadvantage: true },
    ]);
    expect(mtbPayload.options).toEqual(
      expect.objectContaining({
        request: [{ type: "ability", key: "int" }],
        dc: 16,
        showdc: true,
        silent: true,
        fastForward: false,
        rollMode: "roll",
      })
    );
    expect(
      extractMonksSingleTotal([{ id: "tok-creator001", roll: { total: 17 } }], "tok-creator001")
    ).toBe(17);

    const rerPayload = buildEpicRollsSingleCheckPayload(singleReq);
    expect(rerPayload.type).toBe("ability.int");
    expect(rerPayload.options.DC).toBe(16);
    expect(rerPayload.options.showDC).toBe(true);
    expect(
      extractEpicRollsSingleTotal(
        [{ actor: { uuid: "Actor.creator001" }, value: 19 }],
        "Actor.creator001"
      )
    ).toBe(19);

    // 1. Direct GM path via Monk's Token Bar
    const requestRollMock = vi.fn().mockImplementation((_tokens, opts) => {
      opts.callback({ tokenresults: [{ id: "tok-creator001", roll: { total: 18 } }] });
      return Promise.resolve({ id: "msg-mtb-single" });
    });
    (globalThis as any).game = {
      user: { id: "gm-1", isGM: true },
      users: { activeGM: { id: "gm-1", isGM: true } },
      modules: { get: (id: string) => (id === "midi-qol" ? { active: true } : null) },
      settings: { get: () => ({ playerRollSaves: "mtb" }) },
      MonksTokenBar: { requestRoll: requestRollMock },
    };
    (globalThis as any).ui = { notifications: { warn: vi.fn() } };

    const mockActor = {
      rollAbilityCheck: vi.fn().mockResolvedValue([{ total: 14 }]),
      rollSkill: vi.fn().mockResolvedValue([{ total: 15 }]),
    };

    const mtbOutcome = await requestSingleCheck(singleReq, mockActor);
    expect(mtbOutcome).toEqual({ total: 18, engine: "mtb" });

    // 2. Player -> GM socket relay for MTB single check
    const socketListeners: Array<(payload: any) => Promise<void> | void> = [];
    const gmUser = { id: "gm-1", isGM: true, active: true };
    const playerUser = { id: "player-1", isGM: false, active: true };
    const mockSocket = {
      on: vi.fn((_event: string, cb: any) => socketListeners.push(cb)),
      emit: vi.fn((_event: string, payload: any) => {
        if (payload.action === SOCKET_ACTION_MTB_SINGLE_REQUEST) {
          const prevUser = (globalThis as any).game.user;
          (globalThis as any).game.user = gmUser;
          Promise.all(socketListeners.map((fn) => fn(payload))).finally(() => {
            (globalThis as any).game.user = prevUser;
          });
        } else if (payload.action === SOCKET_ACTION_MTB_SINGLE_RESULT) {
          for (const fn of socketListeners) fn(payload);
        }
      }),
    };
    (globalThis as any).foundry = { utils: { randomID: () => "single-req-01" } };
    (globalThis as any).game.user = playerUser;
    (globalThis as any).game.socket = mockSocket;
    attachRollDispatcherSocketListener(true);

    const socketOutcome = await requestSingleCheck(singleReq, mockActor);
    expect(socketOutcome).toEqual({ total: 18, engine: "mtb" });

    // 3. Epic Rolls 5e path (including cancel)
    const epicRequestRoll = vi.fn().mockResolvedValueOnce({
      cancelled: false,
      results: [{ actor: { uuid: "Actor.creator001" }, value: 21 }],
    });
    (globalThis as any).game.user = gmUser;
    (globalThis as any).game.settings = { get: () => ({ playerRollSaves: "rer" }) };
    (globalThis as any).ui = {
      notifications: { warn: vi.fn() },
      EpicRolls5e: { requestRoll: epicRequestRoll },
    };

    const rerOutcome = await requestSingleCheck(singleReq, mockActor);
    expect(rerOutcome).toEqual({ total: 21, engine: "rer" });

    epicRequestRoll.mockResolvedValueOnce({ cancelled: true, results: [] });
    const cancelled = await requestSingleCheck(singleReq, mockActor);
    expect(cancelled).toEqual({ total: 0, engine: "rer", cancelled: true });

    // 4. Native fallback for ability & skill
    (globalThis as any).game.modules = { get: () => ({ active: false }) };
    const nativeAbility = await requestSingleCheck(singleReq, mockActor);
    expect(nativeAbility).toEqual({ total: 14, engine: "native" });

    const nativeSkill = await requestSingleCheck(
      { ...singleReq, kind: "skill", key: "inv" },
      mockActor
    );
    expect(nativeSkill).toEqual({ total: 15, engine: "native" });
  });
});
