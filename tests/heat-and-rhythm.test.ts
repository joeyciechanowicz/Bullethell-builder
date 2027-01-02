import { describe, expect, it } from 'vitest';
import { benchTest } from '../src/sim/bench.ts';
import { MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { plainPacket } from '../src/sim/pipeline/packet.ts';
import type { Build, ModuleDef, WorkContext } from '../src/sim/pipeline/types.ts';
import { layout, RIGHT, run } from './helpers.ts';

const boost = (module: ModuleId, ctx: Partial<WorkContext>) => {
  const context = { efficiency: 1, temperature: 0.5, sinceLast: Infinity, input: 0, config: {}, bonus: 1, held: [], stats: (MODULES[module] as ModuleDef).stats ?? {}, shield: false, ...ctx };
  return MODULES[module].process!(plainPacket(20), context).outputs![0]!.momentum / 20 - 1;
};
const starter = (name: string) => STARTERS.find((s) => s.name === name)!.build;
const swap = (build: Build, from: ModuleId, to: ModuleId): Build => ({
  ...build,
  placements: build.placements.map((p) => (p.module === from ? { ...p, module: to } : p)),
});
const dps = (build: Build) => benchTest(build, MODULES, SUITS.mid).damagePerSecond;

describe('feeders', () => {
  it('the heavy feeder sends one big slug a second', () => {
    const { shots } = run(layout([['heavy-feeder', 0, 1], ['scatter-muzzle', 0, 0]]), 300, 330);
    expect(shots.map((s) => s.damage)).toEqual([60, 60, 60, 60, 60]);
  });

  it('gains more from an accelerator than the bullet feeder, and less from a generator', () => {
    const line = (feeder: ModuleId, ...modules: ModuleId[]) =>
      dps(layout([[feeder, 0, 4], ...modules.map((m) => [m, 0, 2] as const), ['scatter-muzzle', 0, modules.length > 0 ? 1 : 3], ['radiator', 2, 2], ['radiator', 2, 0]] as Parameters<typeof layout>[0]));
    const gain = (feeder: ModuleId, module: ModuleId) => line(feeder, module) - line(feeder);
    expect(gain('heavy-feeder', 'accelerator')).toBeGreaterThan(gain('feeder', 'accelerator') * 2);
    expect(gain('heavy-feeder', 'generator')).toBeLessThan(gain('feeder', 'generator') / 2);
  });

  it('the heat feeder is slow until something heats it', () => {
    const cold = run(layout([['heat-feeder', 0, 1], ['scatter-muzzle', 0, 0]]), 600, 600).shots;
    expect(cold.at(-1)!.velocity).toBeCloseTo(0.5);
    const { shots } = run(starter('Furnace'), 1200, 1200);
    const warm = run(swap(starter('Furnace'), 'heat-feeder', 'feeder'), 1200, 1200).shots;
    expect(shots.at(-1)!.damage).toBeGreaterThan(warm.at(-1)!.damage);
  });
});

describe('furnace accelerator', () => {
  it.each([[0, 0.1], [0.4, 0.1], [0.6, 0.55], [0.8, 1], [0.99, 1]])('at %d heat adds %d velocity', (temperature, velocity) => {
    expect(boost('furnace-accelerator', { temperature })).toBeCloseTo(velocity);
  });

  it('makes no heat of its own, but still costs power', () => {
    const { sim } = run(layout([['feeder', 0, 0, RIGHT], ['furnace-accelerator', 2, 0, RIGHT], ['scatter-muzzle', 4, 0, RIGHT]]), 300, 300);
    expect(sim.totals.heatMade).toBeCloseTo(0);
    expect(sim.totals.energyUsed).toBeGreaterThan(0);
  });

  it('beats an accelerator without cooling, and loses to it with plenty', () => {
    const hot = starter('Furnace');
    const plain = swap(hot, 'furnace-accelerator', 'accelerator');
    expect(dps(hot)).toBeGreaterThan(dps(plain) * 1.3);
    const cooled = (b: Build): Build => ({ ...b, placements: [...b.placements, { id: 'pump', module: 'coolant-pump', x: 3, y: 1, rotation: 0 }] });
    expect(dps(cooled(hot))).toBeLessThan(dps(cooled(plain)));
  });
});

describe('resonator', () => {
  it.each([[4, 0.5], [8, 0.5], [14, 0.25], [20, 0], [Infinity, 0]])('packets %d steps apart gain %d velocity', (sinceLast, velocity) => {
    expect(boost('resonator', { sinceLast })).toBeCloseTo(velocity);
  });

  it('does nothing for a heavy feeder, and plenty for two lines that meet', () => {
    const { shots } = run(layout([['heavy-feeder', 0, 2], ['resonator', 0, 1], ['scatter-muzzle', 0, 0]]), 300, 330);
    expect(shots.every((s) => s.velocity === 1)).toBe(true);
    expect(dps(starter('Twin resonator'))).toBeGreaterThan(dps(swap(starter('Twin resonator'), 'resonator', 'conduit')) * 1.15);
  });
});
