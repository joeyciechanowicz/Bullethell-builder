import type { Element } from './effects.ts';
import type { ModuleId } from './modules.ts';

export const BOOST_LEVELS = 3;

/** Boosts for an element only come to those whose gun has it, and `mix` to those who combine them. */
export type Family = 'gun' | 'body' | Element | 'mix';

export interface BoostDef {
  name: string;
  family: Family;
  /** What it does at a level. */
  text(level: number): string;
  /** Happens once when taken, so there is no level to keep. */
  once?: boolean;
}

/**
 * What each level adds. Small on purpose: crates help a good gun along, and never stand in for one. None of them
 * cools the gun, as keeping it cool is what building it is about.
 */
export const BOOST = {
  overclock: 0.1,
  heavyRounds: 0.12,
  twinShot: 0.12,
  /** How far to the side the second shot goes, in radians. */
  twinAngle: 0.14,
  /** Enemies each shot goes through. */
  drill: 1,
  plating: 0.1,
  lightFeet: 0.08,
  patchUp: 35,
  stoke: 0.25,
  deepFreeze: 0.3,
  /** Of every explosion. */
  wideBlasts: 0.12,
  /** Enemies that lightning jumps to. */
  chain: 1,
  catalyst: 0.2,
} as const;

const percent = (share: number) => `${Math.round(share * 100)}%`;

export const BOOSTS = {
  overclock: { name: 'Overclock', family: 'gun', text: (n) => `+${percent(BOOST.overclock * n)} gun speed` },
  'heavy-rounds': { name: 'Heavy rounds', family: 'gun', text: (n) => `+${percent(BOOST.heavyRounds * n)} damage` },
  'twin-shot': { name: 'Twin shot', family: 'gun', text: (n) => `+1 shot at ${percent(BOOST.twinShot * n)} damage` },
  drill: { name: 'Drill', family: 'gun', text: (n) => `Pierces +${BOOST.drill * n}` },
  plating: { name: 'Plating', family: 'body', text: (n) => `−${percent(BOOST.plating * n)} damage taken` },
  'light-feet': { name: 'Light feet', family: 'body', text: (n) => `+${percent(BOOST.lightFeet * n)} move speed` },
  'patch-up': { name: 'Patch up', family: 'body', once: true, text: () => `+${BOOST.patchUp} health` },
  stoke: { name: 'Stoke', family: 'fire', text: (n) => `+${percent(BOOST.stoke * n)} burn` },
  'deep-freeze': { name: 'Deep freeze', family: 'cold', text: (n) => `+${percent(BOOST.deepFreeze * n)} chill` },
  'wide-blasts': { name: 'Wide blasts', family: 'blast', text: (n) => `+${percent(BOOST.wideBlasts * n)} blast radius` },
  chain: { name: 'Chain', family: 'shock', text: (n) => `+${BOOST.chain * n} lightning jumps` },
  catalyst: { name: 'Catalyst', family: 'mix', text: (n) => `+${percent(BOOST.catalyst * n)} mix strength` },
} as const satisfies Record<string, BoostDef>;

export type BoostId = keyof typeof BOOSTS;
export const BOOST_IDS = Object.keys(BOOSTS) as BoostId[];

/** Where each element comes from. */
export const SOURCES: Readonly<Record<Element, readonly ModuleId[]>> = {
  fire: ['igniter'],
  cold: ['chiller'],
  blast: ['warhead', 'mine-layer', 'nova-ring'],
  shock: ['arc-coil'],
};

/** Chance that a crate offers two levels at once, by zone. */
export const DOUBLE_CHANCE = [0, 0.25, 0.5];

/** Barrels whose shots fly, and so can go through something. */
export const FLYING: readonly ModuleId[] = ['long-barrel', 'scatter-muzzle', 'rail-barrel'];
