import { graded } from '../pipeline/graded.ts';
import type { BossKind } from './bosses.ts';
import type { Stretch } from './levels.ts';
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

/** The best odds of a rare and an epic, however long you stay. */
const BEST_CHANCES = { rare: 0.4, epic: 0.08 };

const pick = <T>(items: readonly T[], random: () => number): T => items[Math.floor(random() * items.length)];

/** `danger` is 1 at first, and raises the odds of better tiers as it grows. */
export function rollFound({ modules, tiers }: Pick<Stretch, 'modules' | 'tiers'>, random: () => number, danger = 1): Found {
  const module = pick(modules, random);
  const epic = Math.min(BEST_CHANCES.epic, tiers.epic * danger);
  const rare = Math.min(BEST_CHANCES.rare, tiers.rare * danger);
  const roll = random();
  const tier = roll < epic ? 'epic' : roll < epic + rare ? 'rare' : 'common';
  return { module, tier };
}

/** The bosses that leave legendaries, and which one is theirs. */
export const OWN_LEGENDARY: Readonly<Partial<Record<BossKind, ModuleId>>> = { hive: 'siphon', kiln: 'sunheart', ram: 'singularity-barrel' };
/** How often a boss leaves a legendary, once you have one. */
const LEGENDARY_CHANCE = 1 / 3;

/** Left by any boss, but only from this Threat on. */
export const FROM_THREAT: Readonly<Partial<Record<ModuleId, number>>> = { 'echo-chamber': 3 };

/** What a boss could still leave: its own first. Those that belong to nobody yet come after that. */
export function legendariesFrom(boss: BossKind, have: readonly ModuleId[], threat = 1): ModuleId[] {
  const own = OWN_LEGENDARY[boss];
  if (own && !have.includes(own)) return [own];
  const taken = Object.values(OWN_LEGENDARY);
  return LEGENDARIES.filter((module) => {
    if (taken.includes(module) || have.includes(module)) return false;
    const from = FROM_THREAT[module];
    return from === undefined ? own !== undefined : threat >= from;
  });
}

/** What a boss leaves behind. Your first is certain, and none ever turns up twice. */
export function rollLegendary(boss: BossKind, have: readonly ModuleId[], random: () => number, threat = 1): ModuleId | null {
  const left = legendariesFrom(boss, have, threat);
  if (left.length === 0 || (have.length > 0 && random() >= LEGENDARY_CHANCE)) return null;
  return pick(left, random);
}

/** Carried modules slow you down by this share of what they weigh when worn. */
const CARRIED_SHARE = 0.22;

export function carriedWeight(modules: readonly Found[]): number {
  return modules.reduce((sum, { module, tier }) => sum + graded(MODULES[module], gradeOf(tier)).weight, 0) * CARRIED_SHARE;
}
