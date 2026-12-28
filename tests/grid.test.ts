import { describe, expect, it } from 'vitest';
import { MODULES } from '../src/sim/content/modules.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { checkPlacement, compileGrid, layoutWarnings, placeShape } from '../src/sim/pipeline/grid.ts';
import type { Placement, Rotation } from '../src/sim/pipeline/types.ts';
import { DOWN, layout, LEFT, loopGun, RIGHT, TEST_SUIT, UP } from './helpers.ts';

describe('module definitions', () => {
  it.each(Object.values(MODULES))('$name has ports on its own outer edges', (def) => {
    const filled = new Set(def.cells.map((c) => `${c.x},${c.y}`));
    const step = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (const p of [...def.inputs, ...def.outputs]) {
      expect(filled).toContain(`${p.x},${p.y}`);
      expect(filled).not.toContain(`${p.x + step[p.dir][0]},${p.y + step[p.dir][1]}`);
    }
  });
});

describe('rotation', () => {
  it('turns cells and ports clockwise together', () => {
    const at = (rotation: Rotation) => placeShape(MODULES.accelerator, { x: 3, y: 3, rotation });
    expect(at(UP).outputs).toEqual([{ x: 3, y: 3, dir: UP }]);
    expect(at(RIGHT).outputs).toEqual([{ x: 4, y: 3, dir: RIGHT }]);
    expect(at(RIGHT).inputs).toEqual([{ x: 3, y: 3, dir: LEFT }]);
    expect(at(DOWN).outputs).toEqual([{ x: 3, y: 4, dir: DOWN }]);
    expect(at(LEFT).outputs).toEqual([{ x: 3, y: 3, dir: LEFT }]);
  });
});

describe('connections', () => {
  it('links ports only when they face each other', () => {
    const joined = compileGrid(layout([['accelerator', 0, 0], ['generator', 0, 2]]), MODULES);
    expect(joined[1].links).toEqual([{ to: 0, input: 0 }]);
    const turned = compileGrid(layout([['accelerator', 0, 0, DOWN], ['generator', 0, 2]]), MODULES);
    expect(turned[1].links).toEqual([null]);
  });

  it('counts shared edges between neighbours', () => {
    const nodes = compileGrid(layout([['generator', 0, 0], ['radiator', 2, 0]]), MODULES);
    expect(nodes[0].neighbours).toEqual([{ index: 1, edges: 2 }]);
  });

  it('warns about loose ends', () => {
    expect(layoutWarnings(loopGun(), MODULES)).toEqual([]);
    const messages = layoutWarnings(layout([['feeder', 0, 0]]), MODULES).map((w) => w.message);
    expect(messages).toEqual(['This gun has no barrel', 'Bullet feeder has an output that leads nowhere']);
  });
});

describe('placement', () => {
  const build = layout([['generator', 0, 0]], 4, 4);
  const place = (module: string, x: number, y: number, rotation: Rotation = UP): Placement => ({
    id: 'new',
    module,
    x,
    y,
    rotation,
  });

  it('accepts a module that fits', () => {
    expect(checkPlacement(build, place('feeder', 2, 0), MODULES, TEST_SUIT)).toEqual({ ok: true });
  });

  it('says why a module cannot go somewhere', () => {
    const problem = (p: Placement, suit = TEST_SUIT, load = { weight: 0, idlePower: 0 }) => {
      const result = checkPlacement(build, p, MODULES, suit, load);
      return result.ok ? null : result.problem;
    };
    expect(problem(place('feeder', 0, 3))).toBe('out-of-bounds');
    expect(problem(place('feeder', 1, 1))).toBe('overlap');
    expect(problem(place('feeder', 2, 0), { ...SUITS.early, weightCap: 17 })).toBe('too-heavy');
    expect(problem(place('feeder', 2, 0), { ...SUITS.early, idlePowerCap: 7 })).toBe('too-much-power');
    // The shield's load counts against the same suit.
    expect(problem(place('feeder', 2, 0), SUITS.early, { weight: 30, idlePower: 0 })).toBe('too-heavy');
  });

  it('lets a module move over its own old position, even when overloaded', () => {
    const moved = { ...build.placements[0], x: 1 };
    expect(checkPlacement(build, moved, MODULES, { ...TEST_SUIT, weightCap: 5 }).ok).toBe(true);
  });
});
