/**
 * Pure calculation, statblock generation, placement, and lifecycle rules for Knowledge Revolt.
 * Strictly decoupled from Foundry runtime globals (P-003).
 */

import {
  CONSTRUCT_BASE_ABILITIES,
  CONSTRUCT_CONDITION_IMMUNITIES,
  CONSTRUCT_DAMAGE_IMMUNITIES,
  CONSTRUCT_SCALING,
  DEFAULT_ATTACK_ICON,
  DEFAULT_CHALLENGE_CONTROL_ICON,
  DEFAULT_DISMISS_CONTROL_ICON,
  DEFAULT_REBUKE_ICON,
  DEFAULT_STUDY_CONTROL_ICON,
  DEFAULT_WHISPERS_ICON,
  KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG,
  UI_TEXT,
} from "./config";
import { MODULE_ID } from "../../constants";

export type KnowledgeRevoltControlAction = "mental-challenge" | "study-grappled" | "dismiss";

export interface CreatorSnapshot {
  actorId: string;
  name: string;
  level: number;
  prof: number;
  intScore: number;
  wisScore: number;
}

export interface KnowledgeRevoltStats {
  creatorActorId: string;
  creatorName: string;
  name: string;
  size: "tiny";
  tokenWidth: number;
  tokenHeight: number;
  walkSpeedFt: number;
  flySpeedFt: number;
  hover: boolean;
  level: number;
  prof: number;
  abilities: {
    str: number;
    dex: number;
    con: number;
    int: number;
    wis: number;
    cha: number;
  };
  intMod: number;
  wisMod: number;
  intPositiveMod: number;
  wisPositiveMod: number;
  ac: number;
  maxHp: number;
  attackBonus: number;
  damageDiceCount: number;
  damageFlatBonus: number;
  damageFormula: string;
  reachFt: number;
  reactionDc: number;
  challengeDc: number;
  whispersBonusFormula: string;
  damageImmunities: string[];
  conditionImmunities: string[];
}

export interface GridPoint {
  x: number;
  y: number;
}

export interface OccupiedTokenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RevealingWhispersCheckInput {
  isConstructAlive: boolean;
  isConstructGrappled: boolean;
  isConstructIncapacitated: boolean;
  targetActorId: string;
  creatorActorId: string;
  attackerActorId: string;
  constructActorId: string;
  isAttackerHostileToCreator: boolean;
  distanceFeet: number;
  currentRound: number;
  lastUsedRound: number | null;
}

export interface DismissalCheckInput {
  constructHp: number;
  creatorHp: number;
  creatorIncapacitated: boolean;
  combatEnded?: boolean;
}

export type DismissalReason =
  | "construct-zero-hp"
  | "creator-zero-hp"
  | "creator-incapacitated"
  | "combat-ended"
  | "mental-challenge"
  | "manual";

export interface CreatorTacticalIntelInput {
  spellSlots: Array<{ level: number; value: number; max: number }>;
  resistances: string[];
  immunities: string[];
  saves: Record<string, number>;
}

const ABILITY_LABELS_PT: Record<string, string> = {
  str: "FOR",
  dex: "DES",
  con: "CON",
  int: "INT",
  wis: "SAB",
  cha: "CAR",
};

/**
 * Escapes HTML special characters for safe rendering inside chat cards.
 */
export function escapeHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Computes a standard D&D 5e ability modifier from a raw score.
 */
export function computeAbilityModifier(score: number): number {
  const safeScore = Number.isFinite(score) ? Math.floor(score) : 10;
  return Math.floor((safeScore - 10) / 2);
}

/**
 * Computes the complete Profile A scaled statblock for Fragmento Revolto de <Creator>.
 * INT drives offense (attack bonus, Force damage flat bonus, reaction DC).
 * WIS drives defense (AC, max HP, saving throw proficiency).
 */
export function computeKnowledgeRevoltStats(creator: CreatorSnapshot): KnowledgeRevoltStats {
  const level = Math.max(1, Math.floor(Number.isFinite(creator.level) ? creator.level : 1));
  const prof = Math.max(
    2,
    Math.floor(Number.isFinite(creator.prof) ? creator.prof : Math.ceil(level / 4) + 1)
  );
  const intScore = Math.max(
    CONSTRUCT_BASE_ABILITIES.minMentalScore,
    Math.floor(Number.isFinite(creator.intScore) ? creator.intScore : 10)
  );
  const wisScore = Math.max(
    CONSTRUCT_BASE_ABILITIES.minMentalScore,
    Math.floor(Number.isFinite(creator.wisScore) ? creator.wisScore : 10)
  );

  const intMod = computeAbilityModifier(intScore);
  const wisMod = computeAbilityModifier(wisScore);
  const intPositiveMod = Math.max(0, intMod);
  const wisPositiveMod = Math.max(0, wisMod);

  const ac = CONSTRUCT_SCALING.baseAc + wisPositiveMod;
  const maxHp = Math.max(
    CONSTRUCT_SCALING.minHp,
    level * CONSTRUCT_SCALING.hpPerLevel + wisPositiveMod * CONSTRUCT_SCALING.hpPerWisMod
  );
  const attackBonus = Math.max(CONSTRUCT_SCALING.minAttackBonus, prof + intMod);
  const damageDiceCount = 1 + Math.floor(prof / 2);
  const damageFlatBonus = intPositiveMod;
  const damageFormula =
    damageFlatBonus > 0
      ? `${damageDiceCount}d${CONSTRUCT_SCALING.damageDieFaces} + ${damageFlatBonus}`
      : `${damageDiceCount}d${CONSTRUCT_SCALING.damageDieFaces}`;

  const reactionDc = CONSTRUCT_SCALING.baseReactionDc + prof + intPositiveMod;
  const challengeDc = CONSTRUCT_SCALING.baseChallengeDc + prof;
  const safeName = (creator.name || "Conjurador").trim();

  return {
    creatorActorId: creator.actorId,
    creatorName: safeName,
    name: UI_TEXT.constructName(safeName),
    size: "tiny",
    tokenWidth: CONSTRUCT_SCALING.tokenScale,
    tokenHeight: CONSTRUCT_SCALING.tokenScale,
    walkSpeedFt: 0,
    flySpeedFt: CONSTRUCT_SCALING.flySpeedFt,
    hover: true,
    level,
    prof,
    abilities: {
      str: CONSTRUCT_BASE_ABILITIES.str,
      dex: CONSTRUCT_BASE_ABILITIES.dex,
      con: CONSTRUCT_BASE_ABILITIES.con,
      int: intScore,
      wis: wisScore,
      cha: CONSTRUCT_BASE_ABILITIES.cha,
    },
    intMod,
    wisMod,
    intPositiveMod,
    wisPositiveMod,
    ac,
    maxHp,
    attackBonus,
    damageDiceCount,
    damageFlatBonus,
    damageFormula,
    reachFt: CONSTRUCT_SCALING.reachFt,
    reactionDc,
    challengeDc,
    whispersBonusFormula: CONSTRUCT_SCALING.whispersBonusFormula,
    damageImmunities: [...CONSTRUCT_DAMAGE_IMMUNITIES],
    conditionImmunities: [...CONSTRUCT_CONDITION_IMMUNITIES],
  };
}

/**
 * Builds the D&D 5e v5 NPC actor update payload from computed construct stats.
 */
export function buildKnowledgeRevoltActorUpdate(stats: KnowledgeRevoltStats): Record<string, any> {
  return {
    name: stats.name,
    "system.abilities.str.value": stats.abilities.str,
    "system.abilities.dex.value": stats.abilities.dex,
    "system.abilities.con.value": stats.abilities.con,
    "system.abilities.int.value": stats.abilities.int,
    "system.abilities.wis.value": stats.abilities.wis,
    "system.abilities.wis.proficient": 1,
    "system.abilities.cha.value": stats.abilities.cha,
    "system.attributes.ac.calc": "flat",
    "system.attributes.ac.flat": stats.ac,
    "system.attributes.hp.value": stats.maxHp,
    "system.attributes.hp.max": stats.maxHp,
    "system.attributes.movement.walk": stats.walkSpeedFt,
    "system.attributes.movement.fly": stats.flySpeedFt,
    "system.attributes.movement.hover": stats.hover,
    "system.attributes.movement.units": "ft",
    "system.details.type.value": "construct",
    "system.details.cr": Math.max(0.25, Math.floor(stats.level / 4) || 0.25),
    "system.traits.size": stats.size,
    "system.traits.di.value": [...stats.damageImmunities],
    "system.traits.ci.value": [...stats.conditionImmunities],
  };
}

/**
 * Builds the 6 embedded D&D 5e v5 items for the construct:
 * - 3 combat features: Chicote de Glifos (15ft Force), Sussurros Reveladores (+1d4 1x/round), Repreensao do Instrutor (zero-damage reaction)
 * - 3 GM sheet control features: Desafio Mental, Estudar Agarrado, Dissipar Fragmento
 */
export function buildKnowledgeRevoltItems(stats: KnowledgeRevoltStats): Array<Record<string, any>> {
  const flatBonusStr = stats.damageFlatBonus > 0 ? String(stats.damageFlatBonus) : "";

  return [
    {
      name: UI_TEXT.attackItemName,
      type: "feat",
      img: DEFAULT_ATTACK_ICON,
      system: {
        description: {
          value: UI_TEXT.attackItemDescription(stats.reachFt, stats.attackBonus, stats.damageFormula),
        },
        activation: {
          type: "action",
          value: 1,
        },
        range: {
          value: stats.reachFt,
          units: "ft",
        },
        target: {
          affects: {
            count: "1",
            type: "creature",
          },
        },
        identifier: "knowledge-revolt-glyph-whip",
        activities: {
          etKrGlyphWhip001: {
            _id: "etKrGlyphWhip001",
            type: "attack",
            name: UI_TEXT.attackItemName,
            activation: {
              type: "action",
              value: 1,
            },
            range: {
              value: stats.reachFt,
              units: "ft",
              override: true,
            },
            attack: {
              ability: "int",
              bonus: String(stats.attackBonus),
              flat: true,
              type: {
                value: "melee",
                classification: "spell",
              },
            },
            damage: {
              includeBase: false,
              parts: [
                {
                  number: stats.damageDiceCount,
                  denomination: CONSTRUCT_SCALING.damageDieFaces,
                  bonus: flatBonusStr,
                  types: ["force"],
                },
              ],
            },
          },
        },
      },
    },
    {
      name: UI_TEXT.whispersItemName,
      type: "feat",
      img: DEFAULT_WHISPERS_ICON,
      system: {
        description: {
          value: UI_TEXT.whispersItemDescription,
        },
        activation: {
          type: "",
          value: null,
        },
        identifier: "knowledge-revolt-revealing-whispers",
      },
    },
    {
      name: UI_TEXT.rebukeItemName,
      type: "feat",
      img: DEFAULT_REBUKE_ICON,
      system: {
        description: {
          value: UI_TEXT.rebukeItemDescription(stats.reactionDc),
        },
        activation: {
          type: "reaction",
          value: 1,
          condition: UI_TEXT.rebukeItemCondition,
        },
        range: {
          value: CONSTRUCT_SCALING.auraRangeFt,
          units: "ft",
        },
        target: {
          affects: {
            count: "1",
            type: "creature",
          },
        },
        identifier: "knowledge-revolt-instructor-rebuke",
        activities: {
          etKrRebuke000001: {
            _id: "etKrRebuke000001",
            type: "save",
            name: UI_TEXT.rebukeItemName,
            activation: {
              type: "reaction",
              value: 1,
              condition: UI_TEXT.rebukeItemCondition,
            },
            range: {
              value: CONSTRUCT_SCALING.auraRangeFt,
              units: "ft",
              override: true,
            },
            save: {
              ability: ["wis"],
              dc: {
                calculation: "",
                formula: String(stats.reactionDc),
              },
            },
            damage: {
              parts: [],
            },
          },
        },
      },
    },
    {
      name: UI_TEXT.controlChallengeItemName(stats.challengeDc),
      type: "feat",
      img: DEFAULT_CHALLENGE_CONTROL_ICON,
      system: {
        description: {
          value: UI_TEXT.controlChallengeItemDescription(stats.challengeDc),
        },
        activation: {
          type: "special",
          value: 1,
        },
        identifier: "knowledge-revolt-mental-challenge",
        activities: {
          etKrCtrlChal0001: {
            _id: "etKrCtrlChal0001",
            type: "utility",
            name: UI_TEXT.controlChallengeItemName(stats.challengeDc),
            activation: {
              type: "special",
              value: 1,
            },
          },
        },
      },
      flags: {
        [MODULE_ID]: {
          [KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG]: "mental-challenge" satisfies KnowledgeRevoltControlAction,
        },
      },
    },
    {
      name: UI_TEXT.controlStudyItemName(stats.challengeDc),
      type: "feat",
      img: DEFAULT_STUDY_CONTROL_ICON,
      system: {
        description: {
          value: UI_TEXT.controlStudyItemDescription(stats.challengeDc),
        },
        activation: {
          type: "special",
          value: 1,
        },
        identifier: "knowledge-revolt-study-grappled",
        activities: {
          etKrCtrlStud0001: {
            _id: "etKrCtrlStud0001",
            type: "utility",
            name: UI_TEXT.controlStudyItemName(stats.challengeDc),
            activation: {
              type: "special",
              value: 1,
            },
          },
        },
      },
      flags: {
        [MODULE_ID]: {
          [KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG]: "study-grappled" satisfies KnowledgeRevoltControlAction,
        },
      },
    },
    {
      name: UI_TEXT.controlDismissItemName,
      type: "feat",
      img: DEFAULT_DISMISS_CONTROL_ICON,
      system: {
        description: {
          value: UI_TEXT.controlDismissItemDescription,
        },
        activation: {
          type: "special",
          value: 1,
        },
        identifier: "knowledge-revolt-dismiss",
        activities: {
          etKrCtrlDism0001: {
            _id: "etKrCtrlDism0001",
            type: "utility",
            name: UI_TEXT.controlDismissItemName,
            activation: {
              type: "special",
              value: 1,
            },
          },
        },
      },
      flags: {
        [MODULE_ID]: {
          [KNOWLEDGE_REVOLT_CONTROL_ITEM_FLAG]: "dismiss" satisfies KnowledgeRevoltControlAction,
        },
      },
    },
  ];
}

/**
 * Computes the summon's initiative right after the creator's turn.
 */
export function computeSummonInitiative(creatorInitiative: number | null | undefined): number | null {
  if (typeof creatorInitiative !== "number" || !Number.isFinite(creatorInitiative)) {
    return null;
  }
  return Math.round((creatorInitiative - CONSTRUCT_SCALING.initiativeOffset) * 100) / 100;
}

function rectsOverlap(a: OccupiedTokenRect, b: OccupiedTokenRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/**
 * Finds the nearest unoccupied grid cell adjacent to the creator token.
 * Falls back to the immediate right offset if every ring within maxRing is occupied.
 */
export function findNearestUnoccupiedGridPosition(
  creatorRect: OccupiedTokenRect,
  occupiedRects: OccupiedTokenRect[],
  gridSize: number,
  summonWidthCells: number,
  summonHeightCells: number,
  maxRing = 3
): GridPoint {
  const safeGrid = gridSize > 0 ? gridSize : 100;
  const summonW = summonWidthCells * safeGrid;
  const summonH = summonHeightCells * safeGrid;
  const centerX = creatorRect.x + creatorRect.width / 2;
  const centerY = creatorRect.y + creatorRect.height / 2;
  const baseCol = Math.floor(creatorRect.x / safeGrid);
  const baseRow = Math.floor(creatorRect.y / safeGrid);
  const creatorCols = Math.max(1, Math.ceil(creatorRect.width / safeGrid));
  const creatorRows = Math.max(1, Math.ceil(creatorRect.height / safeGrid));

  for (let ring = 1; ring <= maxRing; ring += 1) {
    const candidates: Array<{ x: number; y: number; distSq: number }> = [];

    for (let col = baseCol - ring; col <= baseCol + creatorCols - 1 + ring; col += 1) {
      for (let row = baseRow - ring; row <= baseRow + creatorRows - 1 + ring; row += 1) {
        const insideCreator =
          col >= baseCol &&
          col < baseCol + creatorCols &&
          row >= baseRow &&
          row < baseRow + creatorRows;
        if (insideCreator) continue;

        const isOnRing =
          col === baseCol - ring ||
          col === baseCol + creatorCols - 1 + ring ||
          row === baseRow - ring ||
          row === baseRow + creatorRows - 1 + ring;
        if (!isOnRing) continue;

        const candX = col * safeGrid + (safeGrid - summonW) / 2;
        const candY = row * safeGrid + (safeGrid - summonH) / 2;
        const candRect: OccupiedTokenRect = {
          x: candX,
          y: candY,
          width: summonW,
          height: summonH,
        };

        const blocked = occupiedRects.some((occ) => rectsOverlap(candRect, occ));
        if (blocked) continue;

        const dx = candX + summonW / 2 - centerX;
        const dy = candY + summonH / 2 - centerY;
        candidates.push({ x: candX, y: candY, distSq: dx * dx + dy * dy });
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => a.distSq - b.distSq || a.y - b.y || a.x - b.x);
      return { x: Math.round(candidates[0].x), y: Math.round(candidates[0].y) };
    }
  }

  return {
    x: Math.round(creatorRect.x + creatorRect.width),
    y: Math.round(creatorRect.y),
  };
}

/**
 * Evaluates whether Revealing Whispers (+1d4) can trigger for an incoming attack.
 * Strictly capped to ONCE per combat round globally across all attackers and extra attacks.
 */
export function canTriggerRevealingWhispers(input: RevealingWhispersCheckInput): boolean {
  if (!input.isConstructAlive) return false;
  if (input.isConstructGrappled || input.isConstructIncapacitated) return false;
  if (!input.targetActorId || input.targetActorId !== input.creatorActorId) return false;
  if (!input.attackerActorId || input.attackerActorId === input.constructActorId) return false;
  if (!input.isAttackerHostileToCreator) return false;
  if (!Number.isFinite(input.distanceFeet) || input.distanceFeet > CONSTRUCT_SCALING.auraRangeFt) {
    return false;
  }
  if (input.lastUsedRound !== null && input.lastUsedRound === input.currentRound) {
    return false;
  }
  return true;
}

/**
 * Evaluates automatic dismissal conditions defined by the critical fumble table.
 */
export function shouldDismissKnowledgeRevolt(
  input: DismissalCheckInput
): { dismiss: boolean; reason: DismissalReason | null } {
  if (input.combatEnded) {
    return { dismiss: true, reason: "combat-ended" };
  }
  if (input.constructHp <= 0) {
    return { dismiss: true, reason: "construct-zero-hp" };
  }
  if (input.creatorHp <= 0) {
    return { dismiss: true, reason: "creator-zero-hp" };
  }
  if (input.creatorIncapacitated) {
    return { dismiss: true, reason: "creator-incapacitated" };
  }
  return { dismiss: false, reason: null };
}

/**
 * Maps a dismissal reason code to its localized player-facing description.
 */
export function getDismissalReasonText(reason: DismissalReason): string {
  switch (reason) {
    case "construct-zero-hp":
      return UI_TEXT.dismissReasonConstructZeroHp;
    case "creator-zero-hp":
      return UI_TEXT.dismissReasonCreatorZeroHp;
    case "creator-incapacitated":
      return UI_TEXT.dismissReasonCreatorIncapacitated;
    case "mental-challenge":
      return UI_TEXT.dismissReasonMentalChallenge;
    case "combat-ended":
      return UI_TEXT.dismissReasonCombatEnded;
    case "manual":
    default:
      return UI_TEXT.dismissReasonManual;
  }
}

/**
 * Formats concise tactical intelligence about the creator for GM whispers when an enemy studies the construct.
 */
export function buildCreatorTacticalIntelSummary(intel: CreatorTacticalIntelInput): string {
  const activeSlots = intel.spellSlots
    .filter((slot) => slot.max > 0)
    .sort((a, b) => a.level - b.level)
    .map((slot) => `N${slot.level}: ${slot.value}/${slot.max}`);
  const slotsText = activeSlots.length > 0 ? activeSlots.join(" · ") : UI_TEXT.intelNoSlots;

  const defenses = [...intel.resistances, ...intel.immunities].filter(Boolean);
  const defensesText = defenses.length > 0 ? defenses.join(", ") : UI_TEXT.intelNoResistances;

  const saveEntries = Object.entries(intel.saves).filter(([, val]) => Number.isFinite(val));
  let savesText = "—";
  if (saveEntries.length > 0) {
    saveEntries.sort((a, b) => b[1] - a[1]);
    const highest = saveEntries[0];
    const lowest = saveEntries[saveEntries.length - 1];
    const fmt = (val: number) => (val >= 0 ? `+${val}` : `${val}`);
    const hiLabel = ABILITY_LABELS_PT[highest[0]] ?? highest[0].toUpperCase();
    const loLabel = ABILITY_LABELS_PT[lowest[0]] ?? lowest[0].toUpperCase();
    savesText = `${hiLabel} ${fmt(highest[1])} / ${loLabel} ${fmt(lowest[1])}`;
  }

  return [
    `<ul class="et-kr-intel-list">`,
    `<li><strong>${UI_TEXT.intelSlotsLabel}:</strong> ${escapeHtml(slotsText)}</li>`,
    `<li><strong>${UI_TEXT.intelResistancesLabel}:</strong> ${escapeHtml(defensesText)}</li>`,
    `<li><strong>${UI_TEXT.intelSavesLabel}:</strong> ${escapeHtml(savesText)}</li>`,
    `</ul>`,
  ].join("");
}

/**
 * Builds the Celestial Chronicle chat card HTML for an active Knowledge Revolt construct.
 * Strictly respects P-011 (transparent root container, zero inline styles, zero hardcoded hex).
 */
export function buildKnowledgeRevoltCardHtml(
  stats: KnowledgeRevoltStats,
  instanceId: string,
  sceneId: string,
  tokenId: string
): string {
  const safeInstance = escapeHtml(instanceId);
  const safeScene = escapeHtml(sceneId);
  const safeToken = escapeHtml(tokenId);
  const safeCreatorId = escapeHtml(stats.creatorActorId);

  return [
    `<div class="et-knowledge-revolt-card" data-instance-id="${safeInstance}" data-scene-id="${safeScene}" data-token-id="${safeToken}" data-creator-id="${safeCreatorId}">`,
    `  <div class="et-card-badge-row"><span class="et-card-badge">${UI_TEXT.cardBadge}</span></div>`,
    `  <div class="et-kr-header">`,
    `    <div class="et-kr-title">${escapeHtml(stats.name)}</div>`,
    `    <div class="et-kr-subtitle">${escapeHtml(UI_TEXT.cardSubtitle(stats.creatorName))}</div>`,
    `  </div>`,
    `  <p class="et-card-lore">${UI_TEXT.cardLore}</p>`,
    `  <div class="et-kr-stats-row">`,
    `    <span class="et-kr-stat-pill"><strong>${UI_TEXT.statAcLabel}</strong> ${stats.ac}</span>`,
    `    <span class="et-kr-stat-pill"><strong>${UI_TEXT.statHpLabel}</strong> ${stats.maxHp}</span>`,
    `    <span class="et-kr-stat-pill">${UI_TEXT.statSpeedLabel}</span>`,
    `    <span class="et-kr-stat-pill">${escapeHtml(UI_TEXT.statAttackLabel(stats.attackBonus, stats.damageFormula))}</span>`,
    `    <span class="et-kr-stat-pill">${escapeHtml(UI_TEXT.statRebukeLabel(stats.reactionDc))}</span>`,
    `  </div>`,
    `  <div class="et-card-mechanic">`,
    `    <p>${UI_TEXT.cardReminderDisadv}</p>`,
    `    <p>${UI_TEXT.cardReminderWhispers}</p>`,
    `  </div>`,
    `  <div class="et-kr-actions">`,
    `    <button type="button" class="et-btn et-btn-primary et-kr-btn" data-action="et-kr-mental-challenge" data-instance-id="${safeInstance}" data-scene-id="${safeScene}" data-token-id="${safeToken}" data-creator-id="${safeCreatorId}">`,
    `      <i class="fas fa-brain"></i> ${escapeHtml(UI_TEXT.btnMentalChallenge(stats.challengeDc))}`,
    `    </button>`,
    `    <button type="button" class="et-btn et-btn-azure et-kr-btn" data-action="et-kr-study-grappled" data-instance-id="${safeInstance}" data-scene-id="${safeScene}" data-token-id="${safeToken}" data-creator-id="${safeCreatorId}">`,
    `      <i class="fas fa-book-open"></i> ${escapeHtml(UI_TEXT.btnStudyGrappled(stats.challengeDc))}`,
    `    </button>`,
    `    <button type="button" class="et-btn et-btn-secondary et-kr-btn" data-action="et-kr-dismiss" data-instance-id="${safeInstance}" data-scene-id="${safeScene}" data-token-id="${safeToken}" data-creator-id="${safeCreatorId}">`,
    `      <i class="fas fa-ban"></i> ${UI_TEXT.btnDismiss}`,
    `    </button>`,
    `  </div>`,
    `</div>`,
  ].join("\n");
}
