import type { ModuleId } from './modules.ts';

export const BOOST_LEVELS = 3;

export type Family = 'gun' | 'fire' | 'frost' | 'blast' | 'shock' | 'body' | 'pair';

export interface BoostDef {
  name: string;
  family: Family;
  /** What it does at a level. */
  text(level: number): string;
  /** Happens once when taken, so there is no level to keep. */
  once?: boolean;
  /** Only for those who have both of these. It has a single level. */
  pair?: readonly [string, string];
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
  /** Burn, as a share of a shot's damage. */
  embers: 0.3,
  /** Burn passed on, as a share of the health of whatever died. */
  wildfire: 0.25,
  wildfireReach: 130,
  wildfireTargets: 3,
  /** Chill for each point of damage. */
  coldRounds: 0.08,
  brittle: 0.25,
  /** Blast damage, as a share of the health of whatever died. */
  volatile: 0.15,
  volatileReach: 85,
  /** What jumps on to others, as a share of a hit. Armour doesn't stop it. */
  arc: 0.25,
  arcTargets: 2,
  arcReach: 120,
  /** Each shock, as a share of the full health of everything it reaches. */
  static: 0.1,
  staticReach: 130,
  /** Enemies within reach, times seconds, that build up to a shock. */
  staticFull: 12,
  /** More enemies than this don't build it up any faster. */
  staticMost: 10,
  coolant: 0.4,
  plating: 0.2,
  lightFeet: 0.12,
  patchUp: 40,
  /** Burn from each arc, as a share of its damage. */
  plasma: 1,
  /** Multiplies the blast of slowed enemies. */
  shatter: 2,
  /** One in this many shots also strikes everything near you, with this share of its damage. */
  stormEvery: 10,
  storm: 0.5,
  stormReach: 220,
} as const;

const percent = (share: number) => `${Math.round(share * 100)}%`;

export const BOOSTS = {
  overclock: { name: 'Overclock', family: 'gun', text: (n) => `Your whole gun runs ${percent(BOOST.overclock * n)} faster` },
  'heavy-rounds': { name: 'Heavy rounds', family: 'gun', text: (n) => `Shots deal ${percent(BOOST.heavyRounds * n)} more damage` },
  'twin-shot': { name: 'Twin shot', family: 'gun', text: (n) => `Fires a second shot beside the first, with ${percent(BOOST.twinShot * n)} of its damage` },
  drill: { name: 'Drill', family: 'gun', text: (n) => `Shots go through ${n === 1 ? 'one more enemy' : `${n} more enemies`}` },
  embers: { name: 'Embers', family: 'fire', text: (n) => `Shots add ${percent(BOOST.embers * n)} of their damage as burn` },
  wildfire: { name: 'Wildfire', family: 'fire', text: (n) => `Burning enemies that die set ${BOOST.wildfireTargets} others on fire, for ${percent(BOOST.wildfire * n)} of their health` },
  'cold-rounds': { name: 'Cold rounds', family: 'frost', text: (n) => ['Shots slow enemies a little', 'Shots slow enemies', 'Shots slow enemies a lot'][n - 1] },
  brittle: { name: 'Brittle', family: 'frost', text: (n) => `Slowed enemies take ${percent(BOOST.brittle * n)} more damage` },
  volatile: { name: 'Volatile', family: 'blast', text: (n) => `Enemies explode when they die, for ${percent(BOOST.volatile * n)} of their health` },
  arc: { name: 'Arc', family: 'shock', text: (n) => `${percent(BOOST.arc * n)} of each hit jumps to ${BOOST.arcTargets} enemies nearby, through armour` },
  static: { name: 'Static', family: 'shock', text: (n) => `Being near enemies builds up a shock that takes ${percent(BOOST.static * n)} of their health` },
  coolant: { name: 'Coolant', family: 'body', text: (n) => `Your gun sheds heat ${percent(BOOST.coolant * n)} faster` },
  plating: { name: 'Plating', family: 'body', text: (n) => `Hits hurt you ${percent(BOOST.plating * n)} less` },
  'light-feet': { name: 'Light feet', family: 'body', text: (n) => `You move ${percent(BOOST.lightFeet * n)} faster` },
  'patch-up': { name: 'Patch up', family: 'body', once: true, text: () => `Restores ${BOOST.patchUp} health now` },
  plasma: { name: 'Plasma', family: 'pair', pair: ['arc', 'embers'], text: () => 'Arcs set enemies on fire, for as much as they hit' },
  shatter: { name: 'Shatter', family: 'pair', pair: ['cold-rounds', 'volatile'], text: () => 'Slowed enemies explode twice as hard' },
  storm: { name: 'Storm', family: 'pair', pair: ['arc', 'overclock'], text: () => `Every tenth shot also strikes everything near you, with ${percent(BOOST.storm)} of its damage` },
} as const satisfies Record<string, BoostDef>;

export type BoostId = keyof typeof BOOSTS;
export const BOOST_IDS = Object.keys(BOOSTS) as BoostId[];

/** The two boosts a pair is made of. Null for boosts that aren't one. */
export const halves = (id: BoostId): readonly [BoostId, BoostId] | null =>
  (BOOSTS[id] as BoostDef).pair as readonly [BoostId, BoostId] | undefined ?? null;
export const mostLevels = (id: BoostId): number => (halves(id) ? 1 : BOOST_LEVELS);
/** Crates in earlier zones than this hold no pairs. */
export const PAIRS_FROM = 1;

/** Chance that a crate offers two levels at once, by zone. */
export const DOUBLE_CHANCE = [0, 0.25, 0.5];

/** Barrels whose shots fly, and so can go through something. */
export const FLYING: readonly ModuleId[] = ['long-barrel', 'scatter-muzzle', 'rail-barrel'];
/** Modules that work better hot, which cooling would spoil. */
export const HEAT_LOVERS: readonly ModuleId[] = ['furnace-accelerator', 'heat-feeder', 'heat-engine'];
