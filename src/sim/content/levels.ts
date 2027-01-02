import type { BossKind } from './bosses.ts';
import type { EnemyKind } from './enemies.ts';
import type { Tier } from './loot.ts';
import type { ModuleId } from './modules.ts';

/** Neutral ids, as saves remember them. Everything players read is in `src/story.ts`. */
export type LevelId = 'plain' | 'nests' | 'swarm' | 'ash' | 'pipes' | 'forge' | 'yard' | 'belts' | 'press' | 'ice' | 'dark' | 'heart';
export type ClusterId = 'swarms' | 'heat' | 'iron' | 'deep';
/** How much harder everyone hits in each cluster, so a better shield is worth as much as a better gun. */
export const FEROCITY: Readonly<Record<ClusterId, number>> = { swarms: 1, heat: 1.25, iron: 1.5, deep: 1.8 };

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
  /** Who waits at the end. */
  boss: BossKind;
  bossLoot: BossLoot;
  /** One of these in every stretch, and the lair stays shut until all of them are dealt with. */
  lock?: 'nests' | 'valves';
  /** How many of each there are in every stretch. */
  vents?: number;
  channels?: number;
  wrecks?: number;
  belts?: number;
  /** Carts charge through every so often. */
  carts?: boolean;
  /** Ice all over, with snow wherever you have to wait. */
  ice?: boolean;
  /** You only see what is near, or lit up. */
  dark?: boolean;
  /** Waves with a gap in them run down the map every so often. */
  pulse?: boolean;
  /** Multiplies the heat the gun sheds. */
  cooling?: number;
}

const several = (kind: EnemyKind, count: number): EnemyKind[] => Array<EnemyKind>(count).fill(kind);

const PLAIN: readonly ModuleId[] = ['feeder', 'scatter-muzzle', 'splitter', 'long-barrel'];
const NESTS: readonly ModuleId[] = ['generator', 'igniter', 'mine-layer', 'arc-coil'];
const SWARM: readonly ModuleId[] = ['collector', 'absorber', 'deflector', 'reflector'];
const ASH: readonly ModuleId[] = ['radiator', 'coolant-pump', 'heat-pipe', 'heat-sink'];
const PIPES: readonly ModuleId[] = ['accelerator', 'merger', 'gate', 'plasma'];
const FORGE: readonly ModuleId[] = ['heat-feeder', 'furnace-accelerator', 'wildfire'];
const YARD: readonly ModuleId[] = ['heavy-feeder', 'compressor'];
const BELTS: readonly ModuleId[] = ['crossover', 'overflow-valve', 'warhead'];
const PRESS: readonly ModuleId[] = ['rail-barrel', 'napalm', 'storm'];
const ICE: readonly ModuleId[] = ['chiller', 'nova-ring', 'brittle', 'thermal-shock'];
const DARK: readonly ModuleId[] = ['delay-coil', 'pulse-emitter', 'superconductor'];
const HEART: readonly ModuleId[] = ['resonator', 'heat-engine', 'shatter'];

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
    boss: 'sentry',
    bossLoot: { scrap: 60, cores: 1, modules: ['rare'] },
  },
  nests: {
    cluster: 'swarms',
    hint: 'Each stretch has a nest that never stops spawning. The lair stays shut until all three are gone',
    width: 1300,
    length: 6200,
    stretches: [
      { toughness: 1.4, enemies: { swarmer: 0.95, shooter: 0.05 }, most: 20, rate: 0.9, crates: 6, guards: several('swarmer', 9), scrap: 0.8, core: 0, modules: NESTS, tiers: { rare: 0.03, epic: 0 } },
      { toughness: 2, enemies: { swarmer: 0.92, shooter: 0.07, brute: 0.01 }, most: 28, rate: 1.3, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'shooter'], scrap: 0.9, core: 0, modules: NESTS, tiers: { rare: 0.06, epic: 0 } },
      { toughness: 2.7, enemies: { swarmer: 0.89, shooter: 0.09, brute: 0.02 }, most: 34, rate: 1.7, crates: 6, guards: [...several('swarmer', 10), 'shooter', 'brute'], scrap: 1, core: 0, modules: NESTS, tiers: { rare: 0.1, epic: 0 } },
    ],
    boss: 'brood',
    bossLoot: { scrap: 90, cores: 1, modules: ['rare', 'rare'] },
    lock: 'nests',
  },
  swarm: {
    cluster: 'swarms',
    hint: 'Narrow and crowded. Carriers burst into swarmers when they die',
    width: 1000,
    length: 5000,
    stretches: [
      { toughness: 1.7, enemies: { swarmer: 0.95, carrier: 0.05 }, most: 34, rate: 1.7, crates: 5, guards: [...several('swarmer', 9), 'carrier'], scrap: 0.9, core: 0, modules: SWARM, tiers: { rare: 0.06, epic: 0 } },
      { toughness: 2.3, enemies: { swarmer: 0.88, shooter: 0.05, carrier: 0.07 }, most: 44, rate: 2.2, crates: 5, guards: [...several('swarmer', 9), 'shooter', 'carrier'], scrap: 1, core: 0, modules: SWARM, tiers: { rare: 0.11, epic: 0 } },
      { toughness: 3, enemies: { swarmer: 0.85, shooter: 0.06, carrier: 0.09 }, most: 54, rate: 2.7, crates: 5, guards: [...several('swarmer', 10), 'shooter', 'carrier', 'carrier'], scrap: 1.1, core: 0.15, modules: SWARM, tiers: { rare: 0.16, epic: 0.01 } },
    ],
    boss: 'hive',
    bossLoot: { scrap: 80, cores: 2, modules: ['rare', 'rare', 'rare'] },
  },
  ash: {
    cluster: 'heat',
    hint: 'Vents erupt under anyone, enemies too. Guns cool a third slower in this heat',
    width: 1400,
    length: 5600,
    stretches: [
      { toughness: 4.4, enemies: { swarmer: 0.86, shooter: 0.06, cinder: 0.08 }, most: 36, rate: 2, crates: 6, guards: [...several('swarmer', 8), 'cinder', 'cinder'], scrap: 0.85, core: 0, modules: ASH, tiers: { rare: 0.1, epic: 0 } },
      { toughness: 5.4, enemies: { swarmer: 0.81, shooter: 0.08, cinder: 0.1, brute: 0.01 }, most: 44, rate: 2.5, crates: 6, guards: [...several('swarmer', 8), 'shooter', 'cinder', 'cinder'], scrap: 0.9, core: 0.05, modules: ASH, tiers: { rare: 0.13, epic: 0.004 } },
      { toughness: 6.5, enemies: { swarmer: 0.77, shooter: 0.09, cinder: 0.12, brute: 0.02 }, most: 52, rate: 3, crates: 6, guards: [...several('swarmer', 8), 'shooter', 'shooter', ...several('cinder', 3)], scrap: 0.95, core: 0.1, modules: ASH, tiers: { rare: 0.16, epic: 0.008 } },
    ],
    boss: 'bellows',
    bossLoot: { scrap: 90, cores: 2, modules: ['rare', 'rare'] },
    vents: 14,
    cooling: 0.67,
  },
  pipes: {
    cluster: 'heat',
    hint: 'Narrow. Stand by three valves until they open, and expect company. The lair stays shut until then',
    width: 950,
    length: 5000,
    stretches: [
      { toughness: 5, enemies: { swarmer: 0.82, shooter: 0.08, cinder: 0.09, brute: 0.01 }, most: 34, rate: 1.8, crates: 5, guards: [...several('swarmer', 8), 'shooter', 'cinder', 'cinder'], scrap: 0.85, core: 0.05, modules: PIPES, tiers: { rare: 0.12, epic: 0.004 } },
      { toughness: 5.9, enemies: { swarmer: 0.77, shooter: 0.1, cinder: 0.11, brute: 0.02 }, most: 40, rate: 2.2, crates: 5, guards: [...several('swarmer', 9), 'shooter', 'shooter', 'cinder', 'cinder'], scrap: 0.9, core: 0.1, modules: PIPES, tiers: { rare: 0.15, epic: 0.008 } },
      { toughness: 7, enemies: { swarmer: 0.74, shooter: 0.11, cinder: 0.12, brute: 0.03 }, most: 46, rate: 2.6, crates: 5, guards: [...several('swarmer', 9), 'shooter', 'shooter', 'brute', 'cinder', 'cinder'], scrap: 0.95, core: 0.15, modules: PIPES, tiers: { rare: 0.18, epic: 0.012 } },
    ],
    boss: 'governor',
    bossLoot: { scrap: 100, cores: 2, modules: ['rare', 'rare', 'rare'] },
    lock: 'valves',
  },
  forge: {
    cluster: 'heat',
    hint: 'Molten channels cross the way and flare up by turns. They burn enemies too. Guns cool a third slower',
    width: 1200,
    length: 5200,
    stretches: [
      { toughness: 7.2, enemies: { swarmer: 0.74, shooter: 0.08, cinder: 0.16, brute: 0.02 }, most: 36, rate: 2, crates: 6, guards: [...several('swarmer', 7), 'shooter', ...several('cinder', 3)], scrap: 0.65, core: 0.1, modules: FORGE, tiers: { rare: 0.15, epic: 0.008 } },
      { toughness: 8.6, enemies: { swarmer: 0.69, shooter: 0.1, cinder: 0.18, brute: 0.03 }, most: 44, rate: 2.4, crates: 6, guards: [...several('swarmer', 8), 'shooter', 'brute', ...several('cinder', 3)], scrap: 0.7, core: 0.15, modules: FORGE, tiers: { rare: 0.18, epic: 0.014 } },
      { toughness: 10, enemies: { swarmer: 0.65, shooter: 0.11, cinder: 0.2, brute: 0.04 }, most: 52, rate: 2.8, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'shooter', 'brute', ...several('cinder', 3)], scrap: 0.75, core: 0.25, modules: FORGE, tiers: { rare: 0.22, epic: 0.02 } },
    ],
    boss: 'kiln',
    bossLoot: { scrap: 110, cores: 3, modules: ['rare', 'rare', 'rare'] },
    channels: 5,
    cooling: 0.67,
  },
  yard: {
    cluster: 'iron',
    hint: 'Wrecks stop every shot, yours and theirs. Bulwarks armour everyone near them, so kill those first',
    width: 1300,
    length: 5400,
    stretches: [
      { toughness: 10.5, enemies: { swarmer: 0.89, shooter: 0.08, brute: 0.005, bulwark: 0.025 }, most: 30, rate: 1.7, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'bulwark'], scrap: 1.2, core: 0.1, modules: YARD, tiers: { rare: 0.15, epic: 0.01 } },
      { toughness: 12.5, enemies: { swarmer: 0.85, shooter: 0.11, brute: 0.01, bulwark: 0.03 }, most: 36, rate: 2.1, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'shooter', 'bulwark'], scrap: 1.26, core: 0.15, modules: YARD, tiers: { rare: 0.18, epic: 0.014 } },
      { toughness: 14.5, enemies: { swarmer: 0.82, shooter: 0.13, brute: 0.015, bulwark: 0.035 }, most: 42, rate: 2.4, crates: 6, guards: [...several('swarmer', 10), ...several('shooter', 3), 'bulwark'], scrap: 1.32, core: 0.2, modules: YARD, tiers: { rare: 0.21, epic: 0.018 } },
    ],
    boss: 'crane',
    bossLoot: { scrap: 110, cores: 3, modules: ['rare', 'rare', 'rare'] },
    wrecks: 16,
  },
  belts: {
    cluster: 'iron',
    hint: 'Belts carry you, your enemies and loot towards a press at one end. It crushes whoever is under it',
    width: 1200,
    length: 5200,
    stretches: [
      { toughness: 15, enemies: { swarmer: 0.89, shooter: 0.07, brute: 0.01, bulwark: 0.03 }, most: 32, rate: 1.8, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'bulwark'], scrap: 1.26, core: 0.12, modules: BELTS, tiers: { rare: 0.17, epic: 0.012 } },
      { toughness: 18, enemies: { swarmer: 0.87, shooter: 0.08, brute: 0.015, bulwark: 0.035 }, most: 38, rate: 2.2, crates: 6, guards: [...several('swarmer', 10), 'shooter', 'shooter', 'bulwark'], scrap: 1.32, core: 0.18, modules: BELTS, tiers: { rare: 0.2, epic: 0.018 } },
      { toughness: 21, enemies: { swarmer: 0.84, shooter: 0.1, brute: 0.02, bulwark: 0.04 }, most: 44, rate: 2.6, crates: 6, guards: [...several('swarmer', 10), 'shooter', 'brute', 'bulwark'], scrap: 1.38, core: 0.25, modules: BELTS, tiers: { rare: 0.23, epic: 0.024 } },
    ],
    boss: 'foreman',
    bossLoot: { scrap: 120, cores: 3, modules: ['rare', 'rare', 'rare'] },
    belts: 5,
  },
  press: {
    cluster: 'iron',
    hint: 'Carts charge at wherever you are. Step aside, and let your enemies take the hit',
    width: 1400,
    length: 5400,
    stretches: [
      { toughness: 20, enemies: { swarmer: 0.905, shooter: 0.05, brute: 0.015, bulwark: 0.03 }, most: 30, rate: 1.7, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'shooter', 'bulwark'], scrap: 1.04, core: 0.18, modules: PRESS, tiers: { rare: 0.2, epic: 0.018 } },
      { toughness: 24, enemies: { swarmer: 0.885, shooter: 0.06, brute: 0.02, bulwark: 0.035 }, most: 36, rate: 2, crates: 6, guards: [...several('swarmer', 10), 'shooter', 'brute', 'bulwark'], scrap: 1.1, core: 0.24, modules: PRESS, tiers: { rare: 0.23, epic: 0.025 } },
      { toughness: 27.5, enemies: { swarmer: 0.865, shooter: 0.07, brute: 0.025, bulwark: 0.04 }, most: 43, rate: 2.3, crates: 6, guards: [...several('swarmer', 10), 'shooter', 'shooter', 'brute', 'bulwark'], scrap: 1.17, core: 0.32, modules: PRESS, tiers: { rare: 0.26, epic: 0.032 } },
    ],
    boss: 'ram',
    bossLoot: { scrap: 130, cores: 4, modules: ['rare', 'rare', 'epic'] },
    carts: true,
  },
  ice: {
    cluster: 'deep',
    hint: 'You go faster on ice, but slide, and so do they. Snow gives you grip. Guns cool half as fast again',
    width: 1400,
    length: 5400,
    stretches: [
      { toughness: 29.5, enemies: { swarmer: 0.87, shooter: 0.05, brute: 0.01, stalker: 0.07 }, most: 34, rate: 1.9, crates: 6, guards: [...several('swarmer', 8), 'shooter', 'stalker', 'stalker'], scrap: 1.26, core: 0.2, modules: ICE, tiers: { rare: 0.23, epic: 0.025 } },
      { toughness: 34.5, enemies: { swarmer: 0.84, shooter: 0.06, brute: 0.015, stalker: 0.085 }, most: 40, rate: 2.2, crates: 6, guards: [...several('swarmer', 9), 'shooter', ...several('stalker', 3)], scrap: 1.33, core: 0.26, modules: ICE, tiers: { rare: 0.26, epic: 0.032 } },
      { toughness: 40.5, enemies: { swarmer: 0.81, shooter: 0.07, brute: 0.02, stalker: 0.1 }, most: 47, rate: 2.6, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'brute', ...several('stalker', 3)], scrap: 1.4, core: 0.32, modules: ICE, tiers: { rare: 0.29, epic: 0.04 } },
    ],
    boss: 'glacier',
    bossLoot: { scrap: 130, cores: 4, modules: ['rare', 'rare', 'epic'] },
    ice: true,
    cooling: 1.5,
  },
  dark: {
    cluster: 'deep',
    hint: 'Your gun only aims at what you can see: whoever is near, on fire, or was just hit',
    width: 1200,
    length: 5000,
    stretches: [
      { toughness: 37.5, enemies: { swarmer: 0.84, shooter: 0.04, brute: 0.01, stalker: 0.06, cinder: 0.05 }, most: 31, rate: 1.8, crates: 6, guards: [...several('swarmer', 8), 'shooter', 'cinder', 'stalker'], scrap: 1.47, core: 0.24, modules: DARK, tiers: { rare: 0.25, epic: 0.032 } },
      { toughness: 43.5, enemies: { swarmer: 0.8, shooter: 0.05, brute: 0.015, stalker: 0.075, cinder: 0.06 }, most: 38, rate: 2.1, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'cinder', 'stalker', 'stalker'], scrap: 1.54, core: 0.3, modules: DARK, tiers: { rare: 0.28, epic: 0.04 } },
      { toughness: 51, enemies: { swarmer: 0.76, shooter: 0.06, brute: 0.02, stalker: 0.09, cinder: 0.07 }, most: 45, rate: 2.5, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'brute', 'cinder', 'stalker', 'stalker'], scrap: 1.61, core: 0.36, modules: DARK, tiers: { rare: 0.31, epic: 0.05 } },
    ],
    boss: 'lantern',
    bossLoot: { scrap: 140, cores: 4, modules: ['rare', 'epic', 'epic'] },
    dark: true,
  },
  heart: {
    cluster: 'deep',
    hint: 'Each beat sends a wave down the level, with one gap. It hits whoever is not in it, enemies too',
    width: 1300,
    length: 5600,
    stretches: [
      { toughness: 47, enemies: { swarmer: 0.86, shooter: 0.03, brute: 0.01, stalker: 0.06, carrier: 0.04 }, most: 28, rate: 1.5, crates: 6, guards: [...several('swarmer', 8), 'shooter', 'carrier', 'stalker'], scrap: 1.4, core: 0.3, modules: HEART, tiers: { rare: 0.27, epic: 0.04 } },
      { toughness: 55, enemies: { swarmer: 0.805, shooter: 0.04, brute: 0.015, stalker: 0.07, carrier: 0.05, bulwark: 0.02 }, most: 33, rate: 1.8, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'carrier', 'stalker', 'bulwark'], scrap: 1.47, core: 0.36, modules: HEART, tiers: { rare: 0.3, epic: 0.05 } },
      { toughness: 63, enemies: { swarmer: 0.77, shooter: 0.05, brute: 0.02, stalker: 0.08, carrier: 0.05, bulwark: 0.03 }, most: 39, rate: 2.1, crates: 6, guards: [...several('swarmer', 9), 'shooter', 'shooter', 'brute', 'stalker', 'stalker', 'bulwark'], scrap: 1.54, core: 0.42, modules: HEART, tiers: { rare: 0.34, epic: 0.06 } },
    ],
    boss: 'heart',
    bossLoot: { scrap: 200, cores: 6, modules: ['epic', 'epic', 'epic'] },
    pulse: true,
  },
};

/** What each step of Threat does, on top of the last. There is no highest one, and health and damage always win in the end. */
export const THREAT = {
  /** Multiply enemy health and damage. */
  health: 1.6,
  damage: 1.25,
  /** Added to what a level pays, as a share of what it pays at first. */
  scrap: 0.8,
  /** Added to the chance of better modules and of cores from guards. */
  rare: 0.1,
  epic: 0.012,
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

/** In the order they are meant to be played. */
export const LEVEL_IDS = Object.keys(LEVELS) as LevelId[];
/** The level you have to beat to open this one. */
export const levelBefore = (level: LevelId): LevelId | undefined => LEVEL_IDS[LEVEL_IDS.indexOf(level) - 1];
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
