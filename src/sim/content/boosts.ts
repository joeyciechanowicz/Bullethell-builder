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

/** What each level adds. */
export const BOOST = {
  overclock: 0.2,
  heavyRounds: 0.25,
  twinShot: 0.3,
  /** How far to the side the second shot goes, in radians. */
  twinAngle: 0.14,
  /** Enemies each shot goes through. */
  drill: 1,
  coolant: 0.4,
  plating: 0.2,
  lightFeet: 0.12,
  patchUp: 40,
  stoke: 0.7,
  deepFreeze: 0.5,
  /** Of every explosion. */
  wideBlasts: 0.2,
  /** Enemies that lightning jumps to. */
  chain: 1,
  catalyst: 0.5,
} as const;

const percent = (share: number) => `${Math.round(share * 100)}%`;

export const BOOSTS = {
  overclock: { name: 'Overclock', family: 'gun', text: (n) => `Your whole gun runs ${percent(BOOST.overclock * n)} faster` },
  'heavy-rounds': { name: 'Heavy rounds', family: 'gun', text: (n) => `Shots deal ${percent(BOOST.heavyRounds * n)} more damage` },
  'twin-shot': { name: 'Twin shot', family: 'gun', text: (n) => `Fires a second shot beside the first, with ${percent(BOOST.twinShot * n)} of its damage` },
  drill: { name: 'Drill', family: 'gun', text: (n) => `Shots go through ${n === 1 ? 'one more enemy' : `${n} more enemies`}` },
  coolant: { name: 'Coolant', family: 'body', text: (n) => `Your gun sheds heat ${percent(BOOST.coolant * n)} faster` },
  plating: { name: 'Plating', family: 'body', text: (n) => `Hits hurt you ${percent(BOOST.plating * n)} less` },
  'light-feet': { name: 'Light feet', family: 'body', text: (n) => `You move ${percent(BOOST.lightFeet * n)} faster` },
  'patch-up': { name: 'Patch up', family: 'body', once: true, text: () => `Restores ${BOOST.patchUp} health now` },
  stoke: { name: 'Stoke', family: 'fire', text: (n) => `Your fire burns ${percent(BOOST.stoke * n)} hotter` },
  'deep-freeze': { name: 'Deep freeze', family: 'cold', text: (n) => `Your shots are ${percent(BOOST.deepFreeze * n)} colder, so enemies stay slow for longer` },
  'wide-blasts': { name: 'Wide blasts', family: 'blast', text: (n) => `Your explosions reach ${percent(BOOST.wideBlasts * n)} further` },
  chain: { name: 'Chain', family: 'shock', text: (n) => `Your lightning jumps to ${n === 1 ? 'one more enemy' : `${n} more enemies`}` },
  catalyst: { name: 'Catalyst', family: 'mix', text: (n) => `Everything you make of your effects is ${percent(BOOST.catalyst * n)} stronger` },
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
/** Modules that work better hot, which cooling would spoil. */
export const HEAT_LOVERS: readonly ModuleId[] = ['furnace-accelerator', 'heat-feeder', 'heat-engine'];
