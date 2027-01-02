import { describe, expect, test } from 'vitest';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { Shield } from '../src/sim/combat/shield.ts';
import { CRATE_SECONDS } from '../src/sim/content/expedition.ts';
import { MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { MOST_GUARD, MOST_STRIDE, SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import { Battery } from '../src/sim/pipeline/battery.ts';
import { graded } from '../src/sim/pipeline/graded.ts';
import { compileGrid, layoutWarnings } from '../src/sim/pipeline/grid.ts';
import { Pipeline } from '../src/sim/pipeline/pipeline.ts';
import type { Build, GridKind, ModuleDef } from '../src/sim/pipeline/types.ts';
import { layout, run, TEST_SUIT } from './helpers.ts';

type Entry = Parameters<typeof layout>[0][number];

/** Feeder, generator and barrel in a column, with whatever goes next to them. */
const gun = (...beside: Entry[]): Build => layout([['feeder', 5, 9], ['generator', 5, 7], ['scatter-muzzle', 5, 6], ...beside]);
const warnings = (build: Build, kind: GridKind = 'gun') => layoutWarnings(build, MODULES, kind).map((w) => w.message);
const shotsOf = (build: Build) => run(build, 1, 900, TEST_SUIT, { thermal: false }).shots;

test.each(['overclocker', 'amplifier', 'twin-mount', 'drill', 'servo-legs', 'plating', 'medkit'] as const)('%s does more at rare, and more again at epic', (id) => {
  const size = ({ haste = 0, amplifies = 0, twins = 0, drills = 0, stride = 0, guard = 0, mends = 0, venting }: ModuleDef) =>
    (1 + haste + amplifies + twins + drills + stride + guard + mends) * venting;
  const [common, rare, epic] = [4, 5, 10].map((grade) => size(graded({ ...MODULES[id], gains: undefined }, grade)));
  expect(rare).toBeGreaterThan(common);
  expect(epic).toBeGreaterThan(rare);
});

describe('an overclocker', () => {
  /** How long a module takes, with overclockers in these places. */
  const ticks = (module: ModuleId, ...at: [number, number][]) => {
    const build = gun(...at.map(([x, y]): Entry => ['overclocker', x, y]));
    const sim = new Pipeline(build, MODULES, TEST_SUIT, { thermal: false });
    const id = build.placements.find((p) => p.module === module)!.id;
    let busy = 0;
    for (let i = 0; i < 900; i++) {
      sim.step(i === 0);
      if (sim.status().find((s) => s.placementId === id)!.state === 'working') busy++;
    }
    return busy;
  };

  test('speeds up what it touches, and nothing else', () => {
    const plain = ticks('generator');
    expect(plain).toBeGreaterThan(8);
    expect(ticks('generator', [4, 7]) / plain).toBeCloseTo(1 / 1.25, 1);
    expect(ticks('generator', [3, 7])).toBe(plain);
  });

  test('adds up with others', () => {
    expect(ticks('generator', [4, 7], [4, 8])).toBeLessThan(ticks('generator', [4, 7]));
  });

  test('makes a feeder feed more often, and the gun hotter', () => {
    const [before, after] = [gun(), gun(['overclocker', 4, 9], ['overclocker', 4, 7])].map((build) => {
      const sim = new Pipeline(build, MODULES, TEST_SUIT);
      let hottest = 0;
      for (let i = 0; i < 300; i++) {
        sim.step(true);
        hottest = Math.max(hottest, ...sim.status().map((s) => s.temperature));
      }
      return { shots: sim.totals.shots, hottest };
    });
    expect(after.shots).toBeGreaterThan(before.shots * 1.15);
    expect(after.hottest).toBeGreaterThan(before.hottest);
  });
});

describe('an amplifier', () => {
  const damage = (...at: [number, number][]) => shotsOf(gun(...at.map(([x, y]): Entry => ['amplifier', x, y]))).reduce((sum, s) => sum + s.damage, 0);

  test('makes what it touches stronger, and nothing else', () => {
    expect(damage([4, 6]) / damage()).toBeCloseTo(1.15);
    expect(damage([3, 6])).toBe(damage());
  });

  test('counts once, however many there are', () => {
    expect(damage([4, 6], [5, 5])).toBe(damage([4, 6]));
    // Nor do they help each other.
    expect(damage([4, 6], [3, 6])).toBe(damage([4, 6]));
  });
});

describe('beside a barrel', () => {
  test('a twin mount adds a weaker shot, to either side in turn', () => {
    const shots = run(gun(['twin-mount', 4, 6]), 600, 600, TEST_SUIT, { thermal: false }).shots;
    const [first, twin, , other] = shots;
    expect(first.turn).toBeUndefined();
    expect(twin.damage / first.damage).toBeCloseTo(0.2);
    expect(Math.sign(twin.turn!)).toBe(-Math.sign(other.turn!));
    expect(shotsOf(gun(['twin-mount', 4, 7]))).toHaveLength(1);
  });

  test('drills make shots pierce, and the twin as well', () => {
    const [plain] = shotsOf(gun());
    const shots = shotsOf(gun(['drill', 4, 6], ['drill', 6, 6], ['twin-mount', 5, 5]));
    expect(shots.map((s) => s.pierce)).toEqual([plain.pierce + 2, plain.pierce + 2]);
  });
});

describe('warnings', () => {
  test('are for helpers with nobody to help', () => {
    for (const [id, says] of [
      ['overclocker', 'nothing to speed up'],
      ['amplifier', 'nothing to boost'],
      ['twin-mount', 'no barrel'],
      ['drill', 'no barrel'],
    ] as const) {
      const message = `${MODULES[id].name}: ${says} next to it`;
      expect(warnings(gun([id, 1, 1]))).toEqual([message]);
      expect(warnings(gun([id, 4, 6]))).toEqual([]);
    }
  });

  test('let you wear a suit that only helps you', () => {
    expect(warnings(layout([['servo-legs', 0, 0], ['plating', 2, 0], ['medkit', 2, 2]]), 'shield')).toEqual([]);
    expect(warnings(layout([['servo-legs', 0, 0], ['absorber', 4, 4]]), 'shield')).toContain('No collector');
  });
});

describe('on the suit', () => {
  const wearing = (module: ModuleId, count: number) => layout(Array.from({ length: count }, (_, i): Entry => [module, (i % 5) * 2, Math.floor(i / 5) * 2]));
  const out = (shield?: Build) => new Expedition({ gun: STARTERS[0].build, shield }, MODULES, SUITS.mid, 1000, { level: 'plain', seed: 1 });

  test('servo legs make you faster, up to a point', () => {
    const plain = out();
    const quick = out(wearing('servo-legs', 2));
    expect(quick.speed).toBeGreaterThan(plain.speed);
    expect(quick.shield.pipeline.perks.stride).toBeCloseTo(0.3);
    expect(new Pipeline(wearing('servo-legs', 20), MODULES, TEST_SUIT).perks.stride).toBe(MOST_STRIDE);
  });

  test('plating takes its share of every hit, and more of it less each time', () => {
    const hurt = (count: number) => {
      const shield = new Shield(wearing('plating', count), MODULES, TEST_SUIT, new Battery(TEST_SUIT));
      shield.hit(10);
      return shield.step().hurt;
    };
    expect(hurt(1)).toBeCloseTo(8.5);
    expect(hurt(2)).toBeCloseTo(7.225);
    expect(hurt(20)).toBeCloseTo(10 * (1 - MOST_GUARD));
  });

  test('a medkit patches you up at each crate', () => {
    const healthAfter = (shield?: Build) => {
      const run = out(shield);
      const [crate] = run.crates;
      for (let i = 0; i < (CRATE_SECONDS + 1) * TICKS_PER_SECOND && !run.offer; i++) {
        Object.assign(run.player, { x: crate.x, y: crate.y });
        run.health = 50;
        run.enemies = [];
        run.enemyShots = [];
        run.step({ moveX: 0, moveY: 0 });
      }
      expect(run.offer).not.toBeNull();
      return run.health;
    };
    expect(healthAfter()).toBe(50);
    expect(healthAfter(wearing('medkit', 2))).toBe(50 + 2 * MODULES.medkit.mends!);
  });

  test('an amplifier makes those next to it better', () => {
    const grid = compileGrid(layout([['plating', 0, 0], ['amplifier', 2, 0], ['servo-legs', 3, 0], ['medkit', 6, 6]]), MODULES);
    const [plating, , legs, medkit] = grid.map((n) => n.def);
    expect(plating.guard).toBeCloseTo(0.15 * 1.15);
    expect(legs.stride).toBeCloseTo(0.15 * 1.15);
    expect(medkit.mends).toBe(12);
  });
});
