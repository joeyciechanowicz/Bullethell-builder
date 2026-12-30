import { type FoeKind, FOES, isBoss } from './bosses.ts';
import { ENEMIES, type EnemyKind } from './enemies.ts';
import type { Tier } from './loot.ts';

/** You set out from the bottom of the map, and each zone further up is worse. */
export const ZONE_HEIGHT = 3000;
/** At the very top, beyond the crates and the exits, where a boss waits. Part of the last zone. */
export const LAIR_HEIGHT = 900;
export const MAP_SIZE = { width: 1300, height: ZONE_HEIGHT * 3 + LAIR_HEIGHT };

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
  /** Chance that a crate's guards also drop a core. */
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
    crates: 5,
    guards: [...several('swarmer', 8), 'shooter'],
    scrap: 1,
    core: 0,
  },
  {
    name: 'Foundry',
    toughness: 2.1,
    enemies: { swarmer: 0.84, shooter: 0.13, brute: 0.03 },
    most: 38,
    rate: 1.9,
    crates: 5,
    guards: [...several('swarmer', 10), 'shooter', 'shooter', 'brute'],
    scrap: 1.5,
    core: 0,
  },
  {
    name: 'The core',
    toughness: 5,
    enemies: { swarmer: 0.8, shooter: 0.15, brute: 0.05 },
    most: 70,
    rate: 3.5,
    crates: 5,
    guards: [...several('swarmer', 14), ...several('shooter', 3), 'brute', 'brute'],
    scrap: 2,
    core: 0.5,
  },
];

/**
 * How dangerous it is after this many minutes, from 1. Enemies get tougher and more numerous with it,
 * and drop more scrap and better modules. Slow at first, but in the end nobody can stay.
 */
export const dangerAfter = (minutes: number): number => 1 + 0.08 * minutes + 0.012 * minutes ** 2;
/** Of what danger adds to their health, enemies also get this share as damage. */
export const FIERCER = 0.5;
/** However long you stay, this many times the usual crowd is the most you get. */
export const BIGGEST_CROWD = 2.5;

/** Scrap and the chance of a module from each kind, as a multiple of the zone's scrap. */
export const DROPS: Readonly<Record<EnemyKind, { scrap: number; module: number }>> = {
  swarmer: { scrap: 1, module: 0.012 },
  shooter: { scrap: 3, module: 0.05 },
  brute: { scrap: 10, module: 0.25 },
};

/** What a boss leaves behind, besides a way out. */
export const BOSS_LOOT: Readonly<{ scrap: number; cores: number; modules: readonly Tier[] }> = {
  scrap: 80,
  cores: 2,
  modules: ['rare', 'rare', 'rare'],
};
/** While a boss is fighting, only this share of the usual enemies come. */
export const BOSS_QUIET = 0.3;
/** A practice run that starts at a boss is as dangerous as after this many minutes, with a boost from this many crates. */
export const REHEARSAL = { minutes: 5, crates: 15 };

/** What an enemy's health counts as for effects that take or give a share of it. Bosses have far more than anyone else. */
export const healthForShares = (kind: FoeKind, most: number): number => (isBoss(kind) ? (most * ENEMIES.brute.health) / FOES[kind].health : most);

export const CRATE_CHOICES = 3;
export const CRATE_SECONDS = 1.2;
export const EXIT_SECONDS = 3;
/** How near the middle of a crate or an exit you have to stay. */
export const CRATE_REACH = 60;
export const EXIT_REACH = 75;
/** Scrap you can have instead of a boost, as a multiple of the zone's. */
export const SCRAP_INSTEAD = 15;
/** Coming this near a crate brings out its guards. */
export const GUARD_DISTANCE = 420;
/** Scrap flies to you from this near. Modules are heavy, so you have to walk over them. */
export const SCRAP_REACH = 110;
export const MODULE_REACH = 30;
