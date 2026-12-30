import { describe, expect, test } from 'vitest';
import { Boosts, type Condition } from '../src/sim/combat/boosts.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { BOOST, BOOST_IDS, BOOST_LEVELS, type BoostDef, type BoostId, BOOSTS } from '../src/sim/content/boosts.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { createRandom } from '../src/sim/random.ts';

const STILL = { moveX: 0, moveY: 0 };
const gun = (name: string): Build => STARTERS.find((s) => s.name === name)!.build;
const EMPTY: Build = { width: 6, height: 6, placements: [] };
const FINE: Condition = { health: 100, mostHealth: 100, heat: 0.5 };

function runWith(build: Build, boosts: Partial<Record<BoostId, number>>, shield?: Build): Expedition {
  const run = new Expedition({ gun: build, shield }, MODULES, SUITS.late, 1000, null, 1);
  for (const [boost, level] of Object.entries(boosts)) {
    run.offer = { choices: [{ boost: boost as BoostId, level }], scrap: 0 };
    run.choose(0);
  }
  return run;
}

/** Shoots at one tough enemy that stays close and never strikes, and returns what the gun did to it. */
function shootAt(build: Build, boosts: Partial<Record<BoostId, number>>, seconds = 20, away = 90) {
  const run = runWith(build, boosts);
  const { x, y } = run.player;
  let damage = 0;
  let burn = 0;
  let slowest = 1;
  let hot = 0;
  let enemy = run.enemies[0];
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) {
    if (!enemy) {
      run.step(STILL);
      if (run.enemies.length === 0) continue;
      [enemy] = run.enemies;
    }
    Object.assign(enemy, { x: x + away, y, health: 1e9, wait: 9 });
    Object.assign(run.player, { x, y });
    run.enemies = [enemy];
    run.enemyShots = [];
    for (const d of run.step(STILL).damage) if (d.burn) burn += d.damage;
    else damage += d.damage;
    slowest = Math.min(slowest, 1 / (1 + enemy.chilled));
    if (run.gun.overheated) hot++;
  }
  // Burning takes a while, so count what is still to come.
  burn += enemy.burning;
  return { damage, burn, slowest, hot: hot / (seconds * TICKS_PER_SECOND), jams: run.gun.totals.bursts };
}

describe('boosts', () => {
  const plain = shootAt(gun('Cooled loop'), {});

  test('that add damage add about what they say', () => {
    const more = (boosts: Partial<Record<BoostId, number>>) => shootAt(gun('Cooled loop'), boosts).damage / plain.damage;
    expect(more({ 'heavy-rounds': 2 })).toBeCloseTo(1 + 2 * BOOST.heavyRounds, 1);
    // The same as having had that much more time.
    const longer = shootAt(gun('Cooled loop'), {}, 20 * (1 + 2 * BOOST.overclock)).damage;
    expect(shootAt(gun('Cooled loop'), { overclock: 2 }).damage / longer).toBeCloseTo(1, 1);
    expect(more({ 'twin-shot': 1 })).toBeGreaterThan(1.1);
    const embers = shootAt(gun('Cooled loop'), { embers: 2 });
    expect(embers.burn / embers.damage).toBeCloseTo(2 * BOOST.embers, 1);
    expect(shootAt(gun('Cooled loop'), { 'cold-rounds': 1 }).slowest).toBeLessThan(0.5);
    expect(more({ 'cold-rounds': 1, brittle: 1 })).toBeGreaterThan(1.15);
  });

  test.each(STARTERS)('never make $name overheat or jam more', ({ build }) => {
    // An overclocked gun gets through more in the same time, so give the other one longer.
    const before = shootAt(build, {}, 20 * (1 + 3 * BOOST.overclock), 30);
    const after = shootAt(build, { overclock: 3, 'heavy-rounds': 3, 'twin-shot': 3, embers: 3, 'cold-rounds': 3 }, 20, 30);
    expect(after.hot).toBeLessThanOrEqual(before.hot + 0.03);
    expect(after.jams).toBeLessThanOrEqual(before.jams + 1);
    expect(after.damage).toBeGreaterThan(before.damage * 1.5);
  });

  /** Puts swarmers around a spot far from the player, and kills the first. */
  function killOne(boosts: Partial<Record<BoostId, number>>) {
    const run = runWith(EMPTY, boosts);
    while (run.enemies.length < 6) run.step(STILL);
    const [first, ...others] = run.enemies;
    run.enemies.forEach((e, i) => Object.assign(e, { x: 200 + (i % 3) * 40, y: 8600 + Math.floor(i / 3) * 40, health: 10, maxHealth: 10, burning: 0 }));
    Object.assign(first, { health: 0.01, burning: 3 });
    run.step(STILL);
    const burning = others.filter((e) => e.burning > 0).length;
    run.step(STILL);
    return { burning, hurt: others.filter((e) => e.health < 9.5).length };
  }

  test('that act on a kill reach those nearby', () => {
    expect(killOne({})).toEqual({ burning: 0, hurt: 0 });
    expect(killOne({ wildfire: 2 }).burning).toBe(BOOST.wildfireTargets);
    expect(killOne({ volatile: 2 }).hurt).toBeGreaterThanOrEqual(2);
  });

  test('that help the player do so', () => {
    const run = runWith(EMPTY, {});
    const { speed } = run;
    expect(runWith(EMPTY, { 'light-feet': 2 }).speed).toBeCloseTo(speed * (1 + 2 * BOOST.lightFeet));
    run.health = 30;
    run.offer = { choices: [{ boost: 'patch-up', level: 1 }], scrap: 0 };
    run.choose(0);
    expect(run.health).toBe(30 + BOOST.patchUp);
    expect(run.boosts.list).toEqual([]);
    const hurt = (boosts: Partial<Record<BoostId, number>>) => {
      const run = runWith(EMPTY, boosts);
      run.shield.hit(10);
      return run.step(STILL).hurt;
    };
    expect(hurt({ plating: 2 })).toBeCloseTo(hurt({}) * (1 - 2 * BOOST.plating));
  });

  test('say what they do at every level', () => {
    for (const id of BOOST_IDS) {
      const { text, once }: BoostDef = BOOSTS[id];
      const texts = [1, 2, 3].map(text);
      expect(new Set(texts).size, id).toBe(once ? 1 : BOOST_LEVELS);
    }
  });
});

describe('what a crate offers', () => {
  const offers = (name: string, now: Condition, had: Partial<Record<BoostId, number>> = {}) => {
    const boosts = new Boosts({ gun: gun(name), shield: STARTER_SHIELDS[0].build });
    for (const [boost, level] of Object.entries(had)) boosts.take({ boost: boost as BoostId, level });
    const random = createRandom(4);
    return Array.from({ length: 300 }, () => boosts.offer(3, 0, now, random));
  };
  const seen = (rolls: ReturnType<typeof offers>) => new Set(rolls.flat().map((c) => c.boost));

  test('is never useless', () => {
    const cold = seen(offers('Frost nova', { ...FINE, heat: 0.1 }));
    for (const id of ['drill', 'wildfire', 'coolant', 'patch-up'] as const) expect(cold.has(id), id).toBe(false);
    expect(cold.has('brittle')).toBe(true);
    const hurt = seen(offers('Burner', { ...FINE, health: 40 }));
    for (const id of ['drill', 'wildfire', 'coolant', 'patch-up'] as const) expect(hurt.has(id), id).toBe(true);
    // Cooling would only slow this one down.
    expect(seen(offers('Furnace', { ...FINE, heat: 0.9 })).has('coolant')).toBe(false);
  });

  test('always has something for the gun, once there is something to build on', () => {
    for (const choices of offers('Burner', FINE)) {
      expect(choices.some((c) => ['embers', 'wildfire', 'drill'].includes(c.boost))).toBe(true);
    }
    for (const choices of offers('Simple repeater', FINE, { 'light-feet': 1 })) expect(choices).toHaveLength(3);
  });

  test('stops at the highest level, and is better in deeper zones', () => {
    const full = seen(offers('Burner', FINE, { overclock: BOOST_LEVELS }));
    expect(full.has('overclock')).toBe(false);
    const boosts = new Boosts({ gun: gun('Burner') });
    const doubles = (zone: number) => {
      const random = createRandom(5);
      return Array.from({ length: 200 }, () => boosts.offer(3, zone, FINE, random)).flat().filter((c) => c.level === 2).length;
    };
    expect(doubles(0)).toBe(0);
    expect(doubles(2)).toBeGreaterThan(doubles(1));
  });
});
