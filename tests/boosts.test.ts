import { describe, expect, test } from 'vitest';
import { Boosts, type Condition } from '../src/sim/combat/boosts.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { BOOST, BOOST_IDS, BOOST_LEVELS, type BoostDef, type BoostId, BOOSTS } from '../src/sim/content/boosts.ts';
import { EFFECT } from '../src/sim/content/effects.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { createRandom } from '../src/sim/random.ts';
import { shotWith } from './helpers.ts';

const STILL = { moveX: 0, moveY: 0 };
const gun = (name: string): Build => STARTERS.find((s) => s.name === name)!.build;
const EMPTY: Build = { width: 6, height: 6, placements: [] };
const PLAIN_SHOT = shotWith();
const FINE: Condition = { health: 100, mostHealth: 100 };
const PART = { module: 'feeder', tier: 'common' } as const;

function runWith(build: Build, boosts: Partial<Record<BoostId, number>>, shield?: Build): Expedition {
  const run = new Expedition({ gun: build, shield }, MODULES, SUITS.late, 1000, { level: 'plain' });
  for (const [boost, level] of Object.entries(boosts)) {
    run.offer = { choices: [{ boost: boost as BoostId, level }], part: PART };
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
    expect(more({ 'twin-shot': 1 })).toBeGreaterThan(1.07);
    const burner = shootAt(gun('Burner'), {});
    expect(shootAt(gun('Burner'), { stoke: 2 }).burn / burner.burn).toBeCloseTo(1 + 2 * BOOST.stoke, 1);
    const cold = (boosts: Partial<Record<BoostId, number>>) => {
      const run = runWith(gun('Frost nova'), boosts);
      return run.boosts.shot({ ...PLAIN_SHOT, chill: 2 }).chill;
    };
    expect(cold({ 'deep-freeze': 2 })).toBeCloseTo(2 * (1 + 2 * BOOST.deepFreeze));
  });

  test('for effects reach further, jump on, and make more of every mix', () => {
    const run = runWith(gun('Storm loop'), { chain: 2, 'wide-blasts': 3, catalyst: 1 });
    expect(run.effects.jumps).toBe(EFFECT.jumps + 2 * BOOST.chain);
    expect(run.effects.strength).toBeCloseTo(1 + BOOST.catalyst);
    expect(run.projectiles.blastReach).toBeCloseTo(1 + 3 * BOOST.wideBlasts);
    run.projectiles.burst({ damage: 1, burn: 0, chill: 0, arc: 0 }, 100, 100, 50);
    run.projectiles.step([], () => {});
    expect(run.projectiles.blasts[0].radius).toBeCloseTo(50 * (1 + 3 * BOOST.wideBlasts));
  });

  test.each(STARTERS)('never make $name overheat or jam more', ({ build }) => {
    // An overclocked gun gets through more in the same time, so give the other one longer.
    const before = shootAt(build, {}, 20 * (1 + 3 * BOOST.overclock), 30);
    const after = shootAt(build, { overclock: 3, 'heavy-rounds': 3, 'twin-shot': 3, stoke: 3, catalyst: 3, chain: 3 }, 20, 30);
    expect(after.hot).toBeLessThanOrEqual(before.hot + 0.03);
    expect(after.jams).toBeLessThanOrEqual(before.jams + 1);
    expect(after.damage).toBeGreaterThan(before.damage * 1.25);
  });

  test('that help the player do so', () => {
    const run = runWith(EMPTY, {});
    const { speed } = run;
    expect(runWith(EMPTY, { 'light-feet': 2 }).speed).toBeCloseTo(speed * (1 + 2 * BOOST.lightFeet));
    run.health = 30;
    run.offer = { choices: [{ boost: 'patch-up', level: 1 }], part: PART };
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

  test('help a gun along, but never stand in for a better one', () => {
    const all = { overclock: 3, 'heavy-rounds': 3, 'twin-shot': 3 };
    expect(shootAt(gun('Cooled loop'), all).damage / plain.damage).toBeLessThan(2.6);
    // None of them cools the gun, as that is what building it is about.
    for (const { build } of STARTERS) expect(runWith(build, Object.fromEntries(BOOST_IDS.map((id) => [id, 1]))).gun.cooling).toBe(1);
  });

  test('say what they do at every level', () => {
    for (const id of BOOST_IDS) {
      const { text, once }: BoostDef = BOOSTS[id];
      const texts = [1, 2, 3].map(text);
      expect(new Set(texts).size, id).toBe(once ? 1 : BOOST_LEVELS);
    }
  });
});

test('nothing is left over for enemies that are already gone', () => {
  const run = runWith(gun('Storm loop'), { overclock: 3, chain: 3, catalyst: 3, 'wide-blasts': 3 });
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
  const offers = (name: string, now: Condition, had: Partial<Record<BoostId, number>> = {}, zone = 0) => {
    const boosts = new Boosts({ gun: gun(name), shield: STARTER_SHIELDS[0].build });
    for (const [boost, level] of Object.entries(had)) boosts.take({ boost: boost as BoostId, level });
    const random = createRandom(4);
    return Array.from({ length: 300 }, () => boosts.offer(3, zone, now, random));
  };
  const seen = (rolls: ReturnType<typeof offers>) => new Set(rolls.flat().map((c) => c.boost));

  const ELEMENTS = ['stoke', 'deep-freeze', 'wide-blasts', 'chain', 'catalyst'] as const;

  test('is never useless', () => {
    const cold = seen(offers('Frost nova', FINE));
    for (const id of ['drill', 'patch-up'] as const) expect(cold.has(id), id).toBe(false);
    const hurt = seen(offers('Burner', { ...FINE, health: 40 }));
    for (const id of ['drill', 'patch-up'] as const) expect(hurt.has(id), id).toBe(true);
  });

  test('makes effects stronger only if your gun has them', () => {
    const offered = (name: string) => ELEMENTS.filter((id) => seen(offers(name, FINE)).has(id));
    expect(offered('Cooled loop')).toEqual([]);
    expect(offered('Burner')).toEqual(['stoke']);
    // The ring is an explosion.
    expect(offered('Frost nova')).toEqual(['deep-freeze', 'wide-blasts']);
    expect(offered('Plasma coil')).toEqual(['stoke', 'chain', 'catalyst']);
    expect(offered('Storm loop')).toEqual(['wide-blasts', 'chain', 'catalyst']);
    const boosts = new Boosts({ gun: gun('Plasma coil') });
    expect(boosts.strengthens('catalyst')).toEqual(['plasma']);
    expect(boosts.strengthens('chain')).toEqual(['arc-coil']);
    expect(boosts.strengthens('overclock')).toEqual([]);
  });

  test('always has something for the gun, and always three to choose from', () => {
    for (const choices of offers('Plasma coil', FINE)) {
      expect(choices.some((c) => ['stoke', 'chain', 'catalyst'].includes(c.boost))).toBe(true);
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
