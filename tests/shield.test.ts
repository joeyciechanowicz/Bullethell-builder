import { describe, expect, it } from 'vitest';
import { shieldTest } from '../src/sim/bench.ts';
import { HordeFight } from '../src/sim/combat/horde-fight.ts';
import { Shield } from '../src/sim/combat/shield.ts';
import { HORDES } from '../src/sim/content/enemies.ts';
import { MODULES, type ModuleId, worksIn } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { SHIELD_GRIDS, STAGE_GRIDS, SUITS } from '../src/sim/content/tuning.ts';
import { Battery } from '../src/sim/pipeline/battery.ts';
import { buildLoad, checkPlacement, compileGrid, layoutWarnings, placeShape } from '../src/sim/pipeline/grid.ts';
import { Pipeline } from '../src/sim/pipeline/pipeline.ts';
import type { Build, Rotation } from '../src/sim/pipeline/types.ts';
import { createRandom } from '../src/sim/random.ts';
import { layout, TEST_SUIT } from './helpers.ts';
import { fight } from './horde-bot.ts';

const starter = (name: string) => STARTER_SHIELDS.find((s) => s.name === `${name} shield`)!;
const [basic, layered, shockwave, mirror, split] = ['Basic', 'Layered', 'Shockwave', 'Mirror', 'Split'].map(starter);
const noGun: Build = { width: 6, height: 6, placements: [] };

const worn = (build: Build) => new Shield(build, MODULES, TEST_SUIT, new Battery(TEST_SUIT));

/** Takes hits all at once, then runs until everything has had time to settle. */
function take(build: Build, hits: number[], seconds = 20) {
  const shield = worn(build);
  for (const damage of hits) shield.hit(damage);
  let hurt = 0;
  const shots = [];
  for (let i = 0; i < seconds * 60; i++) {
    const step = shield.step();
    hurt += step.hurt;
    shots.push(...step.shots);
  }
  return { hurt, shots, shield };
}

describe('starter shields', () => {
  it.each(STARTER_SHIELDS)('$name is complete, and fits its suit and grid', ({ build, suit }) => {
    expect(layoutWarnings(build, MODULES, 'shield')).toEqual([]);
    expect(build).toMatchObject(STAGE_GRIDS[suit].shield);
    expect(build.placements.every((p) => worksIn(p.module, 'shield'))).toBe(true);
    const load = buildLoad(build, MODULES);
    expect(load.weight).toBeLessThan(SUITS[suit].weightCap / 2);
    expect(shieldTest(build, STARTERS[0].build, MODULES, SUITS[suit]).stopped).toBeGreaterThan(0.25);
  });

  it('the basic one can be worn with the first gun', () => {
    const [gun, shield] = [STARTERS[0].build, basic.build].map((b) => buildLoad(b, MODULES));
    expect(gun.weight + shield.weight).toBeLessThanOrEqual(SUITS.early.weightCap);
    expect(gun.idlePower + shield.idlePower).toBeLessThanOrEqual(SUITS.early.idlePowerCap);
  });
});

describe('what happens to a hit', () => {
  it('without a shield, all of it gets through at once', () => {
    const shield = worn(noGun);
    shield.hit(7);
    expect(shield.step().hurt).toBe(7);
    expect(shield.missed).toBe(7);
  });

  it('an absorber takes off 15, or more when it is cool', () => {
    // A new absorber is cool, so it takes 18.
    expect(take(basic.build, [25]).hurt).toBeCloseTo(7);
    expect(take(basic.build, [4]).hurt).toBe(0);
  });

  it('a plate takes 4 off, or more when it is cool', () => {
    const plate = layout([['deflector', 0, 0], ['collector', 0, 1]]);
    expect(take(plate, [4, 4, 4]).hurt).toBe(0);
    expect(take(plate, [25]).hurt).toBeCloseTo(25 - 4.8);
  });

  it('plates keep up with a swarm and absorbers do not, but only absorbers stop big hits', () => {
    const test = (build: Build) => shieldTest(build, STARTERS[0].build, MODULES, SUITS.mid);
    const plate = test(layout([['deflector', 0, 0], ['collector', 0, 1], ['radiator', 2, 0]]));
    const uncooled = test(layout([['deflector', 0, 0], ['collector', 0, 1]]));
    const absorber = test(layout([['absorber', 0, 0], ['collector', 0, 2]]));
    expect(plate.swarm).toBeGreaterThan(0.95);
    // A swarm heats a plate up, so it needs cooling to keep working.
    expect(uncooled.swarm).toBeLessThan(plate.swarm - 0.1);
    expect(absorber.swarm).toBeLessThan(0.5);
    expect(plate.brute).toBeLessThan(0.25);
    expect(absorber.brute).toBeGreaterThan(0.5);
    // One of each does both jobs.
    const both = test(layered.build);
    expect(both.swarm).toBeGreaterThan(0.95);
    expect(both.brute).toBeGreaterThan(absorber.brute);
  });

  it('splitting a big hit first absorbs it twice', () => {
    expect(take(split.build, [25]).hurt).toBe(0);
    expect(take(split.build, [50]).hurt).toBeCloseTo(50 - 36);
  });

  it('a reflector sends all of it back', () => {
    const { hurt, shots } = take(mirror.build, [25]);
    expect(hurt).toBe(0);
    expect(shots.map((s) => s.damage)).toEqual([25]);
  });

  it('more hits than a collector can hold go straight through', () => {
    const { hurt, shield } = take(basic.build, Array(10).fill(4));
    expect(shield.missed).toBe(4 * 4);
    expect(hurt).toBe(4 * 4);
  });

  it('a delay coil holds several hits, and lets them out later', () => {
    const coil = layout([['delay-coil', 0, 0], ['collector', 0, 2]]);
    const shield = worn(coil);
    for (let i = 0; i < 4; i++) shield.hit(5);
    const at: number[] = [];
    for (let i = 0; i < 180; i++) if (shield.step().hurt > 0) at.push(i);
    expect(at).toHaveLength(4);
    expect(at[0]).toBeGreaterThanOrEqual(90);
    expect(at[3]).toBeLessThan(110);
  });

  it('a hit stuck behind a jam gets through, so jamming is no defence', () => {
    // More hits than one absorber can work through, so it overheats and everything behind it stops.
    const shield = worn(layout([['absorber', 0, 0], ['conduit', 0, 2], ['collector', 0, 3]]));
    let hurt = 0;
    for (let i = 0; i < 60 * 30; i++) {
      shield.hit(25);
      hurt += shield.step().hurt;
    }
    expect(shield.pipeline.totals.bursts).toBeGreaterThan(0);
    const { caught, absorbed, leaked } = shield.pipeline.totals;
    expect(absorbed + leaked).toBeGreaterThanOrEqual(caught - 25 * 10);
    expect(hurt).toBeCloseTo(shield.missed + leaked);
  });
});

describe('pulse emitter', () => {
  const pulses = (build: Build, hits: number[]) => {
    const shield = worn(build);
    let count = 0;
    for (let i = 0; i < 60 * 20; i++) {
      if (i % 60 === 0 && hits.length > 0) shield.hit(hits.shift()!);
      count += shield.step().pulses.length;
    }
    return { count, shield };
  };

  it('goes off for every 40 damage its neighbours absorb, showing how near it is', () => {
    const two = pulses(shockwave.build, [15, 15]);
    expect(two.count).toBe(0);
    expect(two.shield.pipeline.pulseCharge).toBeCloseTo(30 / 40);
    expect(pulses(shockwave.build, [15, 15, 15]).count).toBe(1);
    expect(pulses(shockwave.build, Array(12).fill(15)).count).toBe(4);
  });

  it('stores nothing from modules it does not touch, and says so', () => {
    const apart: Build = {
      ...shockwave.build,
      placements: shockwave.build.placements.map((p) => (p.module === 'pulse-emitter' ? { ...p, x: 4, y: 0 } : p)),
    };
    expect(pulses(apart, Array(12).fill(15)).count).toBe(0);
    expect(layoutWarnings(apart, MODULES, 'shield')).toMatchObject([{ message: 'Pulse emitter: no absorber next to it' }]);
  });

  it('throws small enemies much further than big ones', () => {
    const thrown = (kind: 'swarmer' | 'brute') => {
      const setup = { swarmer: 0, shooter: 0, brute: 0, toughness: 1, [kind]: 1 };
      const f = new HordeFight({ gun: noGun, shield: shockwave.build }, MODULES, TEST_SUIT, 100, setup);
      f.health = 1e6;
      let furthest = 0;
      let pulsed = false;
      for (let i = 0; i < 60 * 60 && f.outcome === 'fighting'; i++) {
        if (f.step({ moveX: 0, moveY: 0 }).pulses.length > 0) pulsed = true;
        const [e] = f.enemies;
        if (pulsed) furthest = Math.max(furthest, Math.hypot(e.x - f.player.x, e.y - f.player.y) - e.radius - 14);
      }
      return furthest;
    };
    expect(thrown('brute')).toBeGreaterThan(15);
    expect(thrown('swarmer')).toBeGreaterThan(thrown('brute') * 2);
  });

  it('buys time when a swarm has you surrounded', { timeout: 20_000 }, () => {
    const without = { ...shockwave.build, placements: shockwave.build.placements.filter((p) => p.module !== 'pulse-emitter') };
    const lasts = (shield: Build) =>
      [1, 2, 3].reduce((sum, seed) => {
        const setup = { swarmer: 300, shooter: 0, brute: 0, toughness: 1 };
        const f = new HordeFight({ gun: STARTERS[1].build, shield }, MODULES, SUITS.mid, 1000, setup, seed);
        while (f.outcome === 'fighting') f.step({ moveX: 0, moveY: 0 });
        return sum + f.seconds;
      }, 0);
    expect(lasts(shockwave.build)).toBeGreaterThan(lasts(without) * 1.25);
  });
});

describe('the suit', () => {
  it('has one battery, so a working shield slows a hungry gun', () => {
    const suit = { ...TEST_SUIT, batteryCapacity: 10, recharge: 16 };
    const fired = (hits: number) => {
      const gun = new Pipeline(STARTERS[0].build, MODULES, suit);
      const shield = new Shield(split.build, MODULES, suit, gun.supply);
      for (let i = 0; i < 600; i++) {
        if (i % 20 === 0) for (let h = 0; h < hits; h++) shield.hit(20);
        gun.step(true);
        shield.step();
      }
      return gun.totals.damageFired;
    };
    expect(fired(2)).toBeLessThan(fired(0) * 0.97);
  });

  it('is slowed by the weight of both', () => {
    const speed = (shield?: Build) =>
      new HordeFight({ gun: STARTERS[0].build, shield }, MODULES, TEST_SUIT, 100, HORDES[0].setup).speed;
    const mirror = STARTER_SHIELDS.find((s) => s.name === 'Mirror shield')!;
    expect(speed(mirror.build)).toBeLessThan(speed());
  });
});

/** A shield that grows from its collectors by plugging modules into open outputs. */
function randomShield(random: () => number): Build {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const ids = (Object.keys(MODULES) as ModuleId[]).filter((id) => worksIn(id, 'shield'));
  const build: Build = { ...pick(SHIELD_GRIDS), placements: [] };
  const tryPlace = (module: ModuleId, x: number, y: number, rotation: Rotation) => {
    const placement = { id: `m${build.placements.length}`, module, x, y, rotation, config: { threshold: pick([3, 10, 1e9]) } };
    if (checkPlacement(build, placement, MODULES, TEST_SUIT).ok) build.placements.push(placement);
  };
  for (let attempt = 0; attempt < 120; attempt++) {
    const rotation = pick([0, 1, 2, 3] as const);
    const open = compileGrid(build, MODULES).flatMap((n) => n.shape.outputs.filter((_, i) => !n.links[i]));
    if (open.length === 0 || random() < 0.1) {
      tryPlace(random() < 0.4 ? 'collector' : pick(ids), Math.floor(random() * 7), Math.floor(random() * 7), rotation);
      continue;
    }
    const out = pick(open);
    const module = pick(ids);
    const { inputs } = placeShape(MODULES[module], { x: 0, y: 0, rotation });
    const input = inputs.find((p) => p.dir === (out.dir + 2) % 4);
    if (input) tryPlace(module, out.x + [0, 1, 0, -1][out.dir] - input.x, out.y + [-1, 0, 1, 0][out.dir] - input.y, rotation);
  }
  return build;
}

it('200 random shields: every point of damage is absorbed, sent back, let through or still inside', () => {
  const random = createRandom(7);
  const seen = { absorbed: 0, sentBack: 0, leaked: 0, bursts: 0, overheated: 0 };
  for (let n = 0; n < 200; n++) {
    const shield = worn(randomShield(random));
    let hurt = 0;
    for (let i = 0; i < 60 * 25; i++) {
      if (i < 60 * 15 && random() < 0.2) shield.hit(random() < 0.8 ? 4 : 25);
      hurt += shield.step().hurt;
      if (shield.pipeline.overheated) seen.overheated++;
    }
    const { caught, absorbed, damageFired, leaked, bursts } = shield.pipeline.totals;
    const inside = shield.pipeline.holding;
    expect(inside).toBeGreaterThanOrEqual(0);
    expect(absorbed + damageFired + leaked + inside).toBeCloseTo(caught);
    expect(caught + shield.missed).toBeCloseTo(shield.incoming);
    expect(hurt).toBeCloseTo((shield.missed + leaked) * (1 - shield.pipeline.perks.guard));
    seen.absorbed += absorbed;
    seen.sentBack += damageFired;
    seen.leaked += leaked;
    seen.bursts += bursts;
  }
  // Or the test above proves little.
  for (const amount of Object.values(seen)) expect(amount).toBeGreaterThan(0);
});

it.each(HORDES)('a shield saves health against: $name', ({ setup }) => {
  const lost = (shield?: Build) =>
    [1, 2, 3].reduce((sum, seed) => sum + 100 - fight(STARTERS[3].build, SUITS.mid, setup, seed, 40, shield).health, 0);
  const without = lost();
  // Dodging alone is enough against brutes.
  if (without > 0) expect(lost(split.build)).toBeLessThan(without / 2);
});
