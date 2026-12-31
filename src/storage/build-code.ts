import { LEGENDARIES, MODULES, worksIn } from '../sim/content/modules.ts';
import { GRID_SIZES } from '../sim/content/tuning.ts';
import { resizeGrid } from '../sim/pipeline/arrange.ts';
import { compileGrid } from '../sim/pipeline/grid.ts';
import type { Build, GridKind, GridSize, ModuleConfig, Placement, Rotation } from '../sim/pipeline/types.ts';

const PREFIX: Readonly<Record<GridKind, string>> = { gun: 'GUN1-', shield: 'SHIELD1-' };
const MAX_THRESHOLD = 9999;

/** Which kind of build a code claims to hold. */
export function kindOfCode(code: string): GridKind {
  return code.trim().startsWith(PREFIX.shield) ? 'shield' : 'gun';
}

/** Turns a gun or shield into short text that can be pasted to someone else. */
export function encodeBuild(build: Build, kind: GridKind = 'gun'): string {
  const modules = build.placements.map(({ module, x, y, rotation, config }) => {
    const base = [module, x, y, rotation];
    return config ? [...base, config.threshold ?? 0, config.swapped ? 1 : 0] : base;
  });
  return PREFIX[kind] + btoa(JSON.stringify(modules)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/**
 * Reads a code from anywhere, so nothing in it is trusted. Returns null if it is not a usable build of
 * this kind. Codes don't carry a grid size, so the build comes back in the smallest grid that holds it.
 */
export function decodeBuild(code: string, kind: GridKind = 'gun'): Build | null {
  const sizes = GRID_SIZES[kind];
  const largest = sizes[sizes.length - 1];
  const text = code.trim();
  if (!text.startsWith(PREFIX[kind])) return null;
  try {
    const data: unknown = JSON.parse(atob(text.slice(PREFIX[kind].length).replaceAll('-', '+').replaceAll('_', '/')));
    if (!Array.isArray(data) || data.length > largest.width * largest.height) return null;
    const build: Build = { ...largest, placements: data.map((entry, i) => readPlacement(entry, i, largest)) };
    if (!build.placements.every((p) => worksIn(p.module, kind))) return null;
    if (LEGENDARIES.some((id) => build.placements.filter((p) => p.module === id).length > MODULES[id].most!)) return null;
    compileGrid(build, MODULES); // Throws if modules overlap or leave the grid.
    return sizes.map((size) => resizeGrid(build, size, MODULES)).find((b) => b !== null) ?? null;
  } catch {
    return null;
  }
}

function readPlacement(entry: unknown, index: number, largest: GridSize): Placement {
  if (!Array.isArray(entry)) throw new Error('Not a module');
  const [module, x, y, rotation, threshold, swapped] = entry as unknown[];
  if (typeof module !== 'string' || !Object.hasOwn(MODULES, module)) throw new Error('Unknown module');
  const placement: Placement = {
    id: `m${index + 1}`,
    module,
    x: whole(x, largest.width),
    y: whole(y, largest.height),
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
