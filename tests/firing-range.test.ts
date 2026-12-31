import { describe, expect, it } from 'vitest';
import { BENCH_SECONDS, benchTest } from '../src/sim/bench.ts';
import { ARENA_SIZE, type Commands } from '../src/sim/combat/arena.ts';
import { createDummies, FiringRange, PLAYER_START, type Dummy } from '../src/sim/combat/firing-range.ts';
import { Projectiles, type Hit, type Target } from '../src/sim/combat/projectiles.ts';
import { MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { PLAYER_RADIUS, SUITS } from '../src/sim/content/tuning.ts';
import type { Build, ModuleDef, Shot, Suit } from '../src/sim/pipeline/types.ts';
import { layout, shotWith as shot } from './helpers.ts';

const idle: Commands = { moveX: 0, moveY: 0 };
const at = (x: number, y: number, radius = 24): Dummy => ({
  x, y, radius, home: { x, y }, burning: 0, damageTaken: 0, chilled: 0, wild: 0, travelled: 0,
});
const range = (build: Build = STARTERS[0].build, dummies = createDummies(), suit: Suit = SUITS.mid) =>
  new FiringRange({ gun: build }, MODULES, suit, 3000, dummies);
const aimed = STARTERS.filter(({ build }) => !build.placements.some((p) => p.module === 'nova-ring' || p.module === 'mine-layer'));
const hitsOf = (p: Projectiles, targets: Target[]): Hit[] => {
  const hits: Hit[] = [];
  p.step(targets, (hit) => hits.push(hit));
  return hits;
};

describe('damage', () => {
  it.each(aimed)('$name deals exactly what the bench test promised', ({ build, suit }) => {
    // Close and wide enough that no pellet can miss.
    const r = range(build, [at(PLAYER_START.x + 130, PLAYER_START.y, 100)], SUITS[suit]);
    for (let i = 0; i < BENCH_SECONDS * 60; i++) r.step(idle);
    const fired = r.gun.totals.damageFired + r.gun.totals.burnFired;
    const bench = benchTest(build, MODULES, SUITS[suit]);
    expect(fired / BENCH_SECONDS).toBeCloseTo(bench.damagePerSecond + bench.burnPerSecond);

    // Whatever hasn't been dealt yet is still in the air or burning.
    const { count, damage, burn, x } = r.projectiles;
    let toCome = r.dummies[0].burning;
    // Those past the dummy went through it, so they have already counted.
    for (let i = 0; i < count; i++) if (x[i] < r.dummies[0].x) toCome += damage[i] + burn[i];
    // Mixes get more out of a shot than went into it.
    expect(r.totalDamage + toCome).toBeCloseTo(fired + r.effects.extra);
    if (!build.placements.some((p) => (MODULES[p.module as ModuleId] as ModuleDef).needs)) expect(r.effects.extra).toBe(0);
  });

  it('shows a live rate that agrees with the bench test', () => {
    const { build } = STARTERS[2];
    const r = range(build, [at(PLAYER_START.x + 130, PLAYER_START.y, 100)], SUITS.early);
    for (let i = 0; i < 60 * 25; i++) r.step(idle);
    const bench = benchTest(build, MODULES, SUITS.early);
    expect(r.damagePerSecond / (bench.damagePerSecond + bench.burnPerSecond)).toBeCloseTo(1, 1);
    r.dummies[0].x = ARENA_SIZE.width - 100; // Out of reach, so the gun stops.
    for (let i = 0; i < 60 * 40; i++) r.step(idle);
    expect(r.damagePerSecond).toBe(0);
  });
});

describe('projectiles', () => {
  it('hits the nearest target in its path, even when very fast', () => {
    const p = new Projectiles(10);
    // 100 times normal speed crosses about 870 units per step.
    p.fire(shot({ velocity: 100 }), 0, 100, 0, () => 0.5);
    const targets = [at(600, 100), at(300, 100), at(300, 300)];
    const hits = hitsOf(p, targets);
    expect(hits).toHaveLength(1);
    expect(hits[0].target).toBe(targets[1]);
    expect(hits[0].x).toBeCloseTo(300 - 28);
  });

  it('fades out at its range, which grows with velocity', () => {
    const reachOf = (s: Shot) => {
      const p = new Projectiles(10);
      p.fire(s, 0, 100, 0, () => 0.5);
      let far = 0;
      while (p.count > 0) {
        far = p.x[0];
        hitsOf(p, []);
      }
      return far;
    };
    expect(reachOf(shot())).toBeGreaterThan(500);
    expect(reachOf(shot())).toBeLessThanOrEqual(520);
    expect(reachOf(shot({ velocity: 2 }))).toBeGreaterThan(1000);
    expect(reachOf(shot({ range: 0.45 }))).toBeLessThan(240);
  });

  it('fires fewer, stronger projectiles near the limit without losing damage', () => {
    const p = new Projectiles(20);
    for (let i = 0; i < 40; i++) p.fire(shot({ pellets: 5, burn: 2 }), 0, 0, 0, () => 0.5);
    expect(p.count).toBe(20);
    let damage = 0;
    let burn = 0;
    const collect = () => {
      for (const hit of hitsOf(p, [at(0, 0, 50)])) {
        damage += hit.damage;
        burn += hit.burn;
      }
    };
    collect();
    p.fire(shot({ burn: 2 }), 0, 0, 0, () => 0.5); // Carries everything that was waiting.
    collect();
    expect(damage).toBeCloseTo(41 * 10);
    expect(burn).toBeCloseTo(41 * 2);
  });

  it('spreads a volley across its whole angle', () => {
    const p = new Projectiles(10);
    p.fire(shot({ pellets: 5, spread: 0.7 }), 0, 0, 0, () => 0.5);
    const angles = [...p.vy.slice(0, 5)].map((vy, i) => Math.atan2(vy, p.vx[i]));
    expect(Math.max(...angles)).toBeCloseTo(0.28);
    expect(Math.min(...angles)).toBeCloseTo(-0.28);
  });
});

describe('moving', () => {
  const travel = (r: FiringRange, commands: Partial<Commands>) => {
    const from = { ...r.player };
    for (let i = 0; i < 60; i++) r.step({ ...idle, ...commands });
    return Math.hypot(r.player.x - from.x, r.player.y - from.y);
  };

  it('is no faster diagonally, and follows a half-pushed stick', () => {
    const straight = travel(range(undefined, []), { moveX: 1 });
    expect(travel(range(undefined, []), { moveX: 1, moveY: 1 })).toBeCloseTo(straight);
    expect(travel(range(undefined, []), { moveX: 0.5 })).toBeCloseTo(straight / 2);
  });

  it('is slower with a heavier gun', () => {
    const light = layout([['feeder', 0, 0]], 8, 6);
    expect(travel(range(STARTERS[3].build, []), { moveX: 1 })).toBeLessThan(travel(range(light, []), { moveX: 1 }) * 0.9);
  });

  it('stops at walls and dummies', () => {
    const r = range(undefined, [at(PLAYER_START.x + 100, PLAYER_START.y)]);
    for (let i = 0; i < 300; i++) r.step({ ...idle, moveX: 1 });
    expect(Math.hypot(r.player.x - r.dummies[0].x, r.player.y - r.dummies[0].y)).toBeGreaterThanOrEqual(38 - 1e-6);
    for (let i = 0; i < 1200; i++) r.step({ ...idle, moveX: -1, moveY: -1 });
    expect(r.player).toMatchObject({ x: PLAYER_RADIUS, y: PLAYER_RADIUS });
  });
});

it('dummies all start inside the range and clear of the player', () => {
  for (const d of createDummies()) {
    const reachX = d.radius + (d.path?.x ?? 0);
    const reachY = d.radius + (d.path?.y ?? 0);
    expect(d.x - reachX).toBeGreaterThan(0);
    expect(d.x + reachX).toBeLessThan(ARENA_SIZE.width);
    expect(d.y - reachY).toBeGreaterThan(0);
    expect(d.y + reachY).toBeLessThan(ARENA_SIZE.height);
    expect(Math.hypot(d.x - PLAYER_START.x, d.y - PLAYER_START.y)).toBeGreaterThan(d.radius + PLAYER_RADIUS);
  }
});
