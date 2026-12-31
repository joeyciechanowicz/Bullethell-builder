import { describe, expect, test } from 'vitest';
import { canImprove, improveSuit, type Loot, startingLoot, suitPrice, wear } from '../src/sim/collection.ts';
import { FIRST_SUIT, gridAt, SUIT_PARTS, SUIT_PRICES, suitAt } from '../src/sim/content/suit-parts.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { GRID_SIZES, STAGE_GRIDS, SUITS } from '../src/sim/content/tuning.ts';
import { resizeGrid } from '../src/sim/pipeline/arrange.ts';
import { buildLoad } from '../src/sim/pipeline/grid.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { createEditor, edit } from '../src/ui/editor.ts';

const rich = (scrap: number, cores: number): Loot => ({ ...startingLoot(), scrap, cores });
const best = Object.fromEntries(SUIT_PARTS.map((part) => [part, SUIT_PRICES[part].length])) as typeof FIRST_SUIT;

describe('the suit', () => {
  test('starts as the first one, and ends as the last', () => {
    expect(suitAt(FIRST_SUIT)).toEqual(SUITS.early);
    expect(suitAt(best)).toEqual(SUITS.late);
    for (const kind of ['gun', 'shield'] as const) {
      expect(gridAt(FIRST_SUIT, kind)).toEqual(STAGE_GRIDS.early[kind]);
      expect(gridAt(best, kind)).toEqual(GRID_SIZES[kind].at(-1));
    }
  });

  test('first carries exactly what everyone begins with', () => {
    const { gun, shield } = wear(startingLoot(), { gun: STARTERS[0].build, shield: STARTER_SHIELDS[0].build });
    expect(resizeGrid(gun, gridAt(FIRST_SUIT, 'gun'), MODULES)).not.toBeNull();
    expect(resizeGrid(shield, gridAt(FIRST_SUIT, 'shield'), MODULES)).not.toBeNull();
    expect(buildLoad(gun, MODULES).weight + buildLoad(shield, MODULES).weight).toBeLessThanOrEqual(SUITS.early.weightCap);
  });

  test('gets dearer with every upgrade, and never asks for cores before the deepest zone matters', () => {
    for (const part of SUIT_PARTS) {
      const prices = SUIT_PRICES[part];
      for (let i = 1; i < prices.length; i++) {
        expect(prices[i].scrap, part).toBeGreaterThan(prices[i - 1].scrap);
        expect(prices[i].cores, part).toBeGreaterThanOrEqual(prices[i - 1].cores);
      }
      expect(prices[0].cores).toBe(0);
    }
  });

  test('adds up to the agreed totals', () => {
    const total = (key: 'scrap' | 'cores', cheap: boolean) =>
      Object.values(SUIT_PRICES).flat().filter((p) => (p.cores === 0) === cheap).reduce((sum, p) => sum + p[key], 0);
    expect([total('scrap', true), total('scrap', false), total('cores', false)]).toEqual([3290, 45_300, 46]);
  });

  test('is paid for one part at a time', () => {
    const loot = improveSuit(rich(200, 0), 'weight');
    expect(loot).toMatchObject({ scrap: 120, suit: { ...FIRST_SUIT, weight: 1 } });
    expect(suitAt(loot.suit).weightCap).toBe(50);
    expect(improveSuit(loot, 'weight')).toBe(loot); // The second costs 160.
    expect(suitPrice(rich(0, 0), 'gun')).toEqual({ scrap: 600, cores: 0 });
  });

  test('needs both scrap and cores later on, and ends somewhere', () => {
    const suit = { ...FIRST_SUIT, gun: 1 };
    expect(canImprove({ ...rich(2500, 2), suit }, 'gun')).toBe(false);
    expect(canImprove({ ...rich(2499, 3), suit }, 'gun')).toBe(false);
    expect(improveSuit({ ...rich(2500, 3), suit }, 'gun')).toMatchObject({ scrap: 0, cores: 0, suit: { gun: 2 } });
    const done = { ...rich(1e9, 1e9), suit: best };
    for (const part of SUIT_PARTS) {
      expect(suitPrice(done, part)).toBeNull();
      expect(improveSuit(done, part)).toBe(done);
    }
  });
});

test('undoing after buying a grid goes back a step, but keeps the grid', () => {
  const [small, large] = GRID_SIZES.gun;
  const gun = resizeGrid(STARTERS[0].build, small, MODULES)!;
  let editor = edit(createEditor(gun), { type: 'remove', id: gun.placements[0].id });
  editor = edit(editor, { type: 'grow', size: large });
  expect(editor.build).toMatchObject(large);
  editor = edit(editor, { type: 'undo' });
  expect(editor.build).toMatchObject(large);
  expect(editor.build.placements).toHaveLength(gun.placements.length);
  expect(edit(editor, { type: 'redo' }).build).toMatchObject(large);
});
