import { describe, expect, it } from 'vitest';
import { MODULES } from '../src/sim/content/modules.ts';
import { JAM_TICKS, SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import { Pipeline } from '../src/sim/pipeline/pipeline.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { damageOfOneSlug, DOWN, layout, LEFT, loopGun, RIGHT, run, TEST_SUIT, UP } from './helpers.ts';

const SECOND = TICKS_PER_SECOND;

function withExtras(build: Build, ...extras: Parameters<typeof layout>[0]): Build {
  const added = layout(extras).placements.map((p) => ({ ...p, id: `extra-${p.id}` }));
  return { ...build, placements: [...build.placements, ...added] };
}

const straight = layout([['long-barrel', 2, 0], ['accelerator', 2, 3], ['generator', 2, 5], ['feeder', 2, 7]]);

describe('damage table from the plan', () => {
  it('generator, then accelerator: 30', () => {
    expect(damageOfOneSlug(straight)).toBeCloseTo(30);
  });

  it('accelerator, then generator: 25', () => {
    const build = layout([['long-barrel', 2, 0], ['generator', 2, 3], ['accelerator', 2, 5], ['feeder', 2, 7]]);
    expect(damageOfOneSlug(build)).toBeCloseTo(25);
  });

  it('generator, then split: 24 in total', () => {
    const { shots } = run(
      layout([['long-barrel', 1, 0], ['long-barrel', 3, 0], ['splitter', 1, 3], ['generator', 2, 5], ['feeder', 2, 7]]),
      1,
      300,
      TEST_SUIT,
      { thermal: false },
    );
    expect(shots.map((s) => s.damage)).toEqual([12, 12]);
  });

  it('split, then a generator pass for each half: 44 in total', () => {
    const build = layout([
      ['long-barrel', 1, 0], ['long-barrel', 3, 0],
      ['generator', 1, 3], ['generator', 3, 3],
      ['splitter', 1, 5], ['feeder', 2, 7],
    ]);
    expect(damageOfOneSlug(build)).toBeCloseTo(44);
  });

  it('generator and accelerator, looped 5 times: 184', () => {
    const { shots } = run(loopGun(100), 1, 900, TEST_SUIT, { thermal: false });
    expect(shots).toHaveLength(1);
    expect(shots[0].damage).toBeCloseTo(184);
    expect(shots[0].charge).toBeCloseTo(104);
  });
});

describe('modules', () => {
  it('feeder emits 4 slugs per second while the trigger is held, then stops', () => {
    const gun = layout([['long-barrel', 0, 0], ['feeder', 0, 3]]);
    expect(run(gun, 5 * SECOND, 10 * SECOND).shots).toHaveLength(20);
  });

  it('compressor fuses 3 packets and keeps their total damage', () => {
    const gun = layout([['long-barrel', 0, 0], ['compressor', 0, 3], ['feeder', 0, 5]]);
    const { shots } = run(gun, 3 * SECOND, 5 * SECOND);
    expect(shots.map((s) => s.damage)).toEqual([12, 12, 12, 12]);
  });

  it('merger takes turns between its lines', () => {
    // The left line carries slugs of 4, the right line fused packets of 12.
    const gun = layout([
      ['scatter-muzzle', 1, 0], ['merger', 0, 1],
      ['feeder', 0, 3], ['compressor', 2, 3], ['feeder', 2, 5],
    ]);
    const { shots } = run(gun, 10 * SECOND, 12 * SECOND);
    expect(shots.filter((s) => s.damage === 4)).toHaveLength(40);
    expect(shots.filter((s) => s.damage === 12)).toHaveLength(13);
  });

  it('gate releases at its threshold and can be swapped', () => {
    const gun = (threshold: number, swapped = false) =>
      layout([
        ['scatter-muzzle', 0, 0], ['gate', 0, 1, UP, { threshold, swapped }], ['long-barrel', 1, 1, RIGHT], ['feeder', 0, 2],
      ]);
    const muzzle = (build: Build) => run(build, 1, 60).events.map((e) => e.placementId);
    expect(muzzle(gun(4))).toEqual(['scatter-muzzle-0']);
    expect(muzzle(gun(5))).toEqual(['long-barrel-2']);
    expect(muzzle(gun(4, true))).toEqual(['long-barrel-2']);
  });

  it('igniter turns heat into burn and leaves the generator cooler', () => {
    const plain = layout([['long-barrel', 1, 0], ['conduit', 1, 3], ['conduit', 1, 4], ['generator', 1, 5], ['feeder', 1, 7]]);
    const lit = layout([['long-barrel', 1, 0], ['igniter', 1, 3], ['generator', 2, 5], ['feeder', 2, 7]]);
    const a = run(plain, 5 * SECOND, 5 * SECOND);
    const b = run(lit, 5 * SECOND, 5 * SECOND);
    expect(a.sim.totals.burnFired).toBe(0);
    expect(b.sim.totals.burnFired).toBeGreaterThan(20);
    expect(temperatureOf(b.sim, 'generator')).toBeLessThan(temperatureOf(a.sim, 'generator') / 2);
  });

  it('conduits carry packets around corners', () => {
    const gun = layout([
      ['conduit-right', 0, 0], ['conduit', 1, 0, RIGHT], ['conduit-right', 2, 0, RIGHT], ['conduit-right', 2, 1, DOWN],
      ['scatter-muzzle', 1, 1, LEFT], ['feeder', 0, 1],
    ]);
    expect(run(gun, 1, 60).shots).toHaveLength(1);
  });
});

describe('heat', () => {
  it('overheats a generator without cooling, then restarts it', () => {
    const { events } = run(straight, 30 * SECOND, 60 * SECOND);
    const types = events.filter((e) => e.type === 'overheated' || e.type === 'restarted').map((e) => e.type);
    expect(types.slice(0, 2)).toEqual(['overheated', 'restarted']);
  });

  it('cooling that touches the generator raises sustained damage', () => {
    const fired = (build: Build) => run(build, 30 * SECOND, 30 * SECOND).sim.totals.damageFired;
    const none = fired(straight);
    const radiator = fired(withExtras(straight, ['radiator', 4, 5]));
    const pump = fired(withExtras(straight, ['coolant-pump', 4, 5]));
    const farAway = fired(withExtras(straight, ['radiator', 8, 5]));
    expect(radiator).toBeGreaterThan(none * 1.3);
    expect(pump).toBeGreaterThan(radiator);
    expect(farAway).toBe(none);
  });

  it('a cooled loop beats the same modules in a straight line', () => {
    const cooledLine = withExtras(straight, ['coolant-pump', 4, 5]);
    const cooledLoop = withExtras(loopGun(30), ['coolant-pump', 5, 1]);
    const fired = (build: Build) => run(build, 30 * SECOND, 30 * SECOND, SUITS.mid).sim.totals.damageFired;
    expect(fired(cooledLoop)).toBeGreaterThan(fired(cooledLine) * 1.15);
  });
});

describe('power', () => {
  it('slows powered modules when the battery is empty', () => {
    const weak = { ...SUITS.early, batteryCapacity: 5, recharge: 4 };
    const { sim } = run(straight, 20 * SECOND, 20 * SECOND, weak, { thermal: false });
    expect(sim.totals.energyUsed).toBeLessThanOrEqual(5 + 4 * 20 + 1e-6);
    expect(sim.totals.shots).toBeGreaterThan(5);
    expect(sim.totals.shots).toBeLessThan(40);
  });
});

describe('jams', () => {
  it('a packet with nowhere to go bursts after 2 seconds, as heat', () => {
    const gun = layout([['generator', 0, 0], ['feeder', 0, 2]]);
    const { events } = run(gun, 1, 4 * SECOND, TEST_SUIT, { thermal: false });
    expect(events).toEqual([{ type: 'burst', placementId: 'generator-0', heat: 12 }]);
  });

  it('waits no longer than 2 seconds when only half of a split packet gets away', () => {
    // Both branches are dead ends that clear at slightly different times.
    const gun = layout([
      ['conduit', 1, 1], ['igniter', 2, 0], ['splitter', 1, 2], ['compressor', 2, 4], ['feeder', 2, 6],
    ]);
    const sim = new Pipeline(gun, MODULES, TEST_SUIT, { thermal: false });
    let blocked = 0;
    let longest = 0;
    for (let tick = 0; tick < 20 * SECOND; tick++) {
      sim.step(true);
      blocked = sim.status().find((s) => s.module === 'splitter')!.state === 'blocked' ? blocked + 1 : 0;
      longest = Math.max(longest, blocked);
    }
    expect(longest).toBeGreaterThan(JAM_TICKS / 2);
    expect(longest).toBeLessThanOrEqual(JAM_TICKS);
  });

  it('a feeder with nowhere to send its slug just waits', () => {
    expect(run(layout([['feeder', 0, 0]]), 10 * SECOND, 10 * SECOND).events).toEqual([]);
  });

  it('a completely full loop keeps turning', () => {
    const { sim } = run(loopGun(Infinity), 20 * SECOND, 20 * SECOND, TEST_SUIT, { thermal: false });
    const ring = sim.status().filter((s) => !['feeder', 'scatter-muzzle', 'conduit-left'].includes(s.module));
    expect(ring.every((s) => s.packets.length === 1)).toBe(true);
    // Every packet still gains charge with each lap.
    const before = Math.max(...ring.map((s) => s.packets[0].packet.charge));
    for (let i = 0; i < 2 * JAM_TICKS + 20 * SECOND; i++) {
      const bursts = sim.step(true).filter((e) => e.type === 'burst').map((e) => e.placementId);
      expect(bursts.filter((id) => !id.startsWith('conduit-left'))).toEqual([]);
    }
    expect(Math.max(...sim.status().flatMap((s) => s.packets.map((p) => p.packet.charge)))).toBeGreaterThan(before);
  });
});

describe('repeatability', () => {
  it('does not depend on the order modules were placed', () => {
    const build = withExtras(loopGun(60), ['radiator', 5, 1], ['coolant-pump', 2, 1]);
    const reversed = { ...build, placements: [...build.placements].reverse() };
    const a = run(build, 20 * SECOND, 25 * SECOND, SUITS.mid);
    const b = run(reversed, 20 * SECOND, 25 * SECOND, SUITS.mid);
    expect(b.events).toEqual(a.events);
    expect(b.sim.totals).toEqual(a.sim.totals);
  });
});

function temperatureOf(sim: Pipeline, module: keyof typeof MODULES): number {
  return sim.status().find((s) => s.module === module)!.temperature;
}
