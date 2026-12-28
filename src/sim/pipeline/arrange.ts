import { checkPlacement, moduleDef, placeShape, type Load } from './grid.ts';
import type { Build, GridSize, ModuleCatalog, Placement, Rotation, Suit } from './types.ts';

interface Context {
  build: Build;
  catalog: ModuleCatalog;
  suit: Suit;
  otherLoad?: Load;
}

function fits(c: Context, placement: Placement): boolean {
  return checkPlacement(c.build, placement, c.catalog, c.suit, c.otherLoad).ok;
}

/** Turns a module a quarter clockwise, nudging it up to 2 cells if it no longer fits. */
export function rotateInPlace(c: Context, placement: Placement): Placement | null {
  const rotation = ((placement.rotation + 1) % 4) as Rotation;
  const nudges: [number, number][] = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) nudges.push([dx, dy]);
  nudges.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]));
  for (const [dx, dy] of nudges) {
    const turned = { ...placement, rotation, x: placement.x + dx, y: placement.y + dy };
    if (fits(c, turned)) return turned;
  }
  return null;
}

/** The first free spot, reading left to right from the top. */
export function firstFreeSpot(c: Context, placement: Omit<Placement, 'x' | 'y'>): Placement | null {
  for (let y = 0; y < c.build.height; y++) {
    for (let x = 0; x < c.build.width; x++) {
      const candidate = { ...placement, x, y };
      if (fits(c, candidate)) return candidate;
    }
  }
  return null;
}

/** How many columns and rows a gun covers, ignoring empty space around it. */
export function coveredSize(build: Build, catalog: ModuleCatalog): GridSize {
  const { left, right, top, bottom } = extent(build, catalog);
  return { width: right - left, height: bottom - top };
}

/**
 * The same gun in a grid of another size, or null if it can't fit. Modules stay where they
 * are, unless the whole gun has to slide over to stay inside.
 */
export function resizeGrid(build: Build, size: GridSize, catalog: ModuleCatalog): Build | null {
  const { width, height } = size;
  const covered = coveredSize(build, catalog);
  if (covered.width > width || covered.height > height) return null;
  const { right, bottom } = extent(build, catalog);
  const dx = Math.min(0, width - right);
  const dy = Math.min(0, height - bottom);
  const placements = build.placements.map((p) => (dx || dy ? { ...p, x: p.x + dx, y: p.y + dy } : p));
  return { width, height, placements };
}

function extent(build: Build, catalog: ModuleCatalog) {
  const cells = build.placements.flatMap((p) => placeShape(moduleDef(catalog, p.module), p).cells);
  if (cells.length === 0) return { left: 0, right: 0, top: 0, bottom: 0 };
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  return { left: Math.min(...xs), right: Math.max(...xs) + 1, top: Math.min(...ys), bottom: Math.max(...ys) + 1 };
}
