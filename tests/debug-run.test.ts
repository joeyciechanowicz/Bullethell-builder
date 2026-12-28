import { describe, expect, it } from 'vitest';
import { benchTest } from '../src/sim/bench.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { DEBUG_TICKS, DebugRun } from '../src/sim/pipeline/debug-run.ts';
import type { Suit } from '../src/sim/pipeline/types.ts';
import { layout } from './helpers.ts';

const starter = (name: string) => {
  const { build, suit } = STARTERS.find((s) => s.name === name)!;
  return new DebugRun(build, MODULES, SUITS[suit]);
};
const run = (entries: Parameters<typeof layout>[0], suit: Suit = SUITS.late) =>
  new DebugRun(layout(entries, 8, 6), MODULES, suit);
/** Everything on show, for comparing two moments. */
const picture = (r: DebugRun) => ({
  status: r.gun.status(),
  battery: r.gun.battery,
  totals: r.gun.totals,
  traces: [...r.tracer.traces.values()],
  lastShots: r.lastShots,
});

describe('moving through time', () => {
  it.each(STARTERS)('$name plays out exactly like the bench test', ({ build, suit }) => {
    const r = new DebugRun(build, MODULES, SUITS[suit]);
    r.seek(DEBUG_TICKS);
    const bench = benchTest(build, MODULES, SUITS[suit]);
    expect(r.gun.totals.damageFired / 30).toBeCloseTo(bench.damagePerSecond);
    expect(r.finished).toBe(true);
    r.step();
    expect(r.tick).toBe(DEBUG_TICKS);
  });

  it('going back shows the same moment again', () => {
    const r = starter('Cooled loop');
    r.seek(400);
    const first = structuredClone(picture(r));
    r.seek(900);
    r.seek(400);
    expect(picture(r)).toEqual(first);
    r.seek(-5);
    expect(r.tick).toBe(0);
  });
});

describe('following a packet', () => {
  it('records what each module did', () => {
    const r = starter('Simple repeater');
    r.seek(60);
    const { steps, end } = r.trace(1)!;
    expect(steps.map((s) => r.gun.status().find((m) => m.placementId === s.placementId)!.module)).toEqual([
      'feeder', 'conduit-left', 'generator', 'accelerator', 'scatter-muzzle',
    ]);
    expect(steps[2]).toMatchObject({ before: { charge: 4 }, after: { charge: 28 }, efficiency: 1.2 });
    expect(end).toMatchObject({ type: 'fired', shot: { damage: steps[4].before!.momentum } });
    // No gaps: it arrives in each module as it leaves the last.
    for (let i = 1; i < steps.length; i++) expect(steps[i].arrivedAt).toBe(steps[i - 1].leftAt);
  });

  it('gives each part of a split its own history', () => {
    const r = starter('Twin charge');
    r.seek(60);
    const [a, b] = [r.trace(1)!, r.trace(2)!];
    expect(a.steps[2]).toMatchObject({ split: true, before: { charge: 4 }, after: { charge: 2 } });
    expect(b.steps.slice(0, 2)).toEqual(a.steps.slice(0, 2));
    expect(a.steps[3].placementId).not.toBe(b.steps[3].placementId);
    expect([a.end?.type, b.end?.type]).toEqual(['fired', 'fired']);
  });

  it('follows a packet into the one it joins', () => {
    const r = run([['feeder', 0, 4], ['compressor', 0, 2]]);
    r.seek(50);
    const merged = r.trace(1)!;
    expect(merged.id).toBe(3);
    expect(merged.steps[1]).toMatchObject({ joined: 2, before: { charge: 4 }, after: { charge: 12 } });
  });

  it('counts burn added by an igniter', () => {
    const r = starter('Burner');
    r.seek(600);
    const step = r.trace(8)!.steps[3];
    expect(step.after!.burn).toBeGreaterThan(step.before!.burn);
  });

  it('jumps from one module to the next', () => {
    const r = starter('Simple repeater');
    r.toNextStop(1);
    // A slug leaves the feeder in the same step it is made.
    expect(r.trace(1)!.steps).toHaveLength(2);
    for (let length = 3; length <= 5; length++) {
      r.toNextStop(1);
      expect(r.trace(1)!.steps).toHaveLength(length);
    }
    r.toNextStop(1);
    expect(r.trace(1)!.end?.type).toBe('fired');
  });

  it('accounts for every packet in the gun', () => {
    for (const { name } of STARTERS) {
      const r = starter(name);
      for (let i = 0; i < 1200; i++) {
        r.step();
        for (const m of r.gun.status()) {
          for (const { packet } of m.packets) {
            const trace = r.tracer.traceOf(packet)!;
            expect(trace.end).toBeNull();
            expect(trace.steps.at(-1)!.placementId).toBe(m.placementId);
          }
        }
      }
    }
  });
});

describe('finding problems', () => {
  it('finds an overheating generator and blames it for the jams it causes', () => {
    const r = starter('Simple repeater');
    const generator = r.gun.status().find((m) => m.module === 'generator')!.placementId;
    const hot = r.problems.find((p) => p.type === 'overheated')!;
    expect(hot).toMatchObject({ placementId: generator });
    const jams = r.problems.filter((p) => p.type === 'jammed');
    expect(jams.length).toBeGreaterThan(0);
    for (const jam of jams) expect(jam.cause).toEqual({ type: 'overheated', placementId: generator });

    r.seek(hot.firstTick - 1);
    expect(r.gun.overheated).toBe(false);
    r.step();
    expect(r.gun.overheated).toBe(true);
  });

  it('traces a jam through several full modules to a loose exit', () => {
    const r = run([['feeder', 0, 4], ['conduit', 0, 3], ['conduit', 0, 2], ['conduit', 0, 1]]);
    const last = r.gun.status().find((m) => m.packets.length === 0 && m.module === 'conduit')!;
    const jam = r.problems[0];
    expect(jam).toMatchObject({ type: 'jammed', cause: { type: 'unconnected', placementId: last.placementId } });
    r.seek(jam.firstTick - 1);
    const stuck = r.gun.status().filter((m) => m.state === 'blocked' && m.module === 'conduit');
    expect(stuck).toHaveLength(3);
    for (const m of stuck) expect(r.whyStuck(m.placementId)).toEqual(jam.type === 'jammed' && jam.cause);
  });

  it('reports an empty battery', () => {
    const { build } = STARTERS[3];
    const weak = new DebugRun(build, MODULES, { ...SUITS.mid, recharge: 5 });
    expect(weak.problems.some((p) => p.type === 'battery')).toBe(true);
    expect(starter('Cooled loop').problems).toEqual([]);
  });
});
