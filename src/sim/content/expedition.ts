import type { EnemyKind } from './enemies.ts';

export const MAP_SIZE = { width: 1300, height: 6000 };
/** You set out from the bottom of the map, and each zone further up is worse. */
export const ZONE_HEIGHT = 2000;

export interface Zone {
  name: string;
  /** Multiplies enemy health. */
  toughness: number;
  /** Shares of each kind among arriving enemies. */
  enemies: Readonly<Record<EnemyKind, number>>;
  /** Nobody new arrives while this many are around, guards included. */
  most: number;
  /** Arrivals per second. */
  rate: number;
  crates: number;
  /** Who turns up when you come near a crate. */
  guards: readonly EnemyKind[];
  /** Scrap dropped by one swarmer. Bigger enemies drop more. */
  scrap: number;
  /** Chance that a crate also holds a core. */
  core: number;
}

const several = (kind: EnemyKind, count: number): EnemyKind[] => Array<EnemyKind>(count).fill(kind);

export const ZONES: readonly Zone[] = [
  {
    name: 'Outskirts',
    toughness: 1,
    enemies: { swarmer: 0.92, shooter: 0.08, brute: 0 },
    most: 22,
    rate: 1.1,
    crates: 3,
    guards: [...several('swarmer', 8), 'shooter'],
    scrap: 1,
    core: 0,
  },
  {
    name: 'Foundry',
    toughness: 1.8,
    enemies: { swarmer: 0.84, shooter: 0.13, brute: 0.03 },
    most: 38,
    rate: 1.9,
    crates: 3,
    guards: [...several('swarmer', 10), 'shooter', 'shooter', 'brute'],
    scrap: 2,
    core: 0,
  },
  {
    name: 'The core',
    toughness: 3.5,
    enemies: { swarmer: 0.8, shooter: 0.15, brute: 0.05 },
    most: 60,
    rate: 3,
    crates: 3,
    guards: [...several('swarmer', 14), ...several('shooter', 3), 'brute', 'brute'],
    scrap: 4,
    core: 0.5,
  },
];

/** Enemies arrive this much more often for every minute spent out there. */
export const RISING_PER_MINUTE = 0.2;
/** Stay longer than this and they come in greater numbers, tougher every minute, wherever you are. */
export const WELCOME_SECONDS = 240;
export const OVERSTAYED_PER_MINUTE = 1;
/** However long you stay, this many times the usual crowd is the most you get. */
export const BIGGEST_CROWD = 3;

/** Scrap and the chance of a module from each kind, as a multiple of the zone's scrap. */
export const DROPS: Readonly<Record<EnemyKind, { scrap: number; module: number }>> = {
  swarmer: { scrap: 1, module: 0.05 },
  shooter: { scrap: 3, module: 0.15 },
  brute: { scrap: 10, module: 0.6 },
};

export const CRATE_CHOICES = 3;
export const CRATE_SECONDS = 1.2;
export const EXIT_SECONDS = 3;
/** How near the middle of a crate or an exit you have to stay. */
export const CRATE_REACH = 60;
export const EXIT_REACH = 75;
/** Coming this near a crate brings out its guards. */
export const GUARD_DISTANCE = 420;
/** Scrap flies to you from this near. Modules are heavy, so you have to walk over them. */
export const SCRAP_REACH = 110;
export const MODULE_REACH = 30;
