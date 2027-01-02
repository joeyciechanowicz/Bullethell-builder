import { describe, expect, test } from 'vitest';
import { Boosts } from '../src/sim/combat/boosts.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { BOOST, BOOST_LEVELS, boostText, isBoostable } from '../src/sim/content/boosts.ts';
import { MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { ALL_STARTERS, STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import { Pipeline } from '../src/sim/pipeline/pipeline.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { createRandom } from '../src/sim/random.ts';
import { layout, run } from './helpers.ts';

const STILL = { moveX: 0, moveY: 0 };
const gun = (name: string): Build => STARTERS.find((s) => s.name === name)!.build;
const suit = (name: string): Build => STARTER_SHIELDS.find((s) => s.name === name)!.build;
const EMPTY: Build = { width: 6, height: 6, placements: [] };
const ALL_MODULES = Object.keys(MODULES) as ModuleId[];
const PART = { module: 'feeder', tier: 'common' } as const;
const FULL = BOOST * BOOST_LEVELS;

type Levels = Partial<Record<ModuleId, number>>;

function runWith(build: Build, levels: Levels = {}, shield?: Build): Expedition {
  const run = new Expedition({ gun: build, shield }, MODULES, SUITS.late, 1000, { level: 'plain' });
  for (const [module, level] of Object.entries(levels)) {
    run.offer = { choices: [{ module: module as ModuleId, level }], part: PART };
    run.choose(0);
  }
  return run;
}

/** Fires for a while with every module this much stronger. */
function fire(build: Build, stronger: number, seconds = 30) {
  const sim = new Pipeline(build, MODULES, SUITS.late);
  sim.strengthen(() => stronger);
  let overheats = 0;
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) overheats += sim.step(true).filter((e) => e.type === 'overheated').length;
  const { damageFired, burnFired, bursts } = sim.totals;
  return { dealt: damageFired + burnFired, jams: bursts, overheats };
}

describe('a boosted module', () => {
  test('does that much more of what it does, and no other does', () => {
    const line = layout([['feeder', 5, 9], ['generator', 5, 7], ['generator', 5, 5], ['scatter-muzzle', 5, 4]]);
    const shot = (module: string, by: number) => {
      const sim = new Pipeline(line, MODULES, SUITS.late, { thermal: false });
      sim.strengthen((id) => (id === module ? by : 0));
      for (let i = 0; i < 600; i++) sim.step(i === 0);
      return sim.totals.damageFired;
    };
    const plain = shot('generator', 0);
    expect(shot('feeder', FULL)).toBeGreaterThan(plain);
    expect(shot('scatter-muzzle', FULL) / plain).toBeCloseTo(1 + FULL);
    // Both of them are stronger.
    expect(shot('generator', FULL) / plain).toBeGreaterThan(1.5);
    expect(shot('accelerator', FULL)).toBe(plain);
  });

  test('makes the gun of every ready-made build better, and never hotter', () => {
    for (const { name, build } of STARTERS) {
      const [before, after] = [fire(build, 0), fire(build, FULL)];
      expect(after.dealt / before.dealt, name).toBeGreaterThan(1.3);
      // Even with more than every crate on a map gives, it is no match for a few more stars.
      expect(after.dealt / before.dealt, name).toBeLessThan(4);
      expect(after.jams, name).toBeLessThanOrEqual(before.jams);
      expect(after.overheats, name).toBeLessThanOrEqual(before.overheats);
    }
  });

  test('works on the suit as well', () => {
    const shield = suit('Runner suit');
    const before = runWith(EMPTY, {}, shield);
    const after = runWith(EMPTY, { 'servo-legs': 2, plating: 2, medkit: 2 }, shield);
    const { stride, guard, mends } = before.shield.pipeline.perks;
    const better = after.shield.pipeline.perks;
    for (const [was, is] of [[stride, better.stride], [guard, better.guard], [mends, better.mends]]) expect(is / was).toBeCloseTo(1 + 2 * BOOST);
    expect(after.speed).toBeGreaterThan(before.speed);
  });

  test('says what it gained at every level', () => {
    for (const id of ALL_MODULES.filter(isBoostable)) {
      expect(new Set([1, 2, 3].map((level) => boostText(id, level))).size, id).toBe(BOOST_LEVELS);
    }
    expect(boostText('accelerator', 2)).toBe('+40% damage');
    expect(boostText('absorber', 1)).toBe('+20% blocked');
    expect(boostText('radiator', 1)).toBe('+20% cooling');
    expect(boostText('chiller', 1)).toBe('+20% chill');
    expect(boostText('servo-legs', 1)).toBe('+20% speed gain');
  });

  test('is never one that boosting does nothing for', () => {
    for (const id of ['conduit', 'splitter', 'merger', 'gate', 'overclocker', 'drill'] as const) expect(isBoostable(id), id).toBe(false);
  });
});

test('nothing is left over for enemies that are already gone', () => {
  const build = gun('Storm loop');
  const run = runWith(build, Object.fromEntries(build.placements.map((p) => [p.module, 3])));
  let kills = 0;
  for (let i = 0; i < 60 * TICKS_PER_SECOND && run.outcome === 'out there'; i++) {
    const { killed } = run.step(STILL);
    expect(new Set(killed).size).toBe(killed.length);
    kills += killed.length;
    expect(run.enemies.some((e) => e.gone)).toBe(false);
  }
  expect(kills).toBeGreaterThan(10);
  expect(run.kills).toBe(kills);
});

describe('what a crate offers', () => {
  const offers = (build: Build, shield?: Build, had: Levels = {}, zone = 0) => {
    const boosts = new Boosts({ gun: build, shield });
    for (const [module, level] of Object.entries(had)) boosts.take({ module: module as ModuleId, level });
    const random = createRandom(4);
    return Array.from({ length: 300 }, () => boosts.offer(3, zone, random));
  };
  const seen = (rolls: ReturnType<typeof offers>) => new Set(rolls.flat().map((c) => c.module));

  test('is only ever a module you wear, and any of them that can get stronger', () => {
    for (const { build } of ALL_STARTERS.gun) {
      const shield = suit('Runner suit');
      const worn = [...build.placements, ...shield.placements].map((p) => p.module as ModuleId);
      expect(seen(offers(build, shield))).toEqual(new Set(worn.filter(isBoostable)));
      expect(seen(offers(build))).toEqual(new Set(build.placements.map((p) => p.module as ModuleId).filter(isBoostable)));
    }
  });

  test('always has something for the gun, and never the same twice', () => {
    const build = gun('Plasma coil');
    const inGun = new Set(build.placements.map((p) => p.module));
    for (const choices of offers(build, suit('Layered shield'))) {
      expect(choices.some((c) => inGun.has(c.module))).toBe(true);
      expect(new Set(choices.map((c) => c.module)).size).toBe(3);
    }
  });

  test('gets fewer once little is left to make stronger', () => {
    const build = gun('Simple repeater');
    const modules = [...new Set(build.placements.map((p) => p.module as ModuleId))].filter(isBoostable);
    const full = (count: number) => Object.fromEntries(modules.slice(0, count).map((id) => [id, BOOST_LEVELS]));
    const last = modules.at(-1)!;
    for (const choices of offers(build, undefined, full(modules.length - 1))) expect(choices).toEqual([{ module: last, level: 1 }]);
    expect(offers(build, undefined, full(modules.length)).flat()).toEqual([]);
  });

  test('is better in deeper zones', () => {
    const doubles = (zone: number) => offers(gun('Burner'), undefined, {}, zone).flat().filter((c) => c.level === 2).length;
    expect(doubles(0)).toBe(0);
    expect(doubles(2)).toBeGreaterThan(doubles(1));
    for (const { level } of offers(gun('Burner'), undefined, { accelerator: 2 }, 2).flat()) expect(level).toBeLessThanOrEqual(BOOST_LEVELS);
  });
});

test('a run of its own leaves the build as it was', () => {
  const build = gun('Simple repeater');
  const before = run(build, 600, 600, SUITS.late).sim.totals.damageFired;
  runWith(build, { accelerator: 3, 'scatter-muzzle': 3 });
  expect(run(build, 600, 600, SUITS.late).sim.totals.damageFired).toBe(before);
});
