import { type FoeKind, FOES, isBoss } from './bosses.ts';
import { ENEMIES, type EnemyKind } from './enemies.ts';

/** At the very top of every map, beyond the crates and the exits, where a boss waits. Part of the last stretch. */
export const LAIR_HEIGHT = 900;

/**
 * How dangerous it is after this many minutes, from 1. Enemies get tougher and more numerous with it,
 * and drop more scrap and better modules. Slow at first, but in the end nobody can stay.
 */
export const dangerAfter = (minutes: number): number => 1 + 0.08 * minutes + 0.012 * minutes ** 2;
/** Of what danger adds to their health, enemies also get this share as damage. */
export const FIERCER = 0.5;
/** However long you stay, this many times the usual crowd is the most you get. */
export const BIGGEST_CROWD = 2.5;

/** Scrap and the chance of a module from each kind, as a multiple of the stretch's scrap. */
export const DROPS: Readonly<Record<EnemyKind, { scrap: number; module: number }>> = {
  swarmer: { scrap: 1, module: 0.012 },
  shooter: { scrap: 3, module: 0.05 },
  brute: { scrap: 10, module: 0.25 },
  carrier: { scrap: 5, module: 0.1 },
  nest: { scrap: 15, module: 1 },
};

/** While a boss is fighting, only this share of the usual enemies come. */
export const BOSS_QUIET = 0.3;
/** A practice run that starts at a boss is as dangerous as after this many minutes, with a boost from this many crates. */
export const REHEARSAL = { minutes: 5, crates: 12 };

/** What an enemy's health counts as for effects that take or give a share of it. Bosses have far more than anyone else. */
export const healthForShares = (kind: FoeKind, most: number): number => (isBoss(kind) ? (most * ENEMIES.brute.health) / FOES[kind].health : most);

export const CRATE_CHOICES = 3;
export const CRATE_SECONDS = 1.2;
export const EXIT_SECONDS = 3;
/** How near the middle of a crate or an exit you have to stay. */
export const CRATE_REACH = 60;
export const EXIT_REACH = 75;
/** Scrap you can have instead of a boost, as a multiple of the stretch's. */
export const SCRAP_INSTEAD = 15;
/** Coming this near a crate brings out its guards. */
export const GUARD_DISTANCE = 420;
/** Scrap flies to you from this near. Modules are heavy, so you have to walk over them. */
export const SCRAP_REACH = 110;
export const MODULE_REACH = 30;
