import type { Haul } from './combat/expedition.ts';
import { STARTING_SET, type Tier, TIERS, zoneOf } from './content/loot.ts';
import type { ModuleId } from './content/modules.ts';
import type { Build } from './pipeline/types.ts';

/** Everything you own: what you began with and what you brought home. */
export interface Loot {
  scrap: number;
  cores: number;
  /** How many of each module, by tier, placed or not. */
  modules: Partial<Record<ModuleId, Record<Tier, number>>>;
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
    const had = modules[module] ?? { common: 0, rare: 0, epic: 0 };
    modules[module] = { ...had, [tier]: had[tier] + 1 };
  }
  return { ...loot, modules };
}

/** Copies you own, of any tier. Modules that are never loot, such as conduits, never run out. */
export function owned(loot: Loot, module: ModuleId): number {
  if (zoneOf(module) < 0) return Infinity;
  const tiers = loot.modules[module];
  return tiers ? TIERS.reduce((sum, tier) => sum + tiers[tier], 0) : 0;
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
