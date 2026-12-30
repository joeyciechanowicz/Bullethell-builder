import { type Level, type Loot, startingLoot, withCopy, withStartingSet } from '../sim/collection.ts';
import { BOSS_KINDS, type BossKind } from '../sim/content/bosses.ts';
import { gradeOf, TIERS, worthOf, zoneOf } from '../sim/content/loot.ts';
import { LEGENDARIES, MODULES, type ModuleId } from '../sim/content/modules.ts';
import { ENEMY_KINDS, HORDE_LIMITS, HORDES, type HordeSetup, TOUGHNESS } from '../sim/content/enemies.ts';
import { TRAIT_COSTS, TRAIT_IDS } from '../sim/content/traits.ts';
import { BEST_GRADE, GRID_SIZES, SHIELD_GRIDS, SUITS } from '../sim/content/tuning.ts';
import { resizeGrid } from '../sim/pipeline/arrange.ts';
import type { Build, GridKind, Suit, Trait } from '../sim/pipeline/types.ts';
import { decodeBuild, encodeBuild } from './build-code.ts';

/** Where you build: with what you own, or in the test lab, where everything is unlocked. */
export type Mode = 'gear' | 'lab';

const MODE_KEY = 'gun-builder.mode';
/** The lab came first, so its key is the plain one. */
const WORK_KEYS: Readonly<Record<Mode, string>> = { gear: 'gun-builder.gear', lab: 'gun-builder.work' };
const LAB_GRADE_KEY = 'gun-builder.lab-grade';
const LAB_TRAITS_KEY = 'gun-builder.lab-traits';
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

export const loadMode = (): Mode => (read(MODE_KEY) === 'lab' ? 'lab' : 'gear');

export function saveMode(mode: Mode): void {
  write(MODE_KEY, mode);
}

/** How upgraded everything in the lab is. */
export function loadLabGrade(): number {
  const grade = count(read(LAB_GRADE_KEY));
  return grade <= BEST_GRADE ? grade : 0;
}

/** The upgrades of each legendary in the lab. */
export const loadLabTraits = (): Loot['traits'] => readTraits(read(LAB_TRAITS_KEY), LEGENDARIES);

export function saveLabTraits(traits: Loot['traits']): void {
  write(LAB_TRAITS_KEY, traits);
}

export function saveLabGrade(grade: number): void {
  write(LAB_GRADE_KEY, grade);
}

export function loadWork(mode: Mode): { builds: Builds; suit: Suit } | null {
  const data = read(WORK_KEYS[mode]);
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

export function saveWork(mode: Mode, { gun, shield }: Builds, suit: Suit): void {
  const level = (kind: GridKind, build: Build) =>
    GRID_SIZES[kind].findIndex((g) => g.width === build.width && g.height === build.height);
  write(WORK_KEYS[mode], {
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

const isLoot = (id: unknown): id is ModuleId => typeof id === 'string' && Object.hasOwn(MODULES, id) && zoneOf(id as ModuleId) >= 0;
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

function readLevel(stored: Record<string, unknown>): Level | undefined {
  if ('grade' in stored) return { grade: Math.min(BEST_GRADE, count(stored.grade)), spare: count(stored.spare) };
  // Every copy used to have a level of its own. At first only their tiers were counted, and later every grade.
  const grades: [number, unknown][] = Array.isArray(stored)
    ? stored.slice(0, BEST_GRADE + 1).map((copies, grade) => [grade, copies])
    : TIERS.map((tier) => [gradeOf(tier), stored[tier]]);
  let level: Level | undefined;
  for (const [grade, copies] of grades) {
    if (count(copies) === 0) continue;
    level = withCopy(level, grade);
    level.spare += (count(copies) - 1) * worthOf(grade);
  }
  return level;
}

/** Only legendaries you have can be upgraded, and only so often. */
function readTraits(data: unknown, legendaries: readonly ModuleId[]): Loot['traits'] {
  const traits: Loot['traits'] = {};
  if (!isRecord(data)) return traits;
  for (const id of legendaries) {
    const chosen = data[id];
    if (Array.isArray(chosen)) traits[id] = chosen.filter((t): t is Trait => TRAIT_IDS.includes(t)).slice(0, TRAIT_COSTS.length);
  }
  return traits;
}

export function loadLoot(): Loot {
  const data = read(LOOT_KEY);
  if (!isRecord(data)) return startingLoot();
  const loot: Loot = { scrap: 0, cores: 0, modules: {}, legendaries: [], traits: {}, wanted: null, boss: 'hive' };
  loot.scrap = count(data.scrap);
  loot.cores = count(data.cores);
  const { legendaries } = data;
  if (Array.isArray(legendaries)) loot.legendaries = LEGENDARIES.filter((id) => legendaries.includes(id));
  loot.traits = readTraits(data.traits, loot.legendaries);
  if (isLoot(data.wanted)) loot.wanted = data.wanted;
  if (BOSS_KINDS.includes(data.boss as BossKind)) loot.boss = data.boss as BossKind;
  for (const [id, stored] of Object.entries(isRecord(data.modules) ? data.modules : {})) {
    const level = isLoot(id) && isRecord(stored) ? readLevel(stored) : undefined;
    if (level) loot.modules[id as ModuleId] = level;
  }
  // Loot from before there was a starting set.
  return data.started === true ? loot : withStartingSet(loot);
}

export function saveLoot(loot: Loot): boolean {
  return write(LOOT_KEY, { ...loot, started: true });
}
