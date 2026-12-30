import { graded } from '../pipeline/graded.ts';
import { LEGENDARIES, MODULES, type ModuleId } from './modules.ts';

export const TIERS = ['common', 'rare', 'epic'] as const;
export type Tier = (typeof TIERS)[number];
export const STARS = 5;

/** Every upgrade is one grade up: 0 is a new common with 1 star, and 5 a rare with 1 star. */
export const gradeOf = (tier: Tier, stars = 1): number => TIERS.indexOf(tier) * STARS + stars - 1;
export const tierOf = (grade: number): Tier => TIERS[Math.floor(grade / STARS)];
export const starsOf = (grade: number): number => (grade % STARS) + 1;

/** Duplicates of the same tier that go into each upgrade. */
export const SPARES_PER_STAR = 3;
/** What a new module of each tier is worth as a duplicate, in new commons: as much as it takes to make one. */
export const WORTH: Readonly<Record<Tier, number>> = { common: 1, rare: 16, epic: 256 };
/** What the upgrade from this grade takes, in new commons. */
export const starWorth = (grade: number): number => SPARES_PER_STAR * WORTH[tierOf(grade)];
/** What a module of this grade is worth, in new commons. */
export const worthOf = (grade: number): number => WORTH[tierOf(grade)] + (starsOf(grade) - 1) * starWorth(grade);
/** Scrap for each upgrade, by the tier it starts from. */
export const STAR_COST: Readonly<Record<Tier, number>> = { common: 30, rare: 150, epic: 600 };
/** Scrap for a duplicate of a module that has nothing left to gain. */
export const SCRAP_VALUE: Readonly<Record<Tier, number>> = { common: 5, rare: 40, epic: 200 };

/** A module lying around, or on its way home. */
export interface Found {
  module: ModuleId;
  tier: Tier;
}

/** Anything a pickup can be. */
export interface Prize {
  module: ModuleId;
  tier: Tier | 'legendary';
}

/** What everyone begins with: enough for the simplest gun and shield. */
export const STARTING_SET: readonly ModuleId[] = ['feeder', 'generator', 'accelerator', 'scatter-muzzle', 'radiator', 'collector', 'absorber'];

/** What each zone adds to the zones before it. Conduits are never loot, as everyone has plenty. */
export const FOUND_FROM: readonly (readonly ModuleId[])[] = [
  [...STARTING_SET, 'splitter', 'merger', 'gate', 'heat-pipe', 'coolant-pump', 'long-barrel', 'mine-layer', 'heat-feeder', 'deflector'],
  ['heavy-feeder', 'igniter', 'chiller', 'compressor', 'crossover', 'overflow-valve', 'heat-sink', 'delay-coil', 'reflector'],
  ['rail-barrel', 'nova-ring', 'warhead', 'resonator', 'furnace-accelerator', 'heat-engine', 'pulse-emitter'],
];

/** How often a zone gives one of its own modules, rather than one from an earlier zone. */
const OWN_SHARE = 0.55;
/** How often it is the module you set out to find, in the zones that have it. */
const WANTED_SHARE = 0.4;

/** The best odds of a rare and an epic, however long you stay. */
const BEST_CHANCES = { rare: 0.4, epic: 0.08 };

/** Chance of each tier, by zone. */
const TIER_CHANCES: readonly Readonly<Record<Tier, number>>[] = [
  { common: 1, rare: 0, epic: 0 },
  { common: 0.88, rare: 0.12, epic: 0 },
  { common: 0.62, rare: 0.24, epic: 0.045 },
];

const pick = <T>(items: readonly T[], random: () => number): T => items[Math.floor(random() * items.length)];

/** The first zone a module is found in, or -1 for one that is never loot. */
export const zoneOf = (module: ModuleId): number => FOUND_FROM.findIndex((modules) => modules.includes(module));

/** `danger` is 1 at first, and raises the odds of better tiers as it grows. */
export function rollFound(zone: number, wanted: ModuleId | null, random: () => number, danger = 1): Found {
  let module: ModuleId;
  if (wanted && zoneOf(wanted) >= 0 && zoneOf(wanted) <= zone && random() < WANTED_SHARE) module = wanted;
  else {
    const from = zone === 0 || random() < OWN_SHARE ? zone : Math.floor(random() * zone);
    module = pick(FOUND_FROM[from], random);
  }
  const epic = Math.min(BEST_CHANCES.epic, TIER_CHANCES[zone].epic * danger);
  const rare = Math.min(BEST_CHANCES.rare, TIER_CHANCES[zone].rare * danger);
  const roll = random();
  const tier = roll < epic ? 'epic' : roll < epic + rare ? 'rare' : 'common';
  return { module, tier };
}

/** How often a boss leaves a legendary, once you have one. */
const LEGENDARY_CHANCE = 1 / 3;

/** What a boss leaves behind. Your first is certain, and none ever turns up twice. */
export function rollLegendary(have: readonly ModuleId[], random: () => number): ModuleId | null {
  const left = LEGENDARIES.filter((module) => !have.includes(module));
  if (left.length === 0 || (have.length > 0 && random() >= LEGENDARY_CHANCE)) return null;
  return pick(left, random);
}

/** Carried modules slow you down by this share of what they weigh when worn. */
const CARRIED_SHARE = 0.22;

export function carriedWeight(modules: readonly Found[]): number {
  return modules.reduce((sum, { module, tier }) => sum + graded(MODULES[module], gradeOf(tier)).weight, 0) * CARRIED_SHARE;
}
