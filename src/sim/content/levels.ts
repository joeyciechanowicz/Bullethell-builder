import type { BossKind } from './bosses.ts';
import type { EnemyKind } from './enemies.ts';
import type { Tier } from './loot.ts';
import type { ModuleId } from './modules.ts';

/** Neutral ids, as saves remember them. Everything players read is in `src/story.ts`. */
export type LevelId = 'plain' | 'nests' | 'swarm' | 'old';
export type ClusterId = 'swarms' | 'drift';

/** A third of a level. You set out from the bottom of the map, and each stretch further up is worse. */
export interface Stretch {
  /** Multiplies enemy health. */
  toughness: number;
  /** Shares of each kind among arriving enemies, adding up to 1. */
  enemies: Readonly<Partial<Record<EnemyKind, number>>>;
  /** Nobody new arrives while this many are around, guards included. */
  most: number;
  /** Arrivals per second. */
  rate: number;
  crates: number;
  /** Who turns up when you come near a crate. */
  guards: readonly EnemyKind[];
  /** Scrap dropped by one swarmer. Bigger enemies drop more. */
  scrap: number;
  /** Chance that a crate's guards also drop a core. */
  core: number;
  /** What is found here. */
  modules: readonly ModuleId[];
  /** Chance that a module is better than common. */
  tiers: { rare: number; epic: number };
}

/** What a boss leaves behind, besides a way out. */
export interface BossLoot {
  scrap: number;
  cores: number;
  /** At least this good. */
  modules: readonly Tier[];
}

export interface LevelDef {
  cluster: ClusterId;
  /** What sets it apart, for the star map. */
  hint: string;
  width: number;
  /** How far it is through each stretch. */
  length: number;
  stretches: readonly [Stretch, Stretch, Stretch];
  /** Who waits at the end. Where there are several, they take turns. */
  bosses: readonly BossKind[];
  bossLoot: BossLoot;
  /** A nest in every stretch, and the lair stays shut until all of them are gone. */
  nests?: boolean;
}

const several = (kind: EnemyKind, count: number): EnemyKind[] => Array<EnemyKind>(count).fill(kind);

const PLAIN: readonly ModuleId[] = ['feeder', 'scatter-muzzle', 'splitter', 'long-barrel'];
const NESTS: readonly ModuleId[] = ['generator', 'igniter', 'mine-layer'];
const SWARM: readonly ModuleId[] = ['collector', 'absorber', 'deflector', 'reflector'];

export const LEVELS: Readonly<Record<LevelId, LevelDef>> = {
  plain: {
    cluster: 'swarms',
    hint: 'Open ground, and room to run',
    width: 1500,
    length: 7000,
    stretches: [
      { toughness: 0.8, enemies: { swarmer: 0.95, shooter: 0.05 }, most: 16, rate: 0.9, crates: 6, guards: several('swarmer', 7), scrap: 1, core: 0, modules: PLAIN, tiers: { rare: 0, epic: 0 } },
      { toughness: 1, enemies: { swarmer: 0.9, shooter: 0.1 }, most: 22, rate: 1.2, crates: 6, guards: [...several('swarmer', 8), 'shooter'], scrap: 1.1, core: 0, modules: PLAIN, tiers: { rare: 0.02, epic: 0 } },
      { toughness: 1.2, enemies: { swarmer: 0.87, shooter: 0.12, brute: 0.01 }, most: 26, rate: 1.5, crates: 6, guards: [...several('swarmer', 8), 'shooter', 'shooter'], scrap: 1.2, core: 0, modules: PLAIN, tiers: { rare: 0.05, epic: 0 } },
    ],
    bosses: ['sentry'],
    bossLoot: { scrap: 60, cores: 1, modules: ['rare'] },
  },
  nests: {
    cluster: 'swarms',
    hint: 'Each stretch has a nest that never stops spawning. The lair stays shut until all three are gone',
    width: 1300,
    length: 6200,
    stretches: [
      { toughness: 1.2, enemies: { swarmer: 0.95, shooter: 0.05 }, most: 20, rate: 0.9, crates: 6, guards: several('swarmer', 9), scrap: 0.8, core: 0, modules: NESTS, tiers: { rare: 0.03, epic: 0 } },
      { toughness: 1.6, enemies: { swarmer: 0.92, shooter: 0.07, brute: 0.01 }, most: 28, rate: 1.3, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'shooter'], scrap: 0.9, core: 0, modules: NESTS, tiers: { rare: 0.06, epic: 0 } },
      { toughness: 2, enemies: { swarmer: 0.89, shooter: 0.09, brute: 0.02 }, most: 34, rate: 1.7, crates: 6, guards: [...several('swarmer', 10), 'shooter', 'brute'], scrap: 1, core: 0, modules: NESTS, tiers: { rare: 0.1, epic: 0 } },
    ],
    bosses: ['brood'],
    bossLoot: { scrap: 90, cores: 1, modules: ['rare', 'rare'] },
    nests: true,
  },
  swarm: {
    cluster: 'swarms',
    hint: 'Narrow and crowded. Carriers burst into swarmers when they die',
    width: 1000,
    length: 5000,
    stretches: [
      { toughness: 1.8, enemies: { swarmer: 0.95, carrier: 0.05 }, most: 34, rate: 1.7, crates: 5, guards: [...several('swarmer', 9), 'carrier'], scrap: 0.9, core: 0, modules: SWARM, tiers: { rare: 0.06, epic: 0 } },
      { toughness: 2.4, enemies: { swarmer: 0.88, shooter: 0.05, carrier: 0.07 }, most: 44, rate: 2.2, crates: 5, guards: [...several('swarmer', 9), 'shooter', 'carrier'], scrap: 1, core: 0, modules: SWARM, tiers: { rare: 0.11, epic: 0 } },
      { toughness: 3.1, enemies: { swarmer: 0.85, shooter: 0.06, carrier: 0.09 }, most: 54, rate: 2.7, crates: 5, guards: [...several('swarmer', 10), 'shooter', 'carrier', 'carrier'], scrap: 1.1, core: 0.15, modules: SWARM, tiers: { rare: 0.16, epic: 0.01 } },
    ],
    bosses: ['hive'],
    bossLoot: { scrap: 80, cores: 2, modules: ['rare', 'rare', 'rare'] },
  },
  /** The only map there used to be. It holds every module whose own level is yet to come. */
  old: {
    cluster: 'drift',
    hint: 'Long, and far tougher towards the end',
    width: 1300,
    length: 3000,
    stretches: [
      {
        toughness: 1, enemies: { swarmer: 0.92, shooter: 0.08 }, most: 22, rate: 1.1, crates: 5, guards: [...several('swarmer', 8), 'shooter'], scrap: 1, core: 0,
        modules: ['accelerator', 'radiator', 'merger', 'gate', 'heat-pipe', 'coolant-pump', 'heat-feeder'], tiers: { rare: 0, epic: 0 },
      },
      {
        toughness: 2.1, enemies: { swarmer: 0.84, shooter: 0.13, brute: 0.03 }, most: 38, rate: 1.9, crates: 5, guards: [...several('swarmer', 10), 'shooter', 'shooter', 'brute'], scrap: 1.5, core: 0,
        modules: ['heavy-feeder', 'chiller', 'compressor', 'crossover', 'overflow-valve', 'heat-sink', 'delay-coil'], tiers: { rare: 0.12, epic: 0 },
      },
      {
        toughness: 5, enemies: { swarmer: 0.8, shooter: 0.15, brute: 0.05 }, most: 70, rate: 3.5, crates: 5, guards: [...several('swarmer', 14), ...several('shooter', 3), 'brute', 'brute'], scrap: 2, core: 0.5,
        modules: ['rail-barrel', 'nova-ring', 'warhead', 'resonator', 'furnace-accelerator', 'heat-engine', 'pulse-emitter'], tiers: { rare: 0.24, epic: 0.045 },
      },
    ],
    bosses: ['kiln', 'ram'],
    bossLoot: { scrap: 80, cores: 2, modules: ['rare', 'rare', 'rare'] },
  },
};

/** What each step of Threat does, on top of the last. There is no highest one, and health and damage always win in the end. */
export const THREAT = {
  /** Multiply enemy health and damage. */
  health: 1.5,
  damage: 1.15,
  /** Added to what a level pays, as a share of what it pays at first. */
  scrap: 0.4,
  /** Added to the chance of better modules and of cores from guards. */
  rare: 0.04,
  epic: 0.006,
  core: 0.04,
  /** Added to the cores a boss leaves. */
  bossCores: 0.5,
};
const MOST_GUARD_CORES = 0.5;

/** How much harder enemies hit. */
export const harshness = (threat: number): number => THREAT.damage ** (threat - 1);

/** A level as it is at this Threat, from 1. */
export function atThreat(level: LevelDef, threat: number): LevelDef {
  const steps = threat - 1;
  if (steps === 0) return level;
  const raise = (s: Stretch): Stretch => ({
    ...s,
    toughness: s.toughness * THREAT.health ** steps,
    scrap: s.scrap * (1 + THREAT.scrap * steps),
    core: Math.max(s.core, Math.min(MOST_GUARD_CORES, s.core + THREAT.core * steps)),
    tiers: { rare: s.tiers.rare + THREAT.rare * steps, epic: s.tiers.epic + THREAT.epic * steps },
  });
  const [first, second, third] = level.stretches;
  return {
    ...level,
    stretches: [raise(first), raise(second), raise(third)],
    bossLoot: { ...level.bossLoot, cores: level.bossLoot.cores + Math.floor(THREAT.bossCores * steps) },
  };
}

/** In the order they open: each one once the one before it is beaten. */
export const LEVEL_IDS = Object.keys(LEVELS) as LevelId[];
export const CLUSTERS: readonly { id: ClusterId; levels: readonly LevelId[] }[] = [...new Set(LEVEL_IDS.map((id) => LEVELS[id].cluster))].map((id) => ({
  id,
  levels: LEVEL_IDS.filter((level) => LEVELS[level].cluster === id),
}));

/** Everything found in a level, each module once. */
export const modulesIn = (level: LevelId): ModuleId[] => [...new Set(LEVELS[level].stretches.flatMap((s) => s.modules))];
/** Every module that is found as loot. Conduits aren't, as everyone has plenty, and neither are legendaries. */
export const LOOT_MODULES: readonly ModuleId[] = LEVEL_IDS.flatMap(modulesIn);
export const isLootModule = (module: ModuleId): boolean => LOOT_MODULES.includes(module);
/** The one level where it is found. */
export const homeOf = (module: ModuleId): LevelId | undefined => LEVEL_IDS.find((level) => modulesIn(level).includes(module));
