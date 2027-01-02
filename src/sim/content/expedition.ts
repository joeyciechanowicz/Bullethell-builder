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
  cinder: { scrap: 2.5, module: 0.04 },
  bulwark: { scrap: 6, module: 0.15 },
  stalker: { scrap: 4, module: 0.07 },
};

/** While a boss is fighting, only this share of the usual enemies come. */
export const BOSS_QUIET = 0.3;
/** A practice run that starts at a boss is as dangerous as after this many minutes, with a boost from this many crates. */
export const REHEARSAL = { minutes: 5, crates: 12 };

/** What an enemy's health counts as for effects that take or give a share of it. Bosses have far more than anyone else. */
export const healthForShares = (kind: FoeKind, most: number): number => (isBoss(kind) ? (most * ENEMIES.brute.health) / FOES[kind].health : most);

/** Cracks in the ground that erupt every so often while you are near. `share` is how much of their health enemies lose. */
export const VENT = { radius: 85, seconds: 5, fuse: 1.2, damage: 17, share: 0.5, sight: 900 };
/** Molten bands right across the map. Each cools and flares up by turns. */
export const CHANNEL = {
  height: 120,
  /** Seconds it is safe, the last of them with a warning, and then seconds it is not. */
  safe: 3,
  warning: 0.9,
  hot: 1.9,
  /** For the player, every so many seconds. */
  damage: 9,
  every: 0.35,
  /** Burn for enemies, as a share of their health each second. */
  burn: 0.9,
};
/** Wrecks stop everyone, and every shot. */
export const WRECK = { smallest: 38, biggest: 78 };
/** Bands across the map that carry whatever is on them to a press at one end. */
export const BELT = {
  height: 150,
  speed: 85,
  /** From the wall to the middle of the press, and to where loot stops, just short of it. */
  press: 75,
  loot: 200,
  seconds: 2.6,
  radius: 80,
  fuse: 1.1,
  damage: 20,
  share: 0.8,
  sight: 900,
};
/** Carts that charge through wherever you are. `share` is how much of their health enemies in the way lose. */
export const CART = {
  seconds: 6.5,
  /** Shows its way for this long first. */
  aim: 1.15,
  radius: 38,
  speed: 800,
  /** How far off it starts, and how far it goes. */
  from: 620,
  way: 1350,
  damage: 24,
  share: 0.8,
};
/** Nobody can turn or stop quickly on ice, except in the snow around crates and exits. */
export const ICE = {
  /** Share of the difference between how fast you go and how fast you want to go that is made up each second. */
  grip: 2.4,
  /** You go this much faster on it. */
  speed: 1.2,
  /** How far snow reaches past where you have to wait. */
  snow: 80,
};
/** In the dark you see this far, and the gun only aims at whoever you can see. */
export const DARK = {
  sight: 250,
  /** Seconds you can see someone for after hitting them, or after they fire. Burning gives them away as well. */
  lit: 1.6,
};
/** Waves that run down the map with one gap in them. `share` is how much of their health enemies lose. */
export const PULSE = {
  seconds: 7.5,
  speed: 250,
  height: 34,
  gap: 230,
  /** How far off it starts, how far it goes, and how far from you the gap can be. */
  from: 640,
  way: 1500,
  stray: 210,
  damage: 22,
  share: 0.6,
};
/** Valves turn for as long as you stay near, and slowly turn back when you leave. */
export const VALVE = {
  reach: 115,
  seconds: 12,
  /** Seconds it loses in each second you are away. */
  slip: 0.35,
  /** Multiply how fast enemies come and how many there can be, while it turns. */
  rate: 2.6,
  most: 1.4,
  /** The steam that comes out at the end. It only hurts enemies. */
  steam: { radius: 340, share: 0.7 },
};

export const CRATE_CHOICES = 3;
/** The part in a crate is this much likelier to be a better one than what lies around, as it costs you a boost. */
export const PART_LUCK = 2;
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
