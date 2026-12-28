import { MODULES } from '../sim/content/modules.ts';
import { GUN_GRIDS, SUITS } from '../sim/content/tuning.ts';
import { resizeGrid } from '../sim/pipeline/arrange.ts';
import type { Build, Suit } from '../sim/pipeline/types.ts';
import { decodeBuild, encodeBuild } from './build-code.ts';

const WORK_KEY = 'gun-builder.work';
const SAVED_KEY = 'gun-builder.saved';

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

export function loadWork(): { build: Build; suit: Suit } | null {
  const data = read(WORK_KEY);
  if (!isRecord(data) || typeof data.code !== 'string') return null;
  const build = decodeBuild(data.code);
  if (!build) return null;
  // Work saved before grids could be upgraded was always in the second size.
  const level = typeof data.grid === 'number' ? data.grid : 1;
  const size = GUN_GRIDS[level] ?? build;
  return { build: resizeGrid(build, size, MODULES) ?? build, suit: readSuit(data.suit) };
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

export function saveWork(build: Build, suit: Suit): void {
  const grid = GUN_GRIDS.findIndex((g) => g.width === build.width && g.height === build.height);
  write(WORK_KEY, { code: encodeBuild(build), suit, grid });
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
