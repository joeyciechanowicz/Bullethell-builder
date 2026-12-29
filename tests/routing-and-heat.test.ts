import { describe, expect, it } from 'vitest';
import { benchTest } from '../src/sim/bench.ts';
import { MODULES, type ModuleId, worksIn } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { DebugRun } from '../src/sim/pipeline/debug-run.ts';
import { Pipeline } from '../src/sim/pipeline/pipeline.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { layout, RIGHT, run, TEST_SUIT } from './helpers.ts';

/** Damage per second in each stretch of a long fight. */
function stretches(build: Build, seconds: number, count: number): number[] {
  const sim = new Pipeline(build, MODULES, TEST_SUIT);
  return Array.from({ length: count }, () => {
    const before = sim.totals.damageFired;
    for (let i = 0; i < seconds * 60; i++) sim.step(true);
    return (sim.totals.damageFired - before) / seconds;
  });
}

describe('crossover', () => {
  const crossing = (extra: Parameters<typeof layout>[0]) =>
    layout([['feeder', 3, 4], ['crossover', 3, 3], ['heavy-feeder', 1, 3, RIGHT], ...extra]);

  it('carries two lines straight across each other', () => {
    const { sim, shots } = run(crossing([['long-barrel', 3, 0], ['scatter-muzzle', 4, 3, RIGHT]]), 240, 300);
    expect(shots.filter((s) => s.pellets === 1).every((s) => s.damage === 4)).toBe(true);
    expect(shots.filter((s) => s.pellets === 5).map((s) => s.damage)).toEqual([60, 60, 60, 60]);
    expect(sim.totals.bursts).toBe(0);
  });

  it('holds up both lines when one is blocked', () => {
    const { sim, shots } = run(crossing([['long-barrel', 3, 0]]), 600, 600);
    expect(sim.totals.bursts).toBeGreaterThan(2);
    const { shots: free } = run(layout([['feeder', 3, 4], ['crossover', 3, 3], ['long-barrel', 3, 0]]), 600, 600);
    expect(shots.length).toBeLessThan(free.length * 0.5);
  });
});

describe('overflow valve', () => {
  const gun = (module: ModuleId) =>
    layout([
      ['feeder', 3, 7], [module, 3, 6], ['generator', 3, 4], ['accelerator', 3, 2], ['scatter-muzzle', 3, 1],
      ['scatter-muzzle', 4, 6, RIGHT],
    ]);
  const longestSilence = (build: Build) => {
    const sim = new Pipeline(build, MODULES, TEST_SUIT);
    let silent = 0;
    let longest = 0;
    for (let tick = 0; tick < 60 * 60; tick++) {
      silent = sim.step(true).some((e) => e.type === 'shot') ? 0 : silent + 1;
      longest = Math.max(longest, silent);
    }
    return longest / 60;
  };

  it('sends everything ahead while there is room', () => {
    const { shots } = run(gun('overflow-valve'), 240, 300);
    expect(Math.min(...shots.map((s) => s.damage))).toBeGreaterThan(20);
  });

  it('keeps a gun firing while the way ahead is shut down', () => {
    expect(longestSilence(gun('conduit'))).toBeGreaterThan(5);
    expect(longestSilence(gun('overflow-valve'))).toBeLessThan(1);
  });

  it('still jams if both ways are blocked', () => {
    const { sim } = run(layout([['feeder', 0, 1], ['overflow-valve', 0, 0]]), 300, 300);
    expect(sim.totals.bursts).toBeGreaterThan(0);
  });
});

describe('heat pipe and heat sink', () => {
  /** A generator with only one free side. */
  const walled = (...cooling: Parameters<typeof layout>[0]) =>
    layout([
      ['feeder', 1, 5, RIGHT], ['conduit-left', 3, 5, RIGHT], ['generator', 3, 3], ['accelerator', 3, 1], ['scatter-muzzle', 3, 0],
      ['gate', 2, 3], ['gate', 2, 4], ['gate', 4, 5], ['gate', 5, 4], ['gate', 4, 2], ...cooling,
    ]);
  const around: Parameters<typeof layout>[0] = [['radiator', 5, 2, RIGHT], ['radiator', 6, 4, RIGHT]];

  it('a pipe reaches radiators that a radiator chain would starve', () => {
    const [chain] = stretches(walled(['radiator', 5, 3, RIGHT], ...around, ['radiator', 7, 2]), 60, 1);
    const [pipe] = stretches(walled(['heat-pipe', 5, 3, RIGHT], ...around, ['radiator', 8, 3]), 60, 1);
    expect(pipe).toBeGreaterThan(chain * 1.1);
  });

  it('a pipe gets rid of nothing by itself', () => {
    const { sim } = run(walled(['heat-pipe', 5, 3, RIGHT]), 3600, 3600);
    const { sim: without } = run(walled(), 3600, 3600);
    expect(sim.totals.damageFired).toBeLessThan(without.totals.damageFired * 1.05);
  });

  it('a sink beats a radiator in a short fight, and loses to it in a long one', () => {
    const line = (module: ModuleId) =>
      layout([
        ['feeder', 1, 5, RIGHT], ['conduit-left', 3, 5, RIGHT], ['generator', 3, 3], ['accelerator', 3, 1],
        ['scatter-muzzle', 3, 0], [module, 5, 3],
      ]);
    const sink = stretches(line('heat-sink'), 15, 8);
    const radiator = stretches(line('radiator'), 15, 8);
    expect(sink[0]).toBeGreaterThan(radiator[0]);
    expect(sink[7]).toBeLessThan(radiator[7] * 0.9);
  });
});

describe('heat-engine', () => {
  const recycler = STARTERS.find((s) => s.name === 'Recycler')!.build;
  const swapped = (to: ModuleId): Build => ({
    ...recycler,
    placements: recycler.placements.map((p) => (p.module === 'heat-engine' ? { ...p, module: to } : p)),
  });

  it('feeds a gun that needs more power than the suit has', () => {
    const { damagePerSecond, batteryEmptyAt } = benchTest(recycler, MODULES, SUITS.mid);
    const radiators = benchTest(swapped('radiator'), MODULES, SUITS.mid);
    expect(damagePerSecond).toBeGreaterThan(radiators.damagePerSecond * 1.15);
    expect(batteryEmptyAt ?? Infinity).toBeGreaterThan(radiators.batteryEmptyAt!);
  });

  it('is worse than a pump when there is power to spare', () => {
    const dps = (build: Build) => benchTest(build, MODULES, TEST_SUIT).damagePerSecond;
    expect(dps(recycler)).toBeLessThan(dps(swapped('coolant-pump')));
  });

  it('makes nothing from a cool gun', () => {
    const { sim } = run(layout([['feeder', 0, 2], ['scatter-muzzle', 0, 1], ['heat-engine', 1, 1]]), 600, 600);
    expect(sim.totals.energyMade).toBe(0);
  });

  it('stays out of shields, where hits would charge the battery', () => {
    expect(worksIn('heat-engine', 'shield')).toBe(false);
  });
});

describe('delay coil in a gun', () => {
  const build = layout([['feeder', 0, 4], ['delay-coil', 0, 2], ['scatter-muzzle', 0, 1]]);

  it('lets each packet out 1.5 seconds later', () => {
    const { shots } = run(build, 60, 85);
    expect(shots).toHaveLength(0);
    expect(run(build, 60, 240).shots).toHaveLength(4);
  });

  it('shows up in the debugger', () => {
    const debug = new DebugRun(build, MODULES, SUITS.mid);
    debug.seek(200);
    const steps = debug.trace(1)!.steps;
    expect(steps.map((s) => s.placementId)).toEqual(['feeder-0', 'delay-coil-1', 'scatter-muzzle-2']);
    expect(steps[1].finishedAt! - steps[1].arrivedAt).toBe(90);
    expect(steps[1].leftAt).not.toBeNull();
  });
});

