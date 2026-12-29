import { MODULES } from '../sim/content/modules.ts';
import { ENEMY_KINDS, HORDE_LIMITS, HORDES, type HordeSetup, TOUGHNESS } from '../sim/content/enemies.ts';
import { GRID_SIZES, SHIELD_GRIDS, SUITS } from '../sim/content/tuning.ts';
import { resizeGrid } from '../sim/pipeline/arrange.ts';
import type { Build, GridKind, Suit } from '../sim/pipeline/types.ts';
import { decodeBuild, encodeBuild } from './build-code.ts';

const WORK_KEY = 'gun-builder.work';
const SAVED_KEY = 'gun-builder.saved';
const HORDE_KEY = 'gun-builder.horde';

export interface SavedBuild {
  name: string;
  code: string;
}

/** Storage can be blocked or hold anything, so reads fall back and writes may be dropped. */
function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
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
