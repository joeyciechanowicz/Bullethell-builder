import type { Haul } from '../sim/combat/expedition.ts';
import { type Tier, TIERS, zoneOf } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { ENEMY_KINDS, HORDE_LIMITS, HORDES, type HordeSetup, TOUGHNESS } from '../sim/content/enemies.ts';
import { GRID_SIZES, SHIELD_GRIDS, SUITS } from '../sim/content/tuning.ts';
import { resizeGrid } from '../sim/pipeline/arrange.ts';
import type { Build, GridKind, Suit } from '../sim/pipeline/types.ts';
import { decodeBuild, encodeBuild } from './build-code.ts';

const WORK_KEY = 'gun-builder.work';
const SAVED_KEY = 'gun-builder.saved';
const HORDE_KEY = 'gun-builder.horde';
const LOOT_KEY = 'gun-builder.loot';

export interface SavedBuild {
  name: string;
  code: string;
}

/** What could not be stored, so that it lasts at least until the page is closed. */
const unsaved = new Map<string, unknown>();

/** Storage can be blocked or hold anything, so reads fall back. */
function read(key: string): unknown {
  if (unsaved.has(key)) return unsaved.get(key);
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** Returns whether it will still be there next time. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    unsaved.delete(key);
    return true;
  } catch {
    unsaved.set(key, value);
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export type Builds = Readonly<Record<GridKind, Build>>;

export const NO_SHIELD: Build = { ...SHIELD_GRIDS[0], placements: [] };

export function loadWork(): { builds: Builds; suit: Suit } | null {
  const data = read(WORK_KEY);
  if (!isRecord(data) || typeof data.code !== 'string') return null;
  // Work saved before grids could be upgraded was always in the second size.
  const gun = readBuild('gun', data.code, data.grid ?? 1);
  if (!gun) return null;
  // Older work has no shield.
  const shield = readBuild('shield', data.shield, data.shieldGrid) ?? NO_SHIELD;
  return { builds: { gun, shield }, suit: readSuit(data.suit) };
}

function readBuild(kind: GridKind, code: unknown, level: unknown): Build | null {
  const build = typeof code === 'string' ? decodeBuild(code, kind) : null;
  if (!build) return null;
  const size = (typeof level === 'number' && GRID_SIZES[kind][level]) || build;
  return resizeGrid(build, size, MODULES) ?? build;
}

function readSuit(data: unknown): Suit {
  const suit: Suit = { ...SUITS.early };
  if (!isRecord(data)) return suit;
  for (const key of Object.keys(suit) as (keyof Suit)[]) {
    const value = data[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) suit[key] = value;
  }
  return suit;
}

export function saveWork({ gun, shield }: Builds, suit: Suit): void {
  const level = (kind: GridKind, build: Build) =>
    GRID_SIZES[kind].findIndex((g) => g.width === build.width && g.height === build.height);
  write(WORK_KEY, {
    code: encodeBuild(gun),
    suit,
    grid: level('gun', gun),
    shield: encodeBuild(shield, 'shield'),
    shieldGrid: level('shield', shield),
  });
}

export function loadSaved(): SavedBuild[] {
  const data = read(SAVED_KEY);
  if (!Array.isArray(data)) return [];
  return data.filter(
    (s): s is SavedBuild => isRecord(s) && typeof s.name === 'string' && typeof s.code === 'string',
  );
}

export function storeSaved(saved: readonly SavedBuild[]): boolean {
  return write(SAVED_KEY, saved);
}

export function loadHorde(): HordeSetup {
  const setup: HordeSetup = { ...HORDES[0].setup };
  const data = read(HORDE_KEY);
  if (!isRecord(data)) return setup;
  const take = (key: keyof HordeSetup, min: number, max: number) => {
    const value = data[key];
    if (typeof value === 'number' && value >= min && value <= max) setup[key] = value;
  };
  for (const kind of ENEMY_KINDS) take(kind, 0, HORDE_LIMITS[kind]);
  take('toughness', TOUGHNESS.min, TOUGHNESS.max);
  for (const kind of ENEMY_KINDS) setup[kind] = Math.round(setup[kind]);
  return setup;
}

export function saveHorde(setup: HordeSetup): void {
  write(HORDE_KEY, setup);
}

/** Everything brought home from expeditions. */
export interface Loot {
  scrap: number;
  cores: number;
  /** How many of each module, by tier. */
  modules: Partial<Record<ModuleId, Record<Tier, number>>>;
  /** What the last expedition was looking for. */
  wanted: ModuleId | null;
}

const isLoot = (id: unknown): id is ModuleId => typeof id === 'string' && Object.hasOwn(MODULES, id) && zoneOf(id as ModuleId) >= 0;
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

export function loadLoot(): Loot {
  const data = read(LOOT_KEY);
  const loot: Loot = { scrap: 0, cores: 0, modules: {}, wanted: null };
  if (!isRecord(data)) return loot;
  loot.scrap = count(data.scrap);
  loot.cores = count(data.cores);
  if (isLoot(data.wanted)) loot.wanted = data.wanted;
  if (!isRecord(data.modules)) return loot;
  for (const [id, tiers] of Object.entries(data.modules)) {
    if (!isLoot(id) || !isRecord(tiers)) continue;
    loot.modules[id] = Object.fromEntries(TIERS.map((tier) => [tier, count(tiers[tier])])) as Record<Tier, number>;
  }
  return loot;
}

export function saveLoot(loot: Loot): boolean {
  return write(LOOT_KEY, loot);
}

export function bank(loot: Loot, haul: Haul): Loot {
  const modules = { ...loot.modules };
  for (const { module, tier } of haul.modules) {
    const had = modules[module] ?? { common: 0, rare: 0, epic: 0 };
    modules[module] = { ...had, [tier]: had[tier] + 1 };
  }
  return { ...loot, scrap: loot.scrap + haul.scrap, cores: loot.cores + haul.cores, modules };
}
