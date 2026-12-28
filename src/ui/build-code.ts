import { MODULES } from '../sim/content/modules.ts';
import { GUN_GRIDS } from '../sim/content/tuning.ts';
import { resizeGrid } from '../sim/pipeline/arrange.ts';
import { compileGrid } from '../sim/pipeline/grid.ts';
import type { Build, ModuleConfig, Placement, Rotation } from '../sim/pipeline/types.ts';

const PREFIX = 'GUN1-';
const MAX_THRESHOLD = 9999;
const LARGEST = GUN_GRIDS[GUN_GRIDS.length - 1];

/** Turns a gun into short text that can be pasted to someone else. */
export function encodeBuild(build: Build): string {
  const modules = build.placements.map(({ module, x, y, rotation, config }) => {
    const base = [module, x, y, rotation];
    return config ? [...base, config.threshold ?? 0, config.swapped ? 1 : 0] : base;
  });
  return PREFIX + btoa(JSON.stringify(modules)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/**
 * Reads a code from anywhere, so nothing in it is trusted. Returns null if it is not a usable gun.
 * Codes don't carry a grid size, so the gun comes back in the smallest grid that holds it.
 */
export function decodeBuild(code: string): Build | null {
  const text = code.trim();
  if (!text.startsWith(PREFIX)) return null;
  try {
    const data: unknown = JSON.parse(atob(text.slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/')));
    if (!Array.isArray(data) || data.length > LARGEST.width * LARGEST.height) return null;
    const build: Build = { ...LARGEST, placements: data.map(readPlacement) };
    compileGrid(build, MODULES); // Throws if modules overlap or leave the grid.
    return GUN_GRIDS.map((size) => resizeGrid(build, size, MODULES)).find((b) => b !== null) ?? null;
  } catch {
    return null;
  }
}

function readPlacement(entry: unknown, index: number): Placement {
  if (!Array.isArray(entry)) throw new Error('Not a module');
  const [module, x, y, rotation, threshold, swapped] = entry as unknown[];
  if (typeof module !== 'string' || !Object.hasOwn(MODULES, module)) throw new Error('Unknown module');
  const placement: Placement = {
    id: `m${index + 1}`,
    module,
    x: whole(x, LARGEST.width),
    y: whole(y, LARGEST.height),
    rotation: whole(rotation, 3) as Rotation,
  };
  if (threshold === undefined) return placement;
  const config: ModuleConfig = { threshold: whole(threshold, MAX_THRESHOLD), swapped: swapped === 1 };
  return { ...placement, config };
}

function whole(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) throw new Error('Bad number');
  return value;
}
