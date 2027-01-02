import type { GridKind, GridSize, Suit } from '../pipeline/types.ts';

export const TICKS_PER_SECOND = 60;

/** Cost of one point of damage added, before efficiency. */
export const HEAT_PER_DAMAGE = 0.25;
export const ENERGY_PER_DAMAGE = 0.25;
/** Burn an igniter gets out of each point of heat. */
export const BURN_PER_HEAT = 2;

export const COOL_BELOW = 0.3;
export const HOT_ABOVE = 0.75;
export const COOL_EFFICIENCY = 1.2;
export const HOT_EFFICIENCY = 0.7;
/** An overheated module restarts once it is back under this temperature. */
export const RESTART_BELOW = 0.4;

/** Heat moved per second, per shared edge, for a 100% temperature difference. */
export const CONDUCTION = 20;

/** With an empty battery, powered modules run at this speed at most. */
export const BROWNOUT_SPEED = 0.5;

/** A packet that cannot move on for this long bursts inside its module. */
export const JAM_TICKS = 2 * TICKS_PER_SECOND;
export const BURST_HEAT_PER_DAMAGE = 0.5;

/** Common, rare and epic, with this many stars in each. */
export const STARS = 5;
/** Tiers times stars, less the one a new module has. */
export const BEST_GRADE = 14;
/** What each star adds to what a module does, as a share of a new one. Reaching a new tier adds a breakthrough as well. */
export const GAIN_PER_STAR = 0.08;
/** What each star takes off the weight and power of modules that have nothing to gain. */
export const LIGHTER_PER_STAR = 0.035;

/** Room to build in, from the first upgrade level to the last. */
export const GUN_GRIDS: readonly GridSize[] = [
  { width: 6, height: 6 },
  { width: 8, height: 6 },
  { width: 9, height: 7 },
  { width: 10, height: 8 },
];

export const SHIELD_GRIDS: readonly GridSize[] = [
  { width: 5, height: 5 },
  { width: 6, height: 6 },
  { width: 7, height: 7 },
];

export const GRID_SIZES: Readonly<Record<GridKind, readonly GridSize[]>> = { gun: GUN_GRIDS, shield: SHIELD_GRIDS };

export const SUITS = {
  early: { weightCap: 45, idlePowerCap: 20, batteryCapacity: 60, recharge: 30 },
  mid: { weightCap: 80, idlePowerCap: 45, batteryCapacity: 120, recharge: 60 },
  late: { weightCap: 145, idlePowerCap: 90, batteryCapacity: 240, recharge: 120 },
} as const satisfies Record<string, Suit>;

/** The grids you could expect to have alongside each suit. */
export const STAGE_GRIDS: Readonly<Record<keyof typeof SUITS, Readonly<Record<GridKind, GridSize>>>> = {
  early: { gun: GUN_GRIDS[0], shield: SHIELD_GRIDS[0] },
  mid: { gun: GUN_GRIDS[1], shield: SHIELD_GRIDS[1] },
  late: { gun: GUN_GRIDS[3], shield: SHIELD_GRIDS[2] },
};

/** World units are roughly pixels on a laptop screen. */
export const PLAYER_RADIUS = 14;
const UNLOADED_SPEED = 200;
const SLOWEST_SPEED = 95;
const SPEED_LOST_PER_WEIGHT = 0.7;

/** Heavier loadouts move more slowly. */
export function moveSpeed(weight: number): number {
  return Math.max(SLOWEST_SPEED, UNLOADED_SPEED - Math.max(0, weight) * SPEED_LOST_PER_WEIGHT);
}

/** The most that a suit can add to how fast you walk, and the most of a hit that plating can stop. */
export const MOST_STRIDE = 0.6;
export const MOST_GUARD = 0.6;
/** How far to the side the second shot of a twin mount goes, in radians. */
export const TWIN_ANGLE = 0.14;

/** Travel per second, and in total, for a shot at velocity 1 from a barrel with range 1. */
export const PROJECTILE_SPEED = 520;
export const PROJECTILE_RANGE = 520;
export const PROJECTILE_RADIUS = 4;
export const PROJECTILE_LIMIT = { laptop: 3000, phone: 1000 } as const;

/** A target burns off whatever burn it has over about this long. */
export const BURN_SECONDS = 3;

/** How far a blast reaches past the edge of what it hits. Its damage halves on the way. */
export const BLAST_RADIUS = 55;
export const MINE_BLAST_RADIUS = 70;
/** Mines go off when an enemy's edge is this near. Someone touching a player who stands still isn't. */
export const MINE_TRIGGER = 10;
export const MINE_SECONDS = 6;
/** Time before a new mine can go off. */
export const MINE_ARM_SECONDS = 0.3;
export const MINE_LIMIT = 40;

/** Chill wears off over about this long. */
export const CHILL_SECONDS = 3;
/** The most a chilled enemy slows down. */
export const CHILL_SLOWDOWN = 0.6;
/** Chill needed for that, for each unit of an enemy's radius. */
export const CHILL_PER_RADIUS = 0.5;
