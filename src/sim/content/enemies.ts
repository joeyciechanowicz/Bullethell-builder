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
  /** Enemies that come out of it every so often, unless this many are around it already. */
  spawns?: { kind: EnemyKind; seconds: number; most: number };
  /** Enemies it turns into when it dies. */
  bursts?: { kind: EnemyKind; count: number };
  /** Blows up a moment after it dies, hurting everyone near. `share` is how much of their health enemies lose. */
  blasts?: { radius: number; fuse: number; damage: number; share: number };
  /** Gives this much more armour to everyone else this near. */
  guards?: { reach: number; armour: number };
  /** Every so many seconds it stops short of you, and then leaps to where you were, at this speed at first. */
  leaps?: { reach: number; seconds: number; speed: number };
}

/** Those you can put in a horde of your own. The others only turn up on expeditions. */
export type HordeKind = 'swarmer' | 'shooter' | 'brute';
export type EnemyKind = HordeKind | 'carrier' | 'nest' | 'cinder' | 'bulwark' | 'stalker';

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
  carrier: {
    name: 'Carriers',
    hint: 'Burst into swarmers when they die',
    radius: 19,
    speed: 80,
    health: 80,
    armour: 0,
    touchDamage: 8,
    bursts: { kind: 'swarmer', count: 5 },
  },
  nest: {
    name: 'Nests',
    hint: 'Stay put, and spawn swarmers until destroyed',
    radius: 34,
    speed: 0,
    health: 260,
    armour: 0,
    touchDamage: 6,
    spawns: { kind: 'swarmer', seconds: 1.6, most: 9 },
  },
  cinder: {
    name: 'Cinders',
    hint: 'Blow up when they die, and hurt everyone near',
    radius: 13,
    speed: 105,
    health: 34,
    armour: 0,
    touchDamage: 6,
    blasts: { radius: 80, fuse: 0.6, damage: 13, share: 0.6 },
  },
  bulwark: {
    name: 'Bulwarks',
    hint: 'Armour everyone near them. Kill them first',
    radius: 21,
    speed: 72,
    health: 150,
    armour: 4,
    touchDamage: 14,
    guards: { reach: 140, armour: 3 },
  },
  stalker: {
    name: 'Stalkers',
    hint: 'Swell up, then leap at you. Step aside',
    radius: 14,
    speed: 95,
    health: 55,
    armour: 0,
    touchDamage: 11,
    leaps: { reach: 230, seconds: 2.6, speed: 1350 },
  },
};

export const ENEMY_KINDS = Object.keys(ENEMIES) as EnemyKind[];
export const HORDE_KINDS: readonly HordeKind[] = ['swarmer', 'shooter', 'brute'];
/** Nests only spawn while you are this near. */
export const NEST_SIGHT = 700;
/** What counts as around a nest. */
export const NEST_REACH = 320;

/** Armour never stops more than this share of a hit, so every gun can win eventually. */
export const ARMOUR_LIMIT = 0.7;
/** Seconds between strikes from one enemy that keeps touching the player. */
export const STRIKE_SECONDS = 0.7;

export const PLAYER_HEALTH = 100;
/** Small hordes arrive at this many per second. Larger ones arrive faster, all within the time below. */
export const ARRIVAL_RATE = 2;
export const LONGEST_ARRIVAL_SECONDS = 18;

export interface HordeSetup extends Record<HordeKind, number> {
  /** Multiplies enemy health. */
  toughness: number;
}

/** Together these stay within the 500 enemies phones have been tested with. */
export const HORDE_LIMITS: Readonly<Record<HordeKind, number>> = { swarmer: 400, shooter: 60, brute: 40 };
export const TOUGHNESS = { min: 0.5, max: 5, step: 0.25 };

export const HORDES: readonly { name: string; setup: HordeSetup }[] = [
  { name: 'Mixed', setup: { swarmer: 50, shooter: 8, brute: 2, toughness: 1 } },
  { name: 'Swarm', setup: { swarmer: 140, shooter: 0, brute: 0, toughness: 1 } },
  { name: 'Firing line', setup: { swarmer: 0, shooter: 18, brute: 0, toughness: 1 } },
  { name: 'Brutes', setup: { swarmer: 0, shooter: 0, brute: 7, toughness: 1 } },
];
