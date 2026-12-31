import { describe, expect, test } from 'vitest';
import { Boosts, type Condition } from '../src/sim/combat/boosts.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { BOOST, BOOST_IDS, BOOST_LEVELS, type BoostDef, type BoostId, BOOSTS, halves, mostLevels } from '../src/sim/content/boosts.ts';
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
  const run = new Expedition({ gun: build, shield }, MODULES, SUITS.late, 1000, { level: 'plain' });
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
    run.enemies.forEach((e, i) => Object.assign(e, { x: 200 + (i % 3) * 40, y: run.size.height - 1300 + Math.floor(i / 3) * 40, health: 10, maxHealth: 10, burning: 0 }));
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

  test('blow slowed enemies up twice as hard with Shatter', () => {
    const blast = (boosts: Partial<Record<BoostId, number>>, chilled: number) => {
      const run = runWith(EMPTY, boosts);
      while (run.enemies.length < 2) run.step(STILL);
      const [first, second] = run.enemies;
      Object.assign(first, { x: 200, y: run.size.height - 1300, health: 0.01, maxHealth: 100, burning: 3, chilled });
      Object.assign(second, { x: 230, y: run.size.height - 1300, health: 1e6 });
      run.enemies = [first, second];
      run.step(STILL);
      return run.step(STILL).damage.find((d) => d.target === second)!.damage;
    };
    const both = { 'cold-rounds': 1, volatile: 1 };
    const usual = blast(both, 5);
    expect(blast({ ...both, shatter: 1 }, 5) / usual).toBeCloseTo(BOOST.shatter);
    expect(blast({ ...both, shatter: 1 }, 0) / usual).toBeCloseTo(1, 1);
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
      expect(new Set(texts).size, id).toBe(once ? 1 : mostLevels(id));
    }
  });
});

describe('electricity', () => {
  /** Tough enemies in a row from one the gun is aiming at, this far apart. */
  function row(boosts: Partial<Record<BoostId, number>>, kind: 'swarmer' | 'brute' = 'swarmer', count = 5, spacing = 60) {
    const run = runWith(gun('Rail needle'), boosts);
    while (run.enemies.filter((e) => e.kind === kind).length < count) {
      run.step(STILL);
      if (run.enemies.length < count) continue;
      run.enemies = run.enemies.slice(0, count).map((e) => ({ ...e, kind, radius: kind === 'brute' ? 30 : 10 }));
    }
    const line = run.enemies.slice(0, count);
    const { x, y } = run.player;
    const hurt = line.map(() => 0);
    const burnt = line.map(() => 0);
    const step = () => {
      line.forEach((e, i) => Object.assign(e, { x: x + 150, y: y + i * spacing, health: 1e6, maxHealth: 1000, burning: 0, wait: 9, gone: false }));
      // Only the first is near enough to aim at, and the rest stay out of the line of fire.
      Object.assign(run.player, { x, y });
      run.enemies = [...line];
      run.enemyShots = [];
      const result = run.step(STILL);
      for (const { target, damage, burn } of result.damage) if (!burn) hurt[line.indexOf(target as (typeof line)[number])] += damage;
      line.forEach((e, i) => (burnt[i] += e.burning));
      return result;
    };
    return { run, step, hurt, burnt, line };
  }

  const shootFor = (seconds: number, ...args: Parameters<typeof row>) => {
    const scene = row(...args);
    for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) scene.step();
    return scene;
  };

  test('jumps from a hit to the two nearest, and no further', () => {
    const { hurt } = shootFor(10, { arc: 2 });
    expect(hurt[0]).toBeGreaterThan(0);
    for (const i of [1, 2]) expect(hurt[i] / hurt[0]).toBeCloseTo(2 * BOOST.arc);
    expect(hurt.slice(3)).toEqual([0, 0]);
    expect(shootFor(10, {}).hurt.slice(1)).toEqual([0, 0, 0, 0]);
  });

  test('goes through armour', () => {
    const { hurt, run } = shootFor(10, { arc: 1 }, 'brute', 2, 80);
    expect(hurt[1]).toBeCloseTo((hurt[0] + run.stoppedByArmour) * BOOST.arc);
  });

  test('sets fire to what it reaches with Plasma', () => {
    const boosts = { arc: 1, embers: 1 };
    expect(shootFor(10, boosts).burnt[1]).toBe(0);
    const { burnt, hurt } = shootFor(10, { ...boosts, plasma: 1 });
    // What is left after the step it was lit in.
    expect(burnt[1] / hurt[1]).toBeGreaterThan(0.95 * BOOST.plasma);
  });

  test('strikes everything near you with every tenth shot of a Storm', () => {
    const { run, step, hurt } = row({ arc: 1, overclock: 1, storm: 1 }, 'swarmer', 4, 40);
    const shotsAtStrike: number[] = [];
    for (let i = 0; i < 60 * TICKS_PER_SECOND; i++) {
      const { player } = run;
      if (step().arcs.some((a) => a.fromX === player.x && a.fromY === player.y)) shotsAtStrike.push(run.gun.totals.shots);
    }
    expect(shotsAtStrike.length).toBeGreaterThan(1);
    for (const shots of shotsAtStrike) expect(shots % BOOST.stormEvery).toBe(0);
    expect(hurt[3]).toBeGreaterThan(0);
  });

  test('builds up near enemies with Static, faster with more of them, and takes a share of their health', () => {
    const shocks = (count: number, away: number) => {
      const run = runWith(EMPTY, { static: 1 });
      while (run.enemies.length < count) run.step(STILL);
      const crowd = run.enemies.slice(0, count);
      const { x, y } = run.player;
      const shares: number[] = [];
      for (let i = 0; i < 20 * TICKS_PER_SECOND; i++) {
        crowd.forEach((e, n) => {
          const angle = (n / count) * Math.PI * 2;
          Object.assign(e, { x: x + Math.cos(angle) * away, y: y + Math.sin(angle) * away, health: 1000, maxHealth: 1000, wait: 9 });
        });
        run.enemies = [...crowd];
        run.enemyShots = [];
        const { damage } = run.step(STILL);
        if (damage.length > 0) shares.push(damage[0].damage / 1000);
        expect([0, count]).toContain(damage.length);
      }
      for (const share of shares) expect(share).toBeCloseTo(BOOST.static);
      return shares.length;
    };
    expect(shocks(2, 80)).toBeGreaterThan(0);
    expect(shocks(6, 80)).toBeGreaterThan(shocks(2, 80));
    expect(shocks(2, 300)).toBe(0);
  });

  test('has nothing left over for enemies that are already gone', () => {
    const run = runWith(gun('Frost nova'), { arc: 3, static: 3, overclock: 3, embers: 3, volatile: 3, storm: 1, plasma: 1, 'cold-rounds': 3, shatter: 1 });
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
});

describe('what a crate offers', () => {
  const offers = (name: string, now: Condition, had: Partial<Record<BoostId, number>> = {}, zone = 0) => {
    const boosts = new Boosts({ gun: gun(name), shield: STARTER_SHIELDS[0].build });
    for (const [boost, level] of Object.entries(had)) boosts.take({ boost: boost as BoostId, level });
    const random = createRandom(4);
    return Array.from({ length: 300 }, () => boosts.offer(3, zone, now, random));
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
      expect(choices.some((c) => ['embers', 'wildfire', 'drill', 'static'].includes(c.boost))).toBe(true);
    }
    for (const choices of offers('Simple repeater', FINE, { 'light-feet': 1 })) expect(choices).toHaveLength(3);
  });

  test('has a pair as soon as both halves are there, from the second zone on, and only once', () => {
    const pairs = BOOST_IDS.filter(halves);
    expect(pairs).toEqual(['plasma', 'shatter', 'storm']);
    for (const pair of pairs) {
      const [one, other] = halves(pair)!;
      expect(seen(offers('Cooled loop', FINE, { [one]: 3 }, 2)).has(pair)).toBe(false);
      const had = { [one]: 1, [other]: 1 };
      expect(seen(offers('Cooled loop', FINE, had, 0)).has(pair)).toBe(false);
      for (const choices of offers('Cooled loop', FINE, had, 2)) {
        expect(choices).toHaveLength(3);
        expect(choices.filter((c) => c.boost === pair)).toEqual([{ boost: pair, level: 1 }]);
      }
      expect(seen(offers('Cooled loop', FINE, { ...had, [pair]: 1 }, 2)).has(pair)).toBe(false);
    }
  });

  test('says what would make a pair', () => {
    const boosts = new Boosts({ gun: gun('Burner') });
    expect(boosts.partners('arc')).toEqual([]);
    boosts.take({ boost: 'embers', level: 1 });
    boosts.take({ boost: 'overclock', level: 2 });
    expect(boosts.partners('arc')).toEqual(['embers', 'overclock']);
    expect(boosts.partners('volatile')).toEqual([]);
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
