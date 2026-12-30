import { describe, expect, test } from 'vitest';
import { benchTest, shieldTest } from '../src/sim/bench.ts';
import { bank, missing, owned, startingLoot } from '../src/sim/collection.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { HordeFight } from '../src/sim/combat/horde-fight.ts';
import { Shield } from '../src/sim/combat/shield.ts';
import { LAIR_HEIGHT } from '../src/sim/content/expedition.ts';
import { LEVELS, LEVEL_IDS } from '../src/sim/content/levels.ts';
import { legendariesFrom, OWN_LEGENDARY, rollFound, rollLegendary } from '../src/sim/content/loot.ts';
import { LEGENDARIES, MODULES, type ModuleId, worksIn } from '../src/sim/content/modules.ts';
import { SHOWCASES, STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { HEAT_PER_DAMAGE, STAGE_GRIDS, SUITS } from '../src/sim/content/tuning.ts';
import { Battery } from '../src/sim/pipeline/battery.ts';
import { DebugRun } from '../src/sim/pipeline/debug-run.ts';
import { buildLoad, checkPlacement, connections, compileGrid, layoutWarnings } from '../src/sim/pipeline/grid.ts';
import { Pipeline } from '../src/sim/pipeline/pipeline.ts';
import type { Build, Shot } from '../src/sim/pipeline/types.ts';
import { createRandom } from '../src/sim/random.ts';
import { decodeBuild, encodeBuild } from '../src/ui/build-code.ts';
import { layout, LEFT, RIGHT, run, TEST_SUIT } from './helpers.ts';

const STILL = { moveX: 0, moveY: 0 };

describe('one of a kind', () => {
  test('there is one of each, and two ends to the link', () => {
    for (const id of LEGENDARIES) {
      const most = MODULES[id].most!;
      const place = (count: number) => layout(Array.from({ length: count }, (_, i) => [id, i * 3, 0]));
      const next = { id: 'next', module: id, x: 0, y: 6, rotation: 0 } as const;
      expect(checkPlacement(place(most - 1), next, MODULES, TEST_SUIT).ok).toBe(true);
      expect(checkPlacement(place(most), next, MODULES, TEST_SUIT)).toMatchObject({ problem: 'one-of-a-kind' });
      // The one you have can still be moved.
      expect(checkPlacement(place(most), { ...place(most).placements[0], y: 6 }, MODULES, TEST_SUIT).ok).toBe(true);
    }
  });

  test('a build code cannot smuggle in a second', () => {
    const suns = (count: number): Build => ({ ...layout(Array.from({ length: count }, (_, i) => ['sunheart', i * 2, 0])), width: 6, height: 6 });
    expect(decodeBuild(encodeBuild(suns(1)))?.placements).toHaveLength(1);
    expect(decodeBuild(encodeBuild(suns(2)))).toBeNull();
  });

  test('you have none until you find them, and only bosses leave them', () => {
    const loot = startingLoot();
    expect(LEGENDARIES.filter((id) => owned(loot, id))).toEqual([]);
    expect(missing(loot, layout([['sunheart', 0, 0]]))).toEqual(['sunheart']);
    const random = createRandom(1);
    const found = Array.from({ length: 3000 }, () => rollFound(LEVELS.old.stretches[2], random, 5).module);
    expect(found.some((id) => LEGENDARIES.includes(id))).toBe(false);
  });
});

describe('finding them', () => {
  test('the first is certain, then about one win in three, and none turns up twice', () => {
    const random = createRandom(3);
    const bosses = ['hive', 'kiln', 'ram'] as const;
    let wins = 0;
    for (let i = 0; i < 300; i++) {
      const have: ModuleId[] = [];
      while (have.length < LEGENDARIES.length) {
        // Whoever still has something to give.
        const boss = bosses.find((b) => legendariesFrom(b, have, 3).length > 0)!;
        const found = rollLegendary(boss, have, random, 3);
        wins++;
        if (have.length === 0) expect(found).not.toBeNull();
        if (!found) continue;
        expect(have).not.toContain(found);
        have.push(found);
      }
    }
    expect(wins / 300).toBeGreaterThan(11.5);
    expect(wins / 300).toBeLessThan(14.5);
    expect(rollLegendary('hive', LEGENDARIES, random)).toBeNull();
  });

  test('every warden has its own, and gives the ones without a warden only after that', () => {
    const random = createRandom(4);
    for (const [boss, own] of Object.entries(OWN_LEGENDARY) as ['hive', ModuleId][]) {
      expect(rollLegendary(boss, [], random)).toBe(own);
      expect(legendariesFrom(boss, [own])).toEqual(['phase-link']);
      expect(legendariesFrom(boss, [own], 3)).toEqual(['echo-chamber', 'phase-link']);
    }
    // The echo chamber comes from anyone, but only once they are a real threat.
    for (const boss of ['sentry', 'brood'] as const) {
      expect(rollLegendary(boss, [], random, 2)).toBeNull();
      expect(rollLegendary(boss, [], random, 3)).toBe('echo-chamber');
    }
    // Every one of them can be found somewhere.
    const all = LEVEL_IDS.flatMap((id) => LEVELS[id].bosses).flatMap((boss) => [...legendariesFrom(boss, []), ...legendariesFrom(boss, Object.values(OWN_LEGENDARY), 3)]);
    expect(new Set(all)).toEqual(new Set(LEGENDARIES));
  });

  /** Beats the boss and picks up whatever legendary it leaves. */
  const win = (have: readonly ModuleId[]) => {
    const trip = new Expedition({ gun: { width: 1, height: 1, placements: [] } }, MODULES, SUITS.mid, 1000, { level: 'swarm', rehearse: true, legendaries: have });
    trip.player.y = LAIR_HEIGHT - 100;
    trip.step(STILL);
    Object.assign(trip.boss!.body, { health: 1, burning: 1000 });
    while (!trip.haul.boss) trip.step(STILL);
    const prize = trip.pickups.find((p) => p.kind === 'module' && p.found.tier === 'legendary');
    if (prize) {
      Object.assign(trip.player, { x: prize.x, y: prize.y });
      expect(trip.step(STILL).found).toContainEqual({ module: trip.haul.legendary, tier: 'legendary' });
    }
    return trip.haul;
  };

  test('a boss leaves one to pick up, and it is yours once you are home', () => {
    const { legendary } = win([]);
    expect(LEGENDARIES).toContain(legendary);
    const before = startingLoot();
    const after = bank(before, { level: 'swarm', threat: 1, scrap: 0, cores: 0, modules: [], legendary, boss: 'hive' });
    expect(after.legendaries).toEqual([legendary]);
    expect(owned(after, legendary!)).toBe(true);
    expect(before.legendaries).toEqual([]);
    expect(legendary).toBe('siphon');
    expect(win(LEGENDARIES).legendary).toBeNull();
  });
});

describe('siphon', () => {
  const touching = layout([['absorber', 0, 0], ['collector', 0, 2], ['siphon', 1, 0]], 5, 5);
  const suit = { ...TEST_SUIT, batteryCapacity: 100, recharge: 0 };
  const charged = (build: Build, hit: number) => {
    const battery = new Battery(suit);
    battery.charge = 20;
    const shield = new Shield(build, MODULES, suit, battery);
    shield.hit(hit);
    for (let i = 0; i < 120; i++) shield.step();
    return { gain: battery.charge - 20, shield };
  };

  test('gives back more than blocking the hit used', () => {
    const { gain, shield } = charged(touching, 10);
    const { absorbed, energyUsed, energyMade } = shield.pipeline.totals;
    expect(absorbed).toBe(10);
    expect(energyMade).toBe(10 * MODULES.siphon.siphon!.energyPerDamage);
    expect(gain).toBeCloseTo(energyMade - energyUsed);
    expect(gain).toBeGreaterThan(0);
  });

  test('does nothing for what it does not touch, and says so', () => {
    const apart = { ...touching, placements: touching.placements.map((p) => (p.module === 'siphon' ? { ...p, x: 4 } : p)) };
    expect(charged(apart, 10).gain).toBeLessThan(0);
    expect(layoutWarnings(apart, MODULES, 'shield')).toMatchObject([{ message: 'Siphon touches nothing that absorbs hits' }]);
    expect(layoutWarnings(touching, MODULES, 'shield')).toEqual([]);
  });

  test('shows in the shield test, and keeps a hungry gun firing', () => {
    const gun = STARTERS.find((s) => s.name === 'Recycler')!.build;
    const small = { ...SUITS.early, weightCap: 1e6, idlePowerCap: 1e6 };
    expect(shieldTest(touching, gun, MODULES, small).energyMadePerSecond).toBeGreaterThan(5);
    const fired = (shield: Build) => {
      const sim = new Pipeline(gun, MODULES, small);
      const worn = new Shield(shield, MODULES, small, sim.supply);
      for (let i = 0; i < 1800; i++) {
        if (i % 40 === 0) worn.hit(15);
        sim.step(true);
        worn.step();
      }
      return sim.totals.damageFired;
    };
    const without = { ...touching, placements: touching.placements.filter((p) => p.module !== 'siphon') };
    expect(fired(touching)).toBeGreaterThan(fired(without) * 1.2);
  });
});

describe('echo chamber', () => {
  const line = layout([['scatter-muzzle', 0, 0], ['echo-chamber', 0, 1], ['feeder', 0, 3]]);

  test('sends every fourth packet out twice', () => {
    const { shots, sim } = run(line, 15 * 12, 400);
    expect(shots).toHaveLength(12 + 3);
    expect(shots.every((s) => s.damage === shots[0].damage)).toBe(true);
    expect(sim.totals.echoedDamage).toBe(3 * shots[0].damage);
  });

  test('pays for the copy in heat, not power', () => {
    const { sim } = run(line, 15 * 12, 400);
    expect(sim.totals.energyUsed).toBe(0);
    expect(sim.totals.heatMade).toBeCloseTo(sim.totals.echoedDamage * HEAT_PER_DAMAGE);
  });

  test('never echoes the same packet twice, so a loop cannot make damage without end', () => {
    // Nothing leaves this ring, so everything in it keeps coming back.
    const ring = layout([
      ['feeder', 0, 5, RIGHT], ['conduit-left', 2, 5, RIGHT], ['merger', 2, 3], ['echo-chamber', 3, 1], ['conduit-right', 3, 0],
      ['conduit', 4, 0, RIGHT], ['conduit-right', 5, 0, RIGHT], ['conduit', 5, 1, 2], ['conduit', 5, 2, 2], ['conduit', 5, 3, 2],
      ['conduit', 5, 4, 2], ['conduit-right', 5, 5, 2], ['conduit-right', 4, 5, LEFT],
    ]);
    const { sim } = run(ring, 15 * 4, 3000, TEST_SUIT, { thermal: false });
    expect(sim.totals.bursts).toBe(0);
    expect(sim.holding).toBeGreaterThan(sim.totals.slugDamage);
    expect(sim.holding).toBeLessThanOrEqual(sim.totals.slugDamage * 2);
  });

  test('a copy of the gun ahead of time echoes just the same', () => {
    const sim = new Pipeline(line, MODULES, TEST_SUIT);
    for (let i = 0; i < 65; i++) sim.step(true);
    const copy = sim.clone();
    for (let i = 0; i < 300; i++) expect(copy.step(true)).toEqual(sim.step(true));
  });

  test('the debugger can follow an echo from where it was made', () => {
    const debug = new DebugRun(line, MODULES, TEST_SUIT);
    debug.seek(200);
    const echo = [...debug.tracer.traces.values()].find((t) => t.steps[0].placementId === 'echo-chamber-1')!;
    expect(echo.steps[0].before).toBeNull();
    expect(echo.end?.type).toBe('fired');
    for (let tick = 0; tick < 200; tick++) {
      debug.seek(tick);
      for (const { packets } of debug.gun.status()) for (const { packet } of packets) expect(debug.tracer.traceOf(packet)).toBeDefined();
    }
  });
});

describe('sunheart', () => {
  const gun = (generator: ModuleId, ...around: Parameters<typeof layout>[0]) =>
    layout([['scatter-muzzle', 2, 0], [generator, 2, 1], ['conduit', 2, 3], ['feeder', 2, 4], ...around]);

  test('never overheats, but cooks what it touches', () => {
    const { sim, events } = run(gun('sunheart'), 3600, 3600);
    const hot = new Set(events.flatMap((e) => (e.type === 'overheated' ? [e.placementId] : [])));
    expect(hot).toContain('conduit-2');
    expect(hot).not.toContain('sunheart-1');
    // With the way in shut down, it hardly fires.
    const cold = run(gun('sunheart'), 3600, 3600, TEST_SUIT, { thermal: false }).sim;
    expect(sim.totals.shots).toBeLessThan(cold.totals.shots / 2);
  });

  test('beats a generator once something carries its heat away', () => {
    const cooled = (id: ModuleId) =>
      run(gun(id, ['radiator', 1, 1], ['radiator', 4, 1], ['radiator', 1, 3], ['radiator', 3, 3]), 3600, 3600).sim.totals.damageFired;
    expect(cooled('sunheart')).toBeGreaterThan(cooled('generator') * 1.5);
  });

  test('works no worse when it is hot', () => {
    const at = (temperature: number) => {
      const sim = new Pipeline(gun('sunheart'), MODULES, TEST_SUIT);
      const nodes = (sim as unknown as { nodes: { heat: number; grid: { def: { id: string } } }[] }).nodes;
      const shots: Shot[] = [];
      for (let i = 0; i < 60; i++) {
        for (const n of nodes) n.heat = n.grid.def.id === 'sunheart' ? temperature * 100 : 0;
        for (const e of sim.step(true)) if (e.type === 'shot') shots.push(e.shot);
      }
      return shots[0].damage;
    };
    expect(at(5)).toBe(44);
    expect(at(0.1)).toBe(52);
  });
});

describe('singularity barrel', () => {
  const fight = (barrel: ModuleId) => {
    const gun = layout([[barrel, 0, 0], ['conduit', 0, 2], ['heavy-feeder', 0, 3]]);
    const setup = { swarmer: 0, shooter: 0, brute: 0, toughness: 1000 };
    const f = new HordeFight({ gun }, MODULES, TEST_SUIT, 100, { ...setup, swarmer: 24 });
    f.health = 1e6;
    return f;
  };
  /** Mean distance of a group from its middle. */
  const spread = (them: readonly { x: number; y: number }[]) => {
    const x = them.reduce((sum, e) => sum + e.x, 0) / them.length;
    const y = them.reduce((sum, e) => sum + e.y, 0) / them.length;
    return them.reduce((sum, e) => sum + Math.hypot(e.x - x, e.y - y), 0) / them.length;
  };

  test('drags what is near the hit into a heap, away from you', () => {
    const f = fight('singularity-barrel');
    let caught: typeof f.enemies = [];
    while (caught.length < 4) {
      f.step(STILL);
      for (const pull of f.projectiles.pulls) caught = f.enemies.filter((e) => Math.hypot(e.x - pull.x, e.y - pull.y) < pull.radius);
    }
    const before = spread(caught);
    for (let i = 0; i < 20; i++) f.step(STILL);
    expect(spread(caught)).toBeLessThan(before * 0.75);
  });

  test('other barrels drag nothing', () => {
    const f = fight('nova-ring');
    for (let i = 0; i < 600; i++) {
      f.step(STILL);
      expect(f.projectiles.pulls).toEqual([]);
    }
  });
});

describe('phase link', () => {
  const joined = layout([['feeder', 0, 4], ['phase-link', 0, 3], ['phase-link', 5, 1, RIGHT], ['scatter-muzzle', 6, 1, RIGHT]]);

  test('joins two spots with nothing between them', () => {
    expect(run(joined, 1, 60).shots).toHaveLength(1);
    expect(layoutWarnings(joined, MODULES)).toEqual([]);
    for (const node of compileGrid(joined, MODULES)) expect(Object.values(connections(node)).flat()).not.toContain(false);
  });

  test('works both ways at once', () => {
    const both = layout([
      ['feeder', 0, 4], ['phase-link', 0, 3], ['scatter-muzzle', 0, 2],
      ['heavy-feeder', 5, 4], ['phase-link', 5, 3], ['long-barrel', 5, 0],
    ]);
    const { events } = run(both, 1, 60);
    const shots = events.flatMap((e) => (e.type === 'shot' ? [[e.placementId, e.shot.damage]] : []));
    expect(shots).toHaveLength(2);
    expect(shots).toContainEqual(['long-barrel-5', 4]);
    expect(shots).toContainEqual(['scatter-muzzle-2', 60]);
  });

  test('says what is missing', () => {
    const messages = (keep: (id: string) => boolean) =>
      layoutWarnings({ ...joined, placements: joined.placements.filter((p) => keep(p.id)) }, MODULES).map((w) => [w.placementId, w.message]);
    expect(messages((id) => id !== 'phase-link-2')).toContainEqual(['phase-link-1', 'Phase link needs its other end']);
    // The exit that leads nowhere is the far one.
    expect(messages((id) => id !== 'scatter-muzzle-3')).toContainEqual(['phase-link-2', 'Phase link has an output that leads nowhere']);
    expect(messages((id) => id !== 'feeder-0')).toContainEqual(['phase-link-1', 'Phase link has nothing feeding it']);
  });
});

describe('showcases', () => {
  test('use every legendary between them, and fit their suits', () => {
    const all = Object.values(SHOWCASES).flat();
    expect(new Set(all.flatMap(({ build }) => build.placements.map((p) => p.module)).filter((id) => LEGENDARIES.includes(id as ModuleId)))).toEqual(new Set(LEGENDARIES));
    for (const kind of ['gun', 'shield'] as const) {
      for (const { build, suit } of SHOWCASES[kind]) {
        expect(layoutWarnings(build, MODULES, kind)).toEqual([]);
        expect(build).toMatchObject(STAGE_GRIDS[suit][kind]);
        const load = buildLoad(build, MODULES);
        expect(load.weight).toBeLessThan(SUITS[suit].weightCap);
        expect(load.idlePower).toBeLessThan(SUITS[suit].idlePowerCap);
      }
    }
  });

  test.each(SHOWCASES.gun)('$name runs without a hitch', ({ build, suit }) => {
    const bench = benchTest(build, MODULES, SUITS[suit]);
    expect(bench).toMatchObject({ overheats: 0, jams: 0, batteryEmptyAt: null });
    expect(bench.damagePerSecond).toBeGreaterThan(90);
  });
});

test('each works in one kind of grid', () => {
  expect(LEGENDARIES.filter((id) => worksIn(id, 'shield'))).toEqual(['siphon']);
  expect(LEGENDARIES.filter((id) => worksIn(id, 'gun'))).toHaveLength(LEGENDARIES.length - 1);
  // A siphon fits beside the first shield anyone has.
  const basic = STARTER_SHIELDS[0].build;
  const spare = { id: 'siphon', module: 'siphon', x: 0, y: 2, rotation: 0 } as const;
  expect(checkPlacement(basic, spare, MODULES, SUITS.early).ok).toBe(true);
});
