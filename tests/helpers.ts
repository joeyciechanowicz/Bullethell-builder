import { BEST_GRADE } from '../src/sim/content/tuning.ts';
import { MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { Pipeline, type PipelineEvent, type PipelineOptions } from '../src/sim/pipeline/pipeline.ts';
import type { Build, ModuleConfig, Rotation, Shot, Suit } from '../src/sim/pipeline/types.ts';

export const UP = 0;
export const RIGHT = 1;
export const DOWN = 2;
export const LEFT = 3;

type Entry = [module: ModuleId, x: number, y: number, rotation?: Rotation, config?: ModuleConfig];

export function layout(entries: Entry[], width = 12, height = 12): Build {
  return {
    width,
    height,
    placements: entries.map(([module, x, y, rotation = UP, config], i) => ({
      id: `${module}-${i}`,
      module,
      x,
      y,
      rotation,
      config,
    })),
  };
}

/** Enough power that it never limits the test. */
export const TEST_SUIT: Suit = { weightCap: 1e6, idlePowerCap: 1e6, batteryCapacity: 1e6, recharge: 1e6 };

export interface Run {
  sim: Pipeline;
  shots: Shot[];
  events: PipelineEvent[];
}

export function run(build: Build, held: number, total: number, suit = TEST_SUIT, options: PipelineOptions = {}): Run {
  const sim = new Pipeline(build, MODULES, suit, options);
  const events: PipelineEvent[] = [];
  for (let tick = 0; tick < total; tick++) events.push(...sim.step(tick < held));
  return { sim, events, shots: events.flatMap((e) => (e.type === 'shot' ? [e.shot] : [])) };
}

export const shotWith = (over: Partial<Shot> = {}): Shot => ({
  damage: 10, charge: 10, velocity: 1, burn: 0, blast: 0, chill: 0, pellets: 1, spread: 0, range: 1, pierce: 0, mine: false, pulse: 0, ...over,
});

/** Sends one slug through at working temperature and returns the total damage fired. */
export function damageOfOneSlug(build: Build): number {
  return run(build, 1, 900, TEST_SUIT, { thermal: false }).sim.totals.damageFired;
}

/** A loop that fits the real gun grid: generator and accelerator, released at 100 charge. */
export function loopGun(threshold = 100): Build {
  return layout(
    [
      ['feeder', 0, 5, RIGHT],
      ['conduit-left', 2, 5, RIGHT],
      ['merger', 2, 3],
      ['generator', 3, 1],
      ['conduit-right', 3, 0],
      ['accelerator', 4, 0, RIGHT],
      ['gate', 6, 0, RIGHT, { threshold }],
      ['scatter-muzzle', 7, 0, RIGHT],
      ['conduit', 6, 1, DOWN],
      ['conduit', 6, 2, DOWN],
      ['conduit', 6, 3, DOWN],
      ['conduit', 6, 4, DOWN],
      ['conduit-right', 6, 5, DOWN],
      ['conduit', 5, 5, LEFT],
      ['conduit-right', 4, 5, LEFT],
    ],
    8,
    6,
  );
}

/** Owned copies of a module, from how many there are of each grade. */
export function grades(counts: Record<number, number>): number[] {
  return Array.from({ length: BEST_GRADE + 1 }, (_, grade) => counts[grade] ?? 0);
}
