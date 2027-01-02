import type { Haul } from './combat/expedition.ts';
import { type ClusterId, CLUSTERS, isLootModule, LEVEL_IDS, levelBefore, type LevelId, LEVELS } from './content/levels.ts';
import { gradeOf, SCRAP_VALUE, STAR_COST, starWorth, STARTING_SET, type Tier, TIERS, tierOf, WORTH, worthOf } from './content/loot.ts';
import { isLegendary, MODULES, type ModuleId } from './content/modules.ts';
import { BEST_GRADE } from './content/tuning.ts';
import { FIRST_SUIT, type Price, SUIT_PARTS, SUIT_PRICES, type SuitLevels, type SuitPart } from './content/suit-parts.ts';
import { RESET_REFUND, RESET_SCRAP, TRAIT_COSTS } from './content/traits.ts';
import type { Breakthrough, Build, GridKind, Placement, Trait } from './pipeline/types.ts';

/** How far a module has come. Every copy you place is at this level. */
export interface Level {
  grade: number;
  /** What its duplicates add up to, in new commons, less what upgrades have used. */
  spare: number;
}

/** Everything you have: what you began with and what you brought home. */
export interface Loot {
  scrap: number;
  cores: number;
  /** Once found, a module can be placed as often as it fits. */
  modules: Partial<Record<ModuleId, Level>>;
  /** Those you have found. */
  legendaries: readonly ModuleId[];
  /** The upgrades chosen for each legendary, in order. */
  traits: Partial<Record<ModuleId, readonly Trait[]>>;
  /** The module you are hunting for, which crates then have parts for. */
  hunted?: ModuleId | null;
  /** How far each part of the suit has come. */
  suit: SuitLevels;
  /** The highest Threat at which you beat each level: its boss, and then the way home. */
  beaten: Readonly<Partial<Record<LevelId, number>>>;
}

export function startingLoot(): Loot {
  return withStartingSet({ scrap: 0, cores: 0, modules: {}, legendaries: [], traits: {}, hunted: null, suit: FIRST_SUIT, beaten: {} });
}

/** Adds whatever is missing of the modules everyone begins with. */
export function withStartingSet(loot: Loot): Loot {
  const modules = { ...loot.modules };
  for (const module of STARTING_SET) modules[module] ??= { grade: 0, spare: 0 };
  return { ...loot, modules };
}

/** The level after finding one more. The better of the two counts, and the other goes towards raising it. */
export function withCopy(level: Level | undefined, grade: number): Level {
  if (!level) return { grade, spare: 0 };
  const [worse, better] = [level.grade, grade].sort((a, b) => a - b);
  return { grade: better, spare: level.spare + worthOf(worse) };
}

export function bank(loot: Loot, haul: Haul): Loot {
  const modules = { ...loot.modules };
  let scrap = loot.scrap + haul.scrap;
  for (const { module, tier } of haul.modules) {
    const had = modules[module];
    // Nothing left to raise, so it is only good for scrap.
    if (had && had.spare >= worthOf(BEST_GRADE) - worthOf(had.grade)) scrap += SCRAP_VALUE[tier];
    else modules[module] = withCopy(had, gradeOf(tier));
  }
  const legendaries = haul.legendary && !loot.legendaries.includes(haul.legendary) ? [...loot.legendaries, haul.legendary] : loot.legendaries;
  const beaten = haul.boss && !hasBeaten(loot, haul) ? { ...loot.beaten, [haul.level]: haul.threat } : loot.beaten;
  return { ...loot, modules, legendaries, scrap, cores: loot.cores + haul.cores, beaten };
}

/** A level, and how hard it is made. */
export interface Place {
  level: LevelId;
  threat: number;
}

export const hasBeaten = (loot: Loot, { level, threat }: Place): boolean => (loot.beaten[level] ?? 0) >= threat;

/** The highest Threat a cluster can be played at: one more than all of it has been beaten at. */
export function openThreat(loot: Loot, cluster: ClusterId): number {
  const { levels } = CLUSTERS.find(({ id }) => id === cluster)!;
  return 1 + Math.min(...levels.map((level) => loot.beaten[level] ?? 0));
}

/** Each level opens once the one before it is beaten. At a higher Threat, all of a cluster opens at once. */
export function isOpen(loot: Loot, { level, threat }: Place): boolean {
  if (threat > 1) return threat <= openThreat(loot, LEVELS[level].cluster);
  const before = levelBefore(level);
  return !before || loot.beaten[before] !== undefined || loot.beaten[level] !== undefined;
}

/** Where to go next: whatever is left of this cluster at this Threat, then new levels, then more Threat. */
export function nextPlace(loot: Loot, { level, threat }: Place = { level: LEVEL_IDS[0], threat: 1 }): Place {
  const { cluster } = LEVELS[level];
  const mates = CLUSTERS.find(({ id }) => id === cluster)!.levels;
  const left = mates.find((id) => !hasBeaten(loot, { level: id, threat }));
  if (left) return { level: left, threat };
  const unseen = LEVEL_IDS.find((id) => loot.beaten[id] === undefined);
  return unseen ? { level: unseen, threat: 1 } : { level: mates[0], threat: openThreat(loot, cluster) };
}

/** Whether you can build with it. Modules that are never loot, such as conduits, are there for everyone. */
export function owned(loot: Loot, module: ModuleId): boolean {
  if (isLegendary(module)) return loot.legendaries.includes(module);
  return !isLootModule(module) || loot.modules[module] !== undefined;
}

export function gradeIn(loot: Loot, module: ModuleId): number {
  return loot.modules[module]?.grade ?? 0;
}

/** Everything done to a module so far. */
export function upgradesOf(loot: Loot, module: ModuleId): Pick<Placement, 'grade' | 'traits'> {
  return { grade: gradeIn(loot, module), traits: loot.traits[module] };
}

/** Modules in a build that you have yet to find. */
export function missing(loot: Loot, build: Build): ModuleId[] {
  return [...new Set(build.placements.map((p) => p.module as ModuleId))].filter((module) => !owned(loot, module));
}

type Builds = Readonly<Record<GridKind, Build>>;

/** These builds with every module at the level you have it. */
export function wear(loot: Loot, { gun, shield }: Builds): Builds {
  const fill = (build: Build): Build => ({
    ...build,
    placements: build.placements.map((p) => ({ ...p, ...upgradesOf(loot, p.module as ModuleId) })),
  });
  return { gun: fill(gun), shield: fill(shield) };
}

/** How far a module is on its way to its next breakthrough. */
export interface Road {
  tier: Tier;
  breakthrough: Breakthrough;
  /** How much of what it takes you have found, from 0 to 1. */
  progress: number;
}

/** The way to the next breakthrough, or null if it has had both. */
export function roadAhead(loot: Loot, module: ModuleId): Road | null {
  const level = loot.modules[module];
  if (!level) return null;
  const next = TIERS.indexOf(tierOf(level.grade)) + 1;
  const breakthrough = MODULES[module].breakthroughs?.[next - 1];
  if (!breakthrough) return null;
  const [from, to] = [WORTH[TIERS[next - 1]], WORTH[TIERS[next]]];
  return { tier: TIERS[next], breakthrough, progress: Math.min(1, (worthOf(level.grade) + level.spare - from) / (to - from)) };
}

/** A module that can now have a breakthrough it couldn't before. */
export interface Arrival extends Omit<Road, 'progress'> {
  module: ModuleId;
  /** Whether it has it already, as a copy of that tier was found. Otherwise upgrades will get it there. */
  learned: boolean;
}

/** Breakthroughs that what you found has brought within reach. */
export function arrivals(before: Loot, after: Loot): Arrival[] {
  return (Object.keys(after.modules) as ModuleId[]).flatMap((module) => {
    const [had, has] = [roadAhead(before, module), roadAhead(after, module)];
    if (has && has.progress >= 1 && !(had && had.tier === has.tier && had.progress >= 1)) return { module, tier: has.tier, breakthrough: has.breakthrough, learned: false };
    const tiers = TIERS.indexOf(tierOf(gradeIn(after, module)));
    const breakthrough = MODULES[module].breakthroughs?.[tiers - 1];
    return breakthrough && tiers > TIERS.indexOf(tierOf(gradeIn(before, module))) ? { module, tier: TIERS[tiers], breakthrough, learned: true } : [];
  });
}

/** Starts hunting for a module, or stops with null. */
export const hunt = (loot: Loot, hunted: ModuleId | null): Loot => ({ ...loot, hunted });

/** What the next upgrade of a module takes. */
export interface Step {
  /** The grade it reaches. */
  to: number;
  scrap: number;
  /** How much of the duplicates it needs are there, from 0 to 1. */
  progress: number;
  /** Any one of these would do. Empty once there are enough duplicates. */
  short: { tier: (typeof TIERS)[number]; count: number }[];
}

/** The next upgrade, or null if there is none. */
export function nextStep(loot: Loot, module: ModuleId): Step | null {
  const level = loot.modules[module];
  if (!level || level.grade >= BEST_GRADE) return null;
  const tier = tierOf(level.grade);
  const needs = starWorth(level.grade);
  const lacking = Math.max(0, needs - level.spare);
  const tiers = lacking === 0 ? [] : TIERS.slice(Math.max(0, TIERS.indexOf(tier) - 1), TIERS.indexOf(tier) + 1).reverse();
  return {
    to: level.grade + 1,
    scrap: STAR_COST[tier],
    progress: Math.min(1, level.spare / needs),
    short: tiers.map((tier) => ({ tier, count: Math.ceil(lacking / WORTH[tier]) })),
  };
}

export function canTake(loot: Loot, step: Step): boolean {
  return step.short.length === 0 && loot.scrap >= step.scrap;
}

/** Modules you could raise by a star right now, though maybe not all of them, as they share the scrap. */
export const readyModules = (loot: Loot): ModuleId[] =>
  (Object.keys(loot.modules) as ModuleId[]).filter((id) => {
    const step = nextStep(loot, id);
    return step !== null && canTake(loot, step);
  });

/** Which kinds of upgrades you can afford at least one of. */
export const readyUpgrades = (loot: Loot) => ({
  modules: readyModules(loot).length > 0,
  legendary: loot.legendaries.some((id) => (traitCost(loot.traits[id] ?? []) ?? Infinity) <= loot.cores),
  suit: SUIT_PARTS.some((part) => canImprove(loot, part)),
});

/** Raises a module by one star. Changes nothing if you can't afford it. */
export function upgrade(loot: Loot, module: ModuleId): Loot {
  const step = nextStep(loot, module);
  const level = loot.modules[module];
  if (!step || !level || !canTake(loot, step)) return loot;
  const raised = { grade: step.to, spare: level.spare - starWorth(level.grade) };
  return { ...loot, scrap: loot.scrap - step.scrap, modules: { ...loot.modules, [module]: raised } };
}

/** Cores for the next upgrade of a legendary, or null if it has had them all. */
export const traitCost = (traits: readonly Trait[]): number | null => TRAIT_COSTS[traits.length] ?? null;

/** Upgrades a legendary for good. Changes nothing if you can't afford it. */
export function addTrait(loot: Loot, module: ModuleId, trait: Trait): Loot {
  const traits = loot.traits[module] ?? [];
  const cost = traitCost(traits);
  if (!loot.legendaries.includes(module) || cost === null || loot.cores < cost) return loot;
  return { ...loot, cores: loot.cores - cost, traits: { ...loot.traits, [module]: [...traits, trait] } };
}

/** What starting a legendary over takes, and gives back. */
export function resetTerms(traits: readonly Trait[]): { scrap: number; cores: number; spent: number } {
  const spent = TRAIT_COSTS.slice(0, traits.length).reduce((sum, cost) => sum + cost, 0);
  return { scrap: RESET_SCRAP, cores: Math.floor(spent * RESET_REFUND), spent };
}

/** Takes every upgrade off a legendary again. */
export function resetTraits(loot: Loot, module: ModuleId): Loot {
  const { [module]: traits = [], ...rest } = loot.traits;
  const { scrap, cores } = resetTerms(traits);
  if (traits.length === 0 || loot.scrap < scrap) return loot;
  return { ...loot, scrap: loot.scrap - scrap, cores: loot.cores + cores, traits: rest };
}

/** What the next upgrade of a part of the suit costs, or null if there is none. */
export const suitPrice = (loot: Loot, part: SuitPart): Price | null => SUIT_PRICES[part][loot.suit[part]] ?? null;

export function canImprove(loot: Loot, part: SuitPart): boolean {
  const price = suitPrice(loot, part);
  return price !== null && loot.scrap >= price.scrap && loot.cores >= price.cores;
}

/** Upgrades one part of the suit. Changes nothing if you can't afford it. */
export function improveSuit(loot: Loot, part: SuitPart): Loot {
  const price = suitPrice(loot, part);
  if (!price || !canImprove(loot, part)) return loot;
  return { ...loot, scrap: loot.scrap - price.scrap, cores: loot.cores - price.cores, suit: { ...loot.suit, [part]: loot.suit[part] + 1 } };
}
