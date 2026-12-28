/** Each kind tests a different side of a gun, so no single build beats every horde easily. */
export interface EnemyDef {
  name: string;
  hint: string;
  radius: number;
  /** World units per second. */
  speed: number;
  health: number;
  /** Taken off every projectile that hits. Burn ignores it. */
  armour: number;
  /** Damage each time it strikes a player it touches. */
  touchDamage: number;
  /** Only for enemies that shoot. */
  gun?: { damage: number; speed: number; range: number; seconds: number };
}

export type EnemyKind = 'swarmer' | 'shooter' | 'brute';

export const ENEMIES: Readonly<Record<EnemyKind, EnemyDef>> = {
  swarmer: {
    name: 'Swarmers',
    hint: 'Weak and quick. Big shots are wasted on them',
    radius: 10,
    speed: 125,
    health: 12,
    armour: 0,
    touchDamage: 4,
  },
  shooter: {
    name: 'Shooters',
    hint: 'Fire from beyond scatter range',
    radius: 14,
    speed: 85,
    health: 45,
    armour: 0,
    touchDamage: 4,
    gun: { damage: 5, speed: 220, range: 330, seconds: 2.4 },
  },
  brute: {
    name: 'Brutes',
    hint: 'Slow. Armour blunts weak hits, but not burn',
    radius: 30,
    speed: 75,
    health: 360,
    armour: 4,
    touchDamage: 25,
  },
};

export const ENEMY_KINDS = Object.keys(ENEMIES) as EnemyKind[];

/** Armour never stops more than this share of a hit, so every gun can win eventually. */
export const ARMOUR_LIMIT = 0.7;
/** Seconds between strikes from one enemy that keeps touching the player. */
export const STRIKE_SECONDS = 0.7;

export const PLAYER_HEALTH = 100;
/** Small hordes arrive at this many per second. Larger ones arrive faster, all within the time below. */
export const ARRIVAL_RATE = 2;
export const LONGEST_ARRIVAL_SECONDS = 18;

export interface HordeSetup extends Record<EnemyKind, number> {
  /** Multiplies enemy health. */
  toughness: number;
}

/** Together these stay within the 500 enemies phones have been tested with. */
export const HORDE_LIMITS: Readonly<Record<EnemyKind, number>> = { swarmer: 400, shooter: 60, brute: 40 };
export const TOUGHNESS = { min: 0.5, max: 5, step: 0.25 };

export const HORDES: readonly { name: string; setup: HordeSetup }[] = [
  { name: 'Mixed', setup: { swarmer: 50, shooter: 8, brute: 2, toughness: 1 } },
  { name: 'Swarm', setup: { swarmer: 140, shooter: 0, brute: 0, toughness: 1 } },
  { name: 'Firing line', setup: { swarmer: 0, shooter: 18, brute: 0, toughness: 1 } },
  { name: 'Brutes', setup: { swarmer: 0, shooter: 0, brute: 7, toughness: 1 } },
];
