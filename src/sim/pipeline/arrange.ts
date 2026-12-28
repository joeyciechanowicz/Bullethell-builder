import { checkPlacement, type Load } from './grid.ts';
import type { Build, ModuleCatalog, Placement, Rotation, Suit } from './types.ts';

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
