import { describe, expect, it } from 'vitest';
import { BENCH_SECONDS, benchTest, shieldTest } from '../src/sim/bench.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { GUN_GRIDS, STAGE_GRIDS, SUITS } from '../src/sim/content/tuning.ts';
import { firstFreeSpot, resizeGrid, rotateInPlace } from '../src/sim/pipeline/arrange.ts';
import { buildLoad, layoutWarnings } from '../src/sim/pipeline/grid.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { decodeBuild, encodeBuild } from '../src/storage/build-code.ts';
import { createEditor, edit, freshId, type EditorAction } from '../src/ui/editor.ts';
import { layout, run, TEST_SUIT } from './helpers.ts';

const empty = { ...GUN_GRIDS[1], placements: [] };
const feeder = { id: 'm1', module: 'feeder', x: 0, y: 0, rotation: 0 } as const;

describe('starter guns', () => {
  it.each(STARTERS)('$name is complete, fits its suit and fires', ({ build, suit }) => {
    expect(layoutWarnings(build, MODULES)).toEqual([]);
    expect(build).toMatchObject(STAGE_GRIDS[suit].gun);
    const load = buildLoad(build, MODULES);
    expect(load.weight).toBeLessThanOrEqual(SUITS[suit].weightCap);
    expect(load.idlePower).toBeLessThanOrEqual(SUITS[suit].idlePowerCap);
    expect(benchTest(build, MODULES, SUITS[suit]).damagePerSecond).toBeGreaterThan(40);
  });
});

describe('bench test', () => {
  it('reports what the real simulation does', () => {
    const { build } = STARTERS[0];
    const bench = benchTest(build, MODULES, SUITS.early);
    const ticks = BENCH_SECONDS * 60;
    const { sim, shots, events } = run(build, ticks, ticks, SUITS.early);
    expect(bench.damagePerSecond).toBeCloseTo(sim.totals.damageFired / BENCH_SECONDS);
    expect(bench.shotsPerSecond).toBeCloseTo(shots.length / BENCH_SECONDS);
    expect(bench.overheats).toBe(events.filter((e) => e.type === 'overheated').length);
    expect(bench.overheats).toBeGreaterThan(0);
    expect(bench.hottest!.placementId).toBe('m3');
    expect(bench.busiest!.placementId).toBe('m3');
  });

  it('copes with an empty grid', () => {
    expect(benchTest(empty, MODULES, SUITS.early)).toMatchObject({ damagePerSecond: 0, damagePerShot: 0, hottest: null });
  });
});

describe('arranging', () => {
  const context = { catalog: MODULES, suit: TEST_SUIT };

  it('nudges a module that no longer fits when turned', () => {
    const build = layout([['long-barrel', 7, 0]], 8, 6);
    const turned = rotateInPlace({ build, ...context }, build.placements[0]);
    expect(turned).toMatchObject({ rotation: 1, x: 5, y: 0 });
  });

  it('gives up when there is no room to turn', () => {
    const build = layout([['long-barrel', 0, 0]], 1, 3);
    expect(rotateInPlace({ build, ...context }, build.placements[0])).toBeNull();
  });

  it('finds the first free spot', () => {
    const build = layout([['generator', 0, 0]], 4, 2);
    expect(firstFreeSpot({ build, ...context }, { id: 'n', module: 'feeder', rotation: 0 })).toMatchObject({ x: 2, y: 0 });
    expect(firstFreeSpot({ build, ...context }, { id: 'n', module: 'long-barrel', rotation: 0 })).toBeNull();
  });
});

describe('changing the grid size', () => {
  const loop = STARTERS.find((s) => s.name === 'Cooled loop')!.build;
  const largest = GUN_GRIDS.at(-1)!;

  it('grows without moving anything or changing the gun', () => {
    const bigger = resizeGrid(loop, largest, MODULES)!;
    expect(bigger).toMatchObject(largest);
    expect(bigger.placements).toEqual(loop.placements);
    expect(benchTest(bigger, MODULES, SUITS.mid)).toEqual(benchTest(loop, MODULES, SUITS.mid));
  });

  it('slides the gun over when a smaller grid would cut it off', () => {
    const far = layout([['generator', 8, 6], ['feeder', 7, 5]], 10, 8);
    const small = resizeGrid(far, GUN_GRIDS[0], MODULES)!;
    expect(small.placements.map((p) => [p.x, p.y])).toEqual([[4, 4], [3, 3]]);
    expect(resizeGrid(loop, GUN_GRIDS[0], MODULES)).toBeNull();
    expect(resizeGrid(empty, GUN_GRIDS[0], MODULES)).toEqual({ ...GUN_GRIDS[0], placements: [] });
  });

  it('only ever gets bigger as you upgrade', () => {
    for (let i = 1; i < GUN_GRIDS.length; i++) {
      expect(GUN_GRIDS[i].width).toBeGreaterThanOrEqual(GUN_GRIDS[i - 1].width);
      expect(GUN_GRIDS[i].height).toBeGreaterThanOrEqual(GUN_GRIDS[i - 1].height);
    }
  });
});

describe('editor', () => {
  const play = (...actions: EditorAction[]) => actions.reduce(edit, createEditor(empty));

  it('undoes and redoes placing, moving and removing', () => {
    let state = play(
      { type: 'put', placement: feeder },
      { type: 'put', placement: { ...feeder, x: 3 } },
      { type: 'remove', id: 'm1' },
    );
    const xs = () => state.build.placements.map((p) => p.x);
    expect(xs()).toEqual([]);
    state = edit(state, { type: 'undo' });
    expect(xs()).toEqual([3]);
    state = edit(state, { type: 'undo' });
    expect(xs()).toEqual([0]);
    state = edit(state, { type: 'redo' });
    expect(xs()).toEqual([3]);
    state = edit(state, { type: 'put', placement: { ...feeder, x: 5 } });
    expect(state.future).toEqual([]);
  });

  it('ignores a move that goes nowhere', () => {
    expect(play({ type: 'put', placement: feeder }, { type: 'put', placement: { ...feeder } }).past).toHaveLength(1);
  });

  it('drops the selection when undo removes that module', () => {
    const state = play({ type: 'put', placement: feeder }, { type: 'undo' });
    expect(state.selected).toBeNull();
  });

  it('hands out unused ids', () => {
    expect(freshId(empty)).toBe('m1');
    expect(freshId(layout([['feeder', 0, 0]]))).toBe('m1');
    expect(freshId(STARTERS[0].build)).toBe('m6');
  });
});

describe('build codes', () => {
  it.each(STARTERS)('$name survives a round trip', ({ build }) => {
    const back = decodeBuild(`  ${encodeBuild(build)}\n`)!;
    expect(benchTest(back, MODULES, SUITS.mid)).toEqual(benchTest(build, MODULES, SUITS.mid));
  });

  it('come back in the smallest grid that holds them', () => {
    expect(decodeBuild(encodeBuild(STARTERS[0].build))).toMatchObject(GUN_GRIDS[0]);
    expect(decodeBuild(encodeBuild(layout([['generator', 8, 6], ['feeder', 0, 0]], 10, 8)))).toMatchObject(GUN_GRIDS[3]);
  });

  it('keep guns and shields apart', () => {
    for (const { build } of STARTER_SHIELDS) {
      const text = encodeBuild(build, 'shield');
      const test = (shield: Build) => shieldTest(shield, STARTERS[0].build, MODULES, SUITS.mid);
      expect(test(decodeBuild(text, 'shield')!)).toEqual(test(build));
      expect(decodeBuild(text)).toBeNull();
      expect(decodeBuild(text.replace('SHIELD1-', 'GUN1-'))).toBeNull();
    }
  });

  const code = (data: unknown) => `GUN1-${btoa(JSON.stringify(data))}`;
  it.each([
    ['plain text', 'hello'],
    ['broken contents', 'GUN1-%%%'],
    ['not a list', code({})],
    ['an unknown module', code([['laser', 0, 0, 0]])],
    ['a built-in object name', code([['constructor', 0, 0, 0]])],
    ['a fractional position', code([['feeder', 0.5, 0, 0]])],
    ['a bad rotation', code([['feeder', 0, 0, 4]])],
    ['a module off the grid', code([['feeder', 0, 7, 0]])],
    ['overlapping modules', code([['feeder', 0, 0, 0], ['feeder', 0, 1, 0]])],
  ])('rejects %s', (_, text) => {
    expect(decodeBuild(text)).toBeNull();
  });
});
