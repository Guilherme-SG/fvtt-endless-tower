import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  getSizeRank,
  validateManeuverPrerequisites,
  determineContestWinner,
  getDisarmModifiers,
  calculatePushVector,
  isDefensePromptRecipient,
  resolveDefensePromptRecipientIds,
  type CreatureInfo,
} from '../src/features/combat-maneuvers/rules';
import {
  requestDefenseSkill,
  attachManeuverSocketListener,
  resetManeuverSocketState,
  registerCombatManeuvers,
  SOCKET_ACTION_DEFENSE_PROMPT,
  SOCKET_ACTION_DEFENSE_RESPONSE,
} from '../src/features/combat-maneuvers';

// ---------------------------------------------------------------------------
// Proof for P-003: rules.ts must not reference Foundry globals
// ---------------------------------------------------------------------------
describe('P-003 — Foundry decoupling', () => {
  it('combat-maneuvers/rules.ts contains no references to game, canvas, Hooks, ui, or ChatMessage', async () => {
    const fs = await import('node:fs/promises');
    const rawSrc = await fs.readFile(new URL('../src/features/combat-maneuvers/rules.ts', import.meta.url), 'utf-8');

    const codeOnly = rawSrc
      .split('\n')
      .filter(line => !/^\s*(\/\/|\/\*|\*)/.test(line))
      .join('\n');

    const forbidden: Array<[RegExp, string]> = [
      [/\bgame\s*[.[(]/, 'game (property/method access)'],
      [/\bcanvas\s*[.[(]/, 'canvas (property/method access)'],
      [/\bHooks\s*[.[(]/, 'Hooks (property/method access)'],
      [/\bui\s*[.[(]/, 'ui (property/method access)'],
      [/\bChatMessage\s*[.[(]/, 'ChatMessage (property/method access)'],
    ];

    for (const [pattern, label] of forbidden) {
      expect(codeOnly, `Forbidden pattern found: ${label}`).not.toMatch(pattern);
    }
  });
});

// ---------------------------------------------------------------------------
// getSizeRank
// ---------------------------------------------------------------------------
describe('getSizeRank', () => {
  it('mapeia todos os tamanhos corretamente', () => {
    expect(getSizeRank('tiny')).toBe(0);
    expect(getSizeRank('small')).toBe(1);
    expect(getSizeRank('medium')).toBe(2);
    expect(getSizeRank('large')).toBe(3);
    expect(getSizeRank('huge')).toBe(4);
    expect(getSizeRank('gargantuan')).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// validateManeuverPrerequisites
// ---------------------------------------------------------------------------
describe('validateManeuverPrerequisites', () => {
  const mediumAttacker: CreatureInfo = {
    size: 'medium',
    bounds: { x: 0, y: 0, width: 1, height: 1 },
  };
  const mediumTarget: CreatureInfo = {
    size: 'medium',
    bounds: { x: 100, y: 0, width: 1, height: 1 },
  };
  const hugeTarget: CreatureInfo = {
    size: 'huge',
    bounds: { x: 100, y: 0, width: 3, height: 3 },
  };
  const largeTarget: CreatureInfo = {
    size: 'large',
    bounds: { x: 100, y: 0, width: 2, height: 2 },
  };

  it('@spec:AC-022 — válido a 5 pés com mesmo tamanho (grapple)', () => {
    const result = validateManeuverPrerequisites(mediumAttacker, mediumTarget, 'grapple', 5);
    expect(result.valid).toBe(true);
    expect(result.reason).toBeUndefined();
  });

  it('@spec:AC-022 — falha se alvo estiver a 10 pés', () => {
    const result = validateManeuverPrerequisites(mediumAttacker, mediumTarget, 'shove', 10);
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/10 pés/);
  });

  it('@spec:AC-022 — falha se alvo estiver a 15 pés (disarm)', () => {
    const result = validateManeuverPrerequisites(mediumAttacker, mediumTarget, 'disarm', 15);
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/15 pés/);
  });

  it('@spec:AC-023 — falha: Huge vs Medium no grapple (diferença > 1 categoria)', () => {
    const result = validateManeuverPrerequisites(mediumAttacker, hugeTarget, 'grapple', 5);
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/Agarrar/);
  });

  it('@spec:AC-023 — falha: Huge vs Medium no shove (diferença > 1 categoria)', () => {
    const result = validateManeuverPrerequisites(mediumAttacker, hugeTarget, 'shove', 5);
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/Empurrar/);
  });

  it('@spec:AC-023 — válido: Large vs Medium no grapple (diferença = 1 categoria)', () => {
    const result = validateManeuverPrerequisites(mediumAttacker, largeTarget, 'grapple', 5);
    expect(result.valid).toBe(true);
  });

  it('@spec:AC-023 — Huge vs Medium no disarm é válido (sem restrição de tamanho)', () => {
    const result = validateManeuverPrerequisites(mediumAttacker, hugeTarget, 'disarm', 5);
    expect(result.valid).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// determineContestWinner
// ---------------------------------------------------------------------------
describe('determineContestWinner', () => {
  it('@spec:AC-026 — empate favorece o defensor (15 vs 15)', () => {
    expect(determineContestWinner(15, 15)).toBe('defender');
  });

  it('@spec:AC-026 — atacante vence com total maior (16 vs 15)', () => {
    expect(determineContestWinner(16, 15)).toBe('attacker');
  });

  it('@spec:AC-026 — defensor vence com total maior (10 vs 20)', () => {
    expect(determineContestWinner(10, 20)).toBe('defender');
  });

  it('@spec:AC-026 — atacante vence por 1 ponto (21 vs 20)', () => {
    expect(determineContestWinner(21, 20)).toBe('attacker');
  });
});

// ---------------------------------------------------------------------------
// getDisarmModifiers
// ---------------------------------------------------------------------------
describe('getDisarmModifiers', () => {
  it('arma de duas mãos concede desvantagem ao atacante', () => {
    const result = getDisarmModifiers('medium', 'medium', true);
    expect(result.disadvantage).toBe(true);
    expect(result.advantage).toBe(false);
  });

  it('atacante Large vs defensor Medium concede vantagem', () => {
    const result = getDisarmModifiers('large', 'medium', false);
    expect(result.advantage).toBe(true);
    expect(result.disadvantage).toBe(false);
  });

  it('defensor Large vs atacante Medium concede desvantagem', () => {
    const result = getDisarmModifiers('medium', 'large', false);
    expect(result.advantage).toBe(false);
    expect(result.disadvantage).toBe(true);
  });

  it('mesmo tamanho, arma de uma mão: sem vantagem nem desvantagem', () => {
    const result = getDisarmModifiers('medium', 'medium', false);
    expect(result.advantage).toBe(false);
    expect(result.disadvantage).toBe(false);
  });

  it('atacante maior E arma de duas mãos: ambos podem ser verdadeiros (se anulam)', () => {
    const result = getDisarmModifiers('huge', 'medium', true);
    expect(result.advantage).toBe(true);
    expect(result.disadvantage).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// calculatePushVector
// ---------------------------------------------------------------------------
describe('calculatePushVector', () => {
  // gridSize=100, feetPerGrid=5 → push 5ft = 100px = 1 célula
  // Snap: Math.floor(raw / gridSize) * gridSize + gridSize/2

  it('@spec:AC-028 — empurrão para o Norte (atacante abaixo do alvo)', () => {
    // atk=(50,150), tgt=(50,50) → dir=(0,-1) → rawX=50, rawY=-50
    // snapX: floor(0.5)=0 → 50; snapY: floor(-0.5)=-1 → -100+50=-50
    const result = calculatePushVector({ x: 50, y: 150 }, { x: 50, y: 50 });
    expect(result.x).toBe(50);
    expect(result.y).toBe(-50);
  });

  it('@spec:AC-028 — empurrão para o Sul (atacante acima do alvo)', () => {
    // atk=(50,50), tgt=(50,150) → dir=(0,1) → rawX=50, rawY=250
    // snapX: floor(0.5)=0 → 50; snapY: floor(2.5)=2 → 200+50=250
    const result = calculatePushVector({ x: 50, y: 50 }, { x: 50, y: 150 });
    expect(result.x).toBe(50);
    expect(result.y).toBe(250);
  });

  it('@spec:AC-028 — empurrão para o Leste (atacante à esquerda)', () => {
    // atk=(50,50), tgt=(150,50) → dir=(1,0) → rawX=250, rawY=50
    // snapX: floor(2.5)=2 → 250; snapY: floor(0.5)=0 → 50
    const result = calculatePushVector({ x: 50, y: 50 }, { x: 150, y: 50 });
    expect(result.x).toBe(250);
    expect(result.y).toBe(50);
  });

  it('@spec:AC-028 — empurrão para o Oeste (atacante à direita)', () => {
    // atk=(150,50), tgt=(50,50) → dir=(-1,0) → rawX=-50, rawY=50
    // snapX: floor(-0.5)=-1 → -100+50=-50; snapY: floor(0.5)=0 → 50
    const result = calculatePushVector({ x: 150, y: 50 }, { x: 50, y: 50 });
    expect(result.x).toBe(-50);
    expect(result.y).toBe(50);
  });

  it('@spec:AC-028 — empurrão diagonal (NE): atacante SW do alvo', () => {
    // atk=(50,150), tgt=(150,50) → dir=(1,-1)
    // rawX=250, rawY=-50 → snapX: floor(2.5)=2 → 250; snapY: floor(-0.5)=-1 → -50
    const result = calculatePushVector({ x: 50, y: 150 }, { x: 150, y: 50 });
    expect(result.x).toBe(250);
    expect(result.y).toBe(-50);
  });

  it('@spec:AC-028 — empurrão diagonal (SW): atacante NE do alvo', () => {
    // atk=(250,50), tgt=(150,150) → dir=(-1,1)
    // rawX=50, rawY=250 → snapX: floor(0.5)=0 → 50; snapY: floor(2.5)=2 → 250
    const result = calculatePushVector({ x: 250, y: 50 }, { x: 150, y: 150 });
    expect(result.x).toBe(50);
    expect(result.y).toBe(250);
  });

  it('@spec:AC-028 — retorna posição snappada ao centro da célula', () => {
    // atk=(0,200), tgt=(0,100) → dir=(0,-1) → rawX=0, rawY=0
    // snapX: floor(0)=0 → 50; snapY: floor(0)=0 → 50
    const result = calculatePushVector({ x: 0, y: 200 }, { x: 0, y: 100 });
    expect(result.x).toBe(50);
    expect(result.y).toBe(50);
  });
});

// ---------------------------------------------------------------------------
// US-035 / AC-037 — Defense prompt broadcast to ALL active OWNERS and GMs
// ---------------------------------------------------------------------------
describe('US-035 — Defense prompt multi-recipient broadcast', () => {
  const originalGame = (globalThis as any).game;
  const originalCanvas = (globalThis as any).canvas;
  const originalHooks = (globalThis as any).Hooks;
  const originalDialog = (globalThis as any).Dialog;
  const originalFromUuid = (globalThis as any).fromUuid;

  afterEach(() => {
    resetManeuverSocketState();
    (globalThis as any).game = originalGame;
    (globalThis as any).canvas = originalCanvas;
    (globalThis as any).Hooks = originalHooks;
    (globalThis as any).Dialog = originalDialog;
    (globalThis as any).fromUuid = originalFromUuid;
    vi.restoreAllMocks();
  });

  it('AC-037: Broadcasts defense prompt simultaneously to all active OWNER players and GMs @spec:AC-037', async () => {
    // 0. Manifest must enable Foundry module socket channel
    const fs = await import('node:fs/promises');
    const manifestJson = JSON.parse(
      await fs.readFile(new URL('../module.json', import.meta.url), 'utf-8')
    );
    expect(manifestJson.socket).toBe(true);

    // 1. Pure permission resolution checks
    const users = [
      { id: 'gm-1', active: true, isGM: true },
      { id: 'gm-2', active: true, isGM: true },
      { id: 'player-owner', active: true, isGM: false },
      { id: 'player-observer', active: true, isGM: false },
      { id: 'player-inactive', active: false, isGM: false },
    ];
    const ownership = {
      'player-owner': 3,
      'player-observer': 2,
      'player-inactive': 3,
      default: 0,
    };

    expect(resolveDefensePromptRecipientIds(users, ownership)).toEqual([
      'gm-1',
      'gm-2',
      'player-owner',
    ]);
    expect(isDefensePromptRecipient({ id: 'anyone', active: true, isGM: false }, { default: 3 })).toBe(true);
    expect(isDefensePromptRecipient({ id: 'anyone', active: true, isGM: false }, { default: 1 })).toBe(false);

    // 2. GM attacks Player Owner's actor -> both GM and Player Owner open dialog;
    //    GM dismissing with 'X' leaves waiting open until Player clicks Acrobatics.
    const openedDialogs: Array<{ clientId: string; config: any; closeSpy: ReturnType<typeof vi.fn> }> = [];
    let currentClientId = 'gm-1';

    class MockDialog {
      config: any;
      closeSpy = vi.fn();
      constructor(config: any) {
        this.config = config;
      }
      render() {
        openedDialogs.push({ clientId: currentClientId, config: this.config, closeSpy: this.closeSpy });
      }
      close() {
        this.closeSpy();
      }
    }
    (globalThis as any).Dialog = MockDialog;

    const targetActor = {
      uuid: 'Actor.pc01',
      isOwner: true, // Always true on GM client in Foundry
      ownership,
      system: { skills: { ath: { total: 4 }, acr: { total: 2 } } },
    };
    const targetToken = { id: 'TokPc01', name: 'Heroi', actor: targetActor };

    const clientListeners: Array<{ user: any; handler: (payload: any) => Promise<void> }> = [];
    const gmUser = { id: 'gm-1', active: true, isGM: true };
    const playerOwnerUser = { id: 'player-owner', active: true, isGM: false };
    const activeUsersList = [gmUser, playerOwnerUser, { id: 'player-observer', active: true, isGM: false }];

    let dispatchChain = Promise.resolve();
    const flushSocket = async () => {
      await dispatchChain;
      await Promise.resolve();
    };
    const mockSocket = {
      on: (_ch: string, fn: (payload: any) => Promise<void>) => {
        clientListeners.push({ user: (globalThis as any).game.user, handler: fn });
      },
      emit: vi.fn((_ch: string, payload: any) => {
        const senderUser = (globalThis as any).game?.user;
        const senderClient = currentClientId;
        dispatchChain = dispatchChain.then(async () => {
          if (!(globalThis as any).game) return;
          for (const entry of clientListeners) {
            if (entry.user.id === senderUser?.id && payload.action === SOCKET_ACTION_DEFENSE_PROMPT) {
              continue;
            }
            (globalThis as any).game.user = entry.user;
            currentClientId = entry.user.id;
            void entry.handler(payload);
            // Allow resolveTargetActorFromSocketPayload microtasks to reach Dialog.render
            for (let i = 0; i < 6; i++) {
              await Promise.resolve();
            }
          }
          if ((globalThis as any).game) {
            (globalThis as any).game.user = senderUser;
          }
          currentClientId = senderClient;
        });
      }),
    };

    (globalThis as any).canvas = { tokens: { get: (id: string) => (id === 'TokPc01' ? targetToken : null) } };
    (globalThis as any).fromUuid = vi.fn().mockResolvedValue(targetActor);

    // Attach listener on remote player client first, then reset attached flag to attach on GM client
    (globalThis as any).game = {
      user: playerOwnerUser,
      users: activeUsersList,
      socket: mockSocket,
    };
    attachManeuverSocketListener(true);

    (globalThis as any).game.user = gmUser;
    attachManeuverSocketListener(true);

    let resolvedByGmInitiator: string | null = null;
    const gmPromptPromise = requestDefenseSkill('man-1', 'grapple', 'Goblin', targetToken).then((s) => {
      resolvedByGmInitiator = s;
      return s;
    });

    await flushSocket();

    // Both GM and Player Owner must have dialogs rendered
    expect(openedDialogs.some((d) => d.clientId === 'gm-1')).toBe(true);
    expect(openedDialogs.some((d) => d.clientId === 'player-owner')).toBe(true);

    // GM closes dialog with 'X' -> should NOT force fallback while Player Owner is deciding
    const gmDialog = openedDialogs.find((d) => d.clientId === 'gm-1')!;
    gmDialog.config.close();
    await flushSocket();
    expect(resolvedByGmInitiator).toBeNull();

    // Player Owner selects Acrobatics -> resolves 'acr' for GM initiator
    const playerDialog = openedDialogs.find((d) => d.clientId === 'player-owner')!;
    playerDialog.config.buttons.acrobatics.callback();
    expect(await gmPromptPromise).toBe('acr');
    await flushSocket();

    // 3. Player A attacks Player B's actor -> both Player B Owner and GM open dialog;
    //    GM choosing Athletics closes Player B's open dialog automatically.
    openedDialogs.length = 0;
    const playerAUser = { id: 'player-attacker', active: true, isGM: false };
    (globalThis as any).game.user = playerAUser;
    currentClientId = 'player-attacker';

    const targetActorNonOwnerView = {
      ...targetActor,
      isOwner: false,
    };
    const nonOwnerTargetToken = { id: 'TokPc01', name: 'Heroi', actor: targetActorNonOwnerView };

    const playerInitiatedPromise = requestDefenseSkill(
      'man-2',
      'shove',
      'Ladino',
      nonOwnerTargetToken
    );

    await flushSocket();
    expect(openedDialogs.some((d) => d.clientId === 'gm-1')).toBe(true);
    expect(openedDialogs.some((d) => d.clientId === 'player-owner')).toBe(true);

    const secondGmDialog = openedDialogs.find((d) => d.clientId === 'gm-1')!;
    const secondPlayerDialog = openedDialogs.find((d) => d.clientId === 'player-owner')!;

    // GM clicks Athletics
    (globalThis as any).game.user = gmUser;
    secondGmDialog.config.buttons.athletics.callback();

    expect(await playerInitiatedPromise).toBe('ath');
    await flushSocket();
    expect(mockSocket.emit).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        action: SOCKET_ACTION_DEFENSE_RESPONSE,
        maneuverId: 'man-2',
        chosenSkill: 'ath',
      })
    );
    expect(secondPlayerDialog.closeSpy).toHaveBeenCalled();

    // 4. Verify registerCombatManeuvers attaches socket listener inside 'ready' when socket was absent in 'init'
    resetManeuverSocketState();
    const readyCallbacks: Array<() => Promise<void>> = [];
    const hookRegistry = {
      once: vi.fn((hook: string, cb: () => Promise<void>) => {
        if (hook === 'ready') readyCallbacks.push(cb);
      }),
      on: vi.fn(),
    };
    (globalThis as any).Hooks = hookRegistry;
    (globalThis as any).game = {
      user: { id: 'gm-1', isGM: false },
      settings: { register: vi.fn() },
      socket: undefined,
    };

    registerCombatManeuvers();
    const lateSocketOn = vi.fn();
    (globalThis as any).game.socket = { on: lateSocketOn };
    for (const cb of readyCallbacks) {
      await cb();
    }
    expect(lateSocketOn).toHaveBeenCalledTimes(1);
  });
});
