import type { Haul } from './combat/expedition.ts';
import { gradeOf, SCRAP_VALUE, SPARES_PER_STAR, STAR_COST, STARTING_SET, tierOf, zoneOf } from './content/loot.ts';
import type { ModuleId } from './content/modules.ts';
import { BEST_GRADE } from './content/tuning.ts';
import type { Build, GridKind } from './pipeline/types.ts';

/** Everything you own: what you began with and what you brought home. */
export interface Loot {
  scrap: number;
  cores: number;
  /** How many of each module, by grade, placed or not. */
  modules: Partial<Record<ModuleId, readonly number[]>>;
  /** What the last expedition was looking for. */
  wanted: ModuleId | null;
}

export function startingLoot(): Loot {
  return withStartingSet({ scrap: 0, cores: 0, modules: {}, wanted: null });
}

export function withStartingSet(loot: Loot): Loot {
  return addModules(loot, Object.entries(STARTING_SET).flatMap(([module, count]) => Array(count).fill({ module, tier: 'common' })));
}

export function bank(loot: Loot, haul: Haul): Loot {
  return { ...addModules(loot, haul.modules), scrap: loot.scrap + haul.scrap, cores: loot.cores + haul.cores };
}

function addModules(loot: Loot, found: Haul['modules']): Loot {
  const modules = { ...loot.modules };
  for (const { module, tier } of found) {
    modules[module] = added(modules[module], gradeOf(tier), 1);
  }
  return { ...loot, modules };
}

function added(counts: readonly number[] = NONE, grade: number, count: number): number[] {
  return counts.map((had, i) => (i === grade ? had + count : had));
}

const NONE: readonly number[] = Array(BEST_GRADE + 1).fill(0);

/** The grade of every copy you own, best first. */
export function copies(loot: Loot, module: ModuleId): number[] {
  return (loot.modules[module] ?? NONE).flatMap((count, grade) => Array<number>(count).fill(grade)).reverse();
}

/** Copies you own, of any grade. Modules that are never loot, such as conduits, never run out. */
export function owned(loot: Loot, module: ModuleId): number {
  if (zoneOf(module) < 0) return Infinity;
  return (loot.modules[module] ?? NONE).reduce((sum, count) => sum + count, 0);
}

export function placedCount(module: ModuleId, builds: readonly Build[]): number {
  return builds.reduce((sum, { placements }) => sum + placements.filter((p) => p.module === module).length, 0);
}

export interface Shortage {
  module: ModuleId;
  /** How many more you would need. */
  count: number;
}

/** What these builds use beyond what you own, when worn together. */
export function shortages(loot: Loot, builds: readonly Build[]): Shortage[] {
  const used = new Set(builds.flatMap((b) => b.placements.map((p) => p.module as ModuleId)));
  return [...used]
    .map((module) => ({ module, count: placedCount(module, builds) - owned(loot, module) }))
    .filter((s) => s.count > 0);
}

type Builds = Readonly<Record<GridKind, Build>>;

/** Puts your best copies in these builds, the gun's first. Anything you lack counts as new. */
export function wear(loot: Loot, { gun, shield }: Builds): Builds {
  const spares = new Map<string, number[]>();
  const fill = (build: Build): Build => ({
    ...build,
    placements: build.placements.map((p) => {
      if (!spares.has(p.module)) spares.set(p.module, copies(loot, p.module as ModuleId));
      return { ...p, grade: spares.get(p.module)!.shift() ?? 0 };
    }),
  });
  return { gun: fill(gun), shield: fill(shield) };
}

/** What one upgrade takes. */
export interface Step {
  /** The grade it reaches. */
  to: number;
  /** Grades of the copies it uses up, worst first. */
  uses: number[];
  scrap: number;
  /** Copies of the same tier still to find. */
  missing: number;
  /** Copies to take off the grid first, or your gun and shield would come up short. */
  inUse: number;
}

/**
 * The next upgrade for a copy of this grade, or null if there is none. It never uses up a copy better
 * than the one being upgraded.
 */
export function nextStep(loot: Loot, module: ModuleId, grade: number, placed: number): Step | null {
  if (grade >= BEST_GRADE) return null;
  const tier = tierOf(grade);
  const same = copies(loot, module).filter((g) => tierOf(g) === tier && g <= grade).reverse();
  // The last is the one to upgrade.
  const uses = same.slice(0, -1).slice(0, SPARES_PER_STAR);
  const free = Math.max(0, owned(loot, module) - placed);
  return { to: grade + 1, uses, scrap: STAR_COST[tier], missing: SPARES_PER_STAR - uses.length, inUse: Math.max(0, SPARES_PER_STAR - free) };
}

export function canTake(loot: Loot, step: Step): boolean {
  return step.missing === 0 && step.inUse === 0 && loot.scrap >= step.scrap;
}

/** Upgrades one copy of this grade. Changes nothing if you can't afford it. */
export function upgrade(loot: Loot, module: ModuleId, grade: number, placed: number): Loot {
  const step = nextStep(loot, module, grade, placed);
  if (!step || !canTake(loot, step) || !loot.modules[module]?.[grade]) return loot;
  let counts = added(added(loot.modules[module], grade, -1), step.to, 1);
  for (const used of step.uses) counts = added(counts, used, -1);
  return { ...loot, scrap: loot.scrap - step.scrap, modules: { ...loot.modules, [module]: counts } };
}

/** The grade of your worst copy, if you have one to spare. */
export function worstSpare(loot: Loot, module: ModuleId, placed: number): number | null {
  return owned(loot, module) > placed ? (copies(loot, module).at(-1) ?? null) : null;
}

/** Turns your worst spare copy into scrap. */
export function breakDown(loot: Loot, module: ModuleId, placed: number): Loot {
  const grade = worstSpare(loot, module, placed);
  if (grade === null) return loot;
  const modules = { ...loot.modules, [module]: added(loot.modules[module], grade, -1) };
  return { ...loot, scrap: loot.scrap + SCRAP_VALUE[tierOf(grade)], modules };
}
