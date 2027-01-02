import { describe, expect, test } from 'vitest';
import { bank, isOpen, type Loot, nextPlace, openThreat, startingLoot } from '../src/sim/collection.ts';
import type { Loadout } from '../src/sim/combat/arena.ts';
import { channelState, Expedition } from '../src/sim/combat/expedition.ts';
import { BOOST_LEVELS, isBoostable } from '../src/sim/content/boosts.ts';
import { BELT, CART, CHANNEL, CRATE_CHOICES, CRATE_REACH, dangerAfter, DARK, EXIT_REACH, EXIT_SECONDS, FIERCER, ICE, LAIR_HEIGHT, PULSE, VALVE, VENT } from '../src/sim/content/expedition.ts';
import { atThreat, harshness, homeOf, LEVEL_IDS, type LevelId, LEVELS, LOOT_MODULES, modulesIn, THREAT } from '../src/sim/content/levels.ts';
import { carriedWeight, rollFound, STARTING_SET } from '../src/sim/content/loot.ts';
import { ENEMIES } from '../src/sim/content/enemies.ts';
import { LEGENDARIES, MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { PLAYER_RADIUS, SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import type { Build, Suit } from '../src/sim/pipeline/types.ts';
import { createRandom } from '../src/sim/random.ts';
import { explore } from './explorer.ts';

const STILL = { moveX: 0, moveY: 0 };
const LOADOUT: Loadout = {
  gun: STARTERS.find((s) => s.name === 'Cooled loop')!.build,
  shield: STARTER_SHIELDS.find((s) => s.name === 'Layered shield')!.build,
};
const ZONES = LEVELS.plain.stretches;
const setOut = (seed = 1, level: LevelId = 'plain') => new Expedition(LOADOUT, MODULES, SUITS.mid, 1000, { level, seed });

/** Puts the player somewhere with nobody around, for as long as it takes. */
function stayAt(run: Expedition, spot: { x: number; y: number }, seconds: number): void {
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) {
    run.player.x = spot.x;
    run.player.y = spot.y;
    run.enemies = [];
    run.enemyShots = [];
    run.step(STILL);
  }
}

/** Makes it as dangerous as this long into a run. */
const setMinutes = (run: Expedition, minutes: number) => ((run as unknown as { tick: number }).tick = minutes * 60 * TICKS_PER_SECOND);

describe('loot', () => {
  test('covers every module but conduits and legendaries, once each', () => {
    const all = LOOT_MODULES;
    expect(new Set(all).size).toBe(all.length);
    const missing = Object.keys(MODULES).filter((id) => !all.includes(id as ModuleId));
    expect(missing.sort()).toEqual(['conduit', 'conduit-left', 'conduit-right', ...LEGENDARIES].sort());
  });

  test('gets better in deeper zones', () => {
    const random = createRandom(1);
    const stretches = LEVELS.swarm.stretches;
    const rolls = stretches.map((zone) => Array.from({ length: 4000 }, () => rollFound(zone, random)));
    rolls.forEach((found, zone) => {
      expect(new Set(found.map((f) => f.module))).toEqual(new Set(stretches[zone].modules));
    });
    const share = (zone: number, tier: string) => rolls[zone].filter((f) => f.tier === tier).length / 4000;
    expect(share(1, 'rare')).toBeGreaterThan(share(0, 'rare'));
    expect(share(1, 'epic')).toBe(0);
    expect(share(2, 'rare')).toBeGreaterThan(share(1, 'rare'));
    expect(share(2, 'epic')).toBeGreaterThan(0.004);
  });

  test('has a home level for every module, and only a few in each', () => {
    for (const id of LOOT_MODULES) expect(homeOf(id)).toBeDefined();
    for (const level of ['plain', 'nests', 'swarm'] as const) {
      expect(modulesIn(level).length).toBeLessThanOrEqual(5);
      expect(modulesIn(level).some((id) => !STARTING_SET.includes(id))).toBe(true);
    }
  });
});

describe('expedition', () => {
  test('has crates and an exit in every zone, all within reach', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const run = setOut(seed, LEVEL_IDS[seed % LEVEL_IDS.length]);
      run.level.stretches.forEach((zone, z) => {
        expect(run.crates.filter((c) => run.zoneAt(c.y) === z)).toHaveLength(zone.crates);
        expect(run.exits.filter((e) => run.zoneAt(e.y) === z)).toHaveLength(1);
      });
      const spots = [...run.crates, ...run.exits];
      for (const a of spots) {
        expect(a.x).toBeGreaterThan(100);
        expect(a.x).toBeLessThan(run.size.width - 100);
        for (const b of spots) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(150);
      }
    }
  });

  test('everything stops while a crate waits for your choice', () => {
    const run = setOut();
    stayAt(run, run.crates[0], 2);
    expect(run.offer!.choices).toHaveLength(CRATE_CHOICES);
    expect(new Set(run.offer!.choices.map((c) => c.module)).size).toBe(CRATE_CHOICES);
    const { seconds } = run;
    run.step({ moveX: 1, moveY: 0 });
    expect(run.seconds).toBe(seconds);

    const picked = run.offer!.choices[1];
    run.choose(1);
    expect(run.offer).toBeNull();
    expect(run.boosts.list).toEqual([picked]);
    run.step(STILL);
    expect(run.seconds).toBeGreaterThan(seconds);
    // It only opens once.
    stayAt(run, run.crates[0], 2);
    expect(run.offer).toBeNull();
  });

  test('there is a part for those who want no boost, and you carry it like any other', () => {
    const run = setOut();
    stayAt(run, run.crates[0], 2);
    const { part } = run.offer!;
    const { speed } = run;
    expect(run.level.stretches[0].modules).toContain(part.module);
    run.choose(null);
    expect(run.boosts.list).toEqual([]);
    expect(run.haul.modules).toEqual([part]);
    expect(run.speed).toBeLessThan(speed);
  });

  test('every crate has a part for the module you are hunting, even far from where it is found', () => {
    const run = new Expedition({ gun: STARTERS[0].build }, MODULES, SUITS.early, 1000, { level: 'plain', seed: 1, hunted: 'storm' });
    for (const crate of run.crates.slice(0, 4)) {
      stayAt(run, crate, 2);
      if (!run.offer) continue;
      expect(run.offer.part.module).toBe('storm');
      run.choose(null);
    }
    expect(run.haul.modules.filter((m) => m.module === 'storm').length).toBeGreaterThan(0);
  });

  test('the last guard of a crate drops a module, and the others only might', () => {
    const run = setOut();
    const crate = run.crates[0];
    run.player.x = crate.x;
    run.player.y = crate.y + 300;
    run.step(STILL);
    const guards = run.enemies.length;
    expect(guards).toBeGreaterThanOrEqual(ZONES[0].guards.length);
    let loot = 0;
    for (let i = 0; i < 60 * TICKS_PER_SECOND && loot === 0; i++) {
      run.enemies = run.enemies.slice(0, guards);
      for (const e of run.enemies) e.health = Math.min(e.health, 1);
      run.step(STILL);
      loot = run.pickups.filter((p) => p.kind === 'module').length;
    }
    expect(loot).toBeGreaterThan(0);
  });

  test('guards left behind are back when you are', () => {
    const run = setOut();
    const crate = run.crates[1];
    const near = { x: crate.x, y: crate.y + 300 };
    Object.assign(run.player, near);
    run.step(STILL);
    expect(crate.guarded).toBe(true);
    Object.assign(run.player, { x: crate.x, y: crate.y - 3000 });
    run.step(STILL);
    expect(crate.guarded).toBe(false);
  });

  test('it gets more dangerous slowly, and pays more for it', () => {
    const minutes = [0, 1, 3, 6, 10, 15].map(dangerAfter);
    expect(minutes[0]).toBe(1);
    expect(minutes[1]).toBeLessThan(1.15);
    expect(minutes[3]).toBeLessThan(2);
    expect(minutes[5]).toBeGreaterThan(4);
    const better = (danger: number) => {
      const random = createRandom(3);
      return Array.from({ length: 4000 }, () => rollFound(ZONES[2], random, danger)).filter((f) => f.tier !== 'common').length;
    };
    expect(better(1.6)).toBeGreaterThan(better(1) * 1.3);
  });

  test('enemies hit harder as it gets more dangerous, but by less than they toughen', () => {
    /** What one touch does this long into a run, without a shield. */
    const touchAfter = (minutes: number) => {
      const run = new Expedition({ gun: LOADOUT.gun }, MODULES, SUITS.mid, 1000, { level: 'plain' });
      while (run.enemies.length === 0) run.step(STILL);
      setMinutes(run, minutes);
      const [enemy] = run.enemies;
      Object.assign(enemy, { x: run.player.x + 1, y: run.player.y, health: 1e9, wait: 0 });
      run.enemies = [enemy];
      return { hurt: run.step(STILL).hurt, danger: run.danger };
    };
    const [early, late] = [touchAfter(0), touchAfter(8)];
    expect(late.hurt / early.hurt).toBeCloseTo(1 + (late.danger - 1) * FIERCER, 1);
    expect(FIERCER).toBeLessThan(1);
  });

  test.each([1, 2, 3])('nobody can stay forever, however good their boosts (%i)', (seed) => {
    const run = setOut(seed);
    // More levels than every crate on the map gives.
    for (const { module } of [LOADOUT.gun, LOADOUT.shield!].flatMap((grid) => grid.placements)) {
      if (!isBoostable(module as ModuleId)) continue;
      run.offer = { choices: [{ module: module as ModuleId, level: BOOST_LEVELS }], part: { module: 'feeder', tier: 'common' } };
      run.choose(0);
    }
    // Well into the run already, as the quiet start takes long to simulate.
    setMinutes(run, 7);
    const step = run.step.bind(run);
    run.step = (commands) => {
      for (const exit of run.exits) exit.progress = 0;
      return step(commands);
    };
    explore(run, { zones: ZONES.length, careful: 0, plain: true }, 8 * 60);
    expect(run.outcome).toBe('lost');
  });

  test('found modules slow you down', () => {
    const run = setOut();
    const { speed, player } = run;
    run.pickups.push({ x: player.x, y: player.y, kind: 'module', found: { module: 'rail-barrel', tier: 'rare' } });
    expect(run.step(STILL).found).toEqual([{ module: 'rail-barrel', tier: 'rare' }]);
    expect(run.speed).toBeLessThan(speed);
    expect(carriedWeight(run.haul.modules)).toBeLessThan(MODULES['rail-barrel'].weight);
  });

  test('scrap comes to you from nearby, and modules do not', () => {
    const run = setOut();
    const { x, y } = run.player;
    run.pickups = [
      { x: x + 80, y, kind: 'scrap', amount: 7 },
      { x: x - 80, y, kind: 'module', found: { module: 'gate', tier: 'common' } },
    ];
    for (let i = 0; i < 40; i++) run.step(STILL);
    expect(run.haul.scrap).toBe(7);
    expect(run.haul.modules).toEqual([]);
  });

  test('an exit takes you home, if you wait there long enough', () => {
    const run = setOut();
    stayAt(run, run.exits[0], EXIT_SECONDS - 0.5);
    expect(run.outcome).toBe('out there');
    stayAt(run, { x: run.exits[0].x, y: run.exits[0].y + 300 }, EXIT_SECONDS);
    expect(run.exits[0].progress).toBe(0);
    stayAt(run, run.exits[0], EXIT_SECONDS + 0.1);
    expect(run.outcome).toBe('home');
    const { seconds } = run;
    run.step(STILL);
    expect(run.seconds).toBe(seconds);
  });

  test('coming near a crate brings out its guards, once', () => {
    const run = setOut();
    const crate = run.crates.find((c) => c.zone === 1)!;
    run.player.x = crate.x;
    run.player.y = crate.y + 300;
    run.step(STILL);
    const near = run.enemies.filter((e) => Math.hypot(e.x - crate.x, e.y - crate.y) < 250);
    expect(near.length).toBeGreaterThanOrEqual(ZONES[1].guards.length);
    run.enemies = [];
    run.step(STILL);
    expect(run.enemies.length).toBeLessThan(3);
  });

  test('the same seed gives the same run', () => {
    const [a, b] = [1, 2].map(() => explore(setOut(7), { zones: 1 }));
    expect(b.haul).toEqual(a.haul);
    expect(b.seconds).toBe(a.seconds);
  });

  test('a decent build gets home from the second zone with something to show for it', () => {
    const runs = [1, 2, 3].map((seed) => explore(setOut(seed), { zones: 2 }));
    expect(runs.filter((r) => r.outcome === 'home').length).toBeGreaterThanOrEqual(2);
    for (const { outcome, haul } of runs) {
      if (outcome !== 'home') continue;
      expect(haul.modules.length).toBeGreaterThanOrEqual(8);
      expect(haul.scrap).toBeGreaterThan(100);
    }
  });

  test('nobody can stay forever', () => {
    const run = setOut();
    for (let i = 0; i < 1200 * TICKS_PER_SECOND && run.outcome === 'out there'; i++) run.step(STILL);
    expect(run.outcome).toBe('lost');
  });
});

describe('nests', () => {
  const nestRun = (seed = 1) => setOut(seed, 'nests');

  test('there is one in every stretch, clear of crates and exits', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = nestRun(seed);
      expect(run.nestsLeft.map((n) => run.zoneAt(n.y))).toEqual([0, 1, 2]);
      for (const n of run.nestsLeft) {
        for (const s of [...run.crates, ...run.exits]) expect(Math.hypot(n.x - s.x, n.y - s.y)).toBeGreaterThan(150);
      }
    }
    expect(setOut(1, 'plain').nestsLeft).toEqual([]);
  });

  test('they spawn swarmers while you are near, up to a point, and never move', () => {
    const run = nestRun();
    const [nest] = run.nestsLeft;
    const { x, y } = nest;
    let most = 0;
    for (let i = 0; i < 40 * TICKS_PER_SECOND; i++) {
      Object.assign(run.player, { x: x > run.size.width / 2 ? x - 400 : x + 400, y });
      Object.assign(run, { health: 100 });
      run.enemies = run.enemies.filter((e) => e.kind === 'nest' || e.kind === 'swarmer');
      nest.health = nest.maxHealth;
      run.step(STILL);
      most = Math.max(most, run.enemies.filter((e) => e.age < 0.1 && Math.hypot(e.x - x, e.y - y) < 60).length);
    }
    expect(most).toBeGreaterThan(0);
    expect([nest.x, nest.y]).toEqual([x, y]);
  });

  test('the lair stays shut until all of them are gone, however far away you are', () => {
    const run = nestRun();
    const intoLair = () => {
      for (let i = 0; i < 30; i++) {
        Object.assign(run, { health: 100 });
        run.player.y = Math.min(run.player.y, LAIR_HEIGHT + 60);
        run.step({ moveX: 0, moveY: -1 });
      }
      return run.player.y < LAIR_HEIGHT;
    };
    expect(intoLair()).toBe(false);
    expect(run.boss).toBeNull();
    expect(run.nestsLeft).toHaveLength(3);
    for (const nest of run.nestsLeft) Object.assign(nest, { health: 1, burning: 1000 });
    run.step(STILL);
    expect(run.nestsLeft).toEqual([]);
    expect(intoLair()).toBe(true);
    expect(run.boss?.kind).toBe('brood');
  });
});

test('a carrier turns into swarmers when it dies, just as tough for their size', () => {
  const run = setOut(1, 'swarm');
  while (!run.enemies.some((e) => e.kind === 'carrier')) {
    Object.assign(run, { health: 100 });
    run.step(STILL);
  }
  const carrier = run.enemies.find((e) => e.kind === 'carrier')!;
  run.enemies = [carrier];
  const toughness = carrier.maxHealth / ENEMIES.carrier.health;
  Object.assign(carrier, { health: 0.01, burning: 100 });
  run.step(STILL);
  const young = run.enemies.filter((e) => e.age < 0.1 && Math.hypot(e.x - carrier.x, e.y - carrier.y) < 40);
  expect(young).toHaveLength(ENEMIES.carrier.bursts!.count);
  for (const e of young) expect(e.maxHealth / ENEMIES.swarmer.health).toBeCloseTo(toughness);
});

describe('the Furnaces and the Ironworks', () => {
  /** Keeps the player alive, at this spot, with only these enemies. */
  const hold = (run: Expedition, seconds: number, at: { x: number; y: number }, see: (hurt: number) => void = () => {}) => {
    for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) {
      Object.assign(run, { health: 100 });
      Object.assign(run.player, at);
      see(run.step(STILL).hurt);
    }
  };
  const unarmed = (level: LevelId, seed = 1) =>
    new Expedition({ gun: { width: 1, height: 1, placements: [] } }, MODULES, SUITS.mid, 1000, { level, seed });
  /** Something to stand in harm's way, and stay there. */
  const dummy = (run: Expedition, at: { x: number; y: number }) => {
    const enemy = run.enemies[0];
    Object.assign(enemy, { ...at, health: enemy.maxHealth, burning: 0 });
    return enemy;
  };

  test('vents and channels keep clear of wherever you have to wait', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const ash = setOut(seed, 'ash');
      expect(ash.vents.length).toBeGreaterThan(30);
      for (const v of ash.vents) {
        for (const s of ash.crates) expect(Math.hypot(v.x - s.x, v.y - s.y)).toBeGreaterThan(VENT.radius + CRATE_REACH);
        for (const s of ash.exits) expect(Math.hypot(v.x - s.x, v.y - s.y)).toBeGreaterThan(VENT.radius + EXIT_REACH);
      }
      const forge = setOut(seed, 'forge');
      expect(forge.channels.length).toBeGreaterThanOrEqual(9);
      for (const c of forge.channels) {
        expect(c.y - CHANNEL.height / 2).toBeGreaterThan(LAIR_HEIGHT);
        for (const s of forge.crates) expect(Math.abs(c.y - s.y)).toBeGreaterThan(CHANNEL.height / 2 + CRATE_REACH);
        for (const s of forge.exits) expect(Math.abs(c.y - s.y)).toBeGreaterThan(CHANNEL.height / 2 + EXIT_REACH);
      }
    }
    for (const level of ['plain', 'nests', 'swarm'] as const) expect(setOut(1, level)).toMatchObject({ vents: [], channels: [], valves: [] });
  });

  test('guns cool more slowly where it is hot', () => {
    expect(setOut(1, 'plain').gun.cooling).toBe(1);
    expect(setOut(1, 'ash').gun.cooling).toBeCloseTo(0.67);
  });

  test('a vent warns first, then hurts you and your enemies alike', () => {
    const run = unarmed('ash');
    const vent = run.vents[0];
    while (run.enemies.length === 0) hold(run, 0.1, run.player);
    run.enemies.length = 1;
    const enemy = dummy(run, vent);
    let warned = 0;
    let hurt = 0;
    while (hurt === 0) {
      run.enemies = [enemy];
      Object.assign(enemy, { x: vent.x + 30, y: vent.y, wait: 9 });
      hold(run, 1 / TICKS_PER_SECOND, vent, (now) => (hurt = now));
      if (run.marks.length > 0) warned += 1 / TICKS_PER_SECOND;
    }
    expect(warned).toBeGreaterThan(1);
    expect(hurt).toBeGreaterThan(10);
    expect(enemy.health / enemy.maxHealth).toBeCloseTo(1 - VENT.share);
    // Time to walk out of it, even with a heavy build.
    expect(95 * VENT.fuse).toBeGreaterThan(VENT.radius);
  });

  test('a channel can be crossed while it is safe, and burns everyone while it is hot', () => {
    expect(95 * (CHANNEL.safe - CHANNEL.warning)).toBeGreaterThan(CHANNEL.height);
    const run = unarmed('forge');
    while (run.enemies.length === 0) hold(run, 0.1, run.player);
    const enemy = run.enemies[0];
    const channel = run.channels[0];
    const at = { x: 600, y: channel.y };
    channel.clock = 0;
    const seen = { safe: 0, hot: 0 };
    let burning = 0;
    for (let i = 0; i < (CHANNEL.safe + CHANNEL.hot - 0.1) * TICKS_PER_SECOND; i++) {
      run.enemies = [enemy];
      Object.assign(enemy, { x: 200, y: channel.y, wait: 9, health: enemy.maxHealth });
      hold(run, 1 / TICKS_PER_SECOND, at, (hurt) => (seen[channelState(channel) === 'hot' ? 'hot' : 'safe'] += hurt));
      if (channelState(channel) !== 'hot') expect(enemy.burning).toBe(0);
      burning = Math.max(burning, enemy.burning);
    }
    expect(seen.safe).toBe(0);
    expect(seen.hot).toBeGreaterThan(CHANNEL.damage * 4);
    expect(burning).toBeGreaterThan(enemy.maxHealth * 0.3);
  });

  test('valves open by standing beside them, draw a crowd, and let out steam that only hurts enemies', () => {
    const run = unarmed('pipes');
    expect(run.valvesLeft.map((v) => run.zoneAt(v.y))).toEqual([0, 1, 2]);
    expect(run.lairShut).toBe(true);
    const [valve] = run.valves;
    hold(run, VALVE.seconds / 2, valve);
    expect(run.turning).toBe(valve);
    const half = valve.progress;
    expect(half).toBeCloseTo(VALVE.seconds / 2, 1);
    // It slips back while you are away, but not as fast as it turned.
    hold(run, 2, { x: valve.x, y: valve.y + 300 });
    expect(run.turning).toBeUndefined();
    expect(valve.progress).toBeCloseTo(half - 2 * VALVE.slip, 1);

    valve.progress = VALVE.seconds - 0.05;
    const enemy = dummy(run, valve);
    run.enemies = [enemy];
    let steam = 0;
    for (let i = 0; i < 8; i++) {
      Object.assign(enemy, { x: valve.x + 90, y: valve.y, wait: 9 });
      Object.assign(run.player, { x: valve.x, y: valve.y });
      const step = run.step(STILL);
      if (step.landed.length > 0) steam = step.landed[0].radius;
      expect(step.hurt).toBe(0);
    }
    expect(valve.open).toBe(true);
    expect(steam).toBe(VALVE.steam.radius);
    expect(enemy.health / enemy.maxHealth).toBeCloseTo(1 - VALVE.steam.share);

    for (const v of run.valves) v.open = true;
    expect(run.lairShut).toBe(false);
  });

  test('more enemies come while a valve turns', () => {
    const arrivals = (turning: boolean) => {
      const run = unarmed('pipes');
      const [valve] = run.valves;
      // Without the guards of any crate nearby.
      for (const crate of run.crates) crate.guarded = true;
      const seen = new Set<object>();
      for (let i = 0; i < 10 * TICKS_PER_SECOND; i++) {
        hold(run, 1 / TICKS_PER_SECOND, turning ? valve : { x: valve.x, y: valve.y + 130 });
        for (const e of run.enemies) seen.add(e);
        run.enemies = [];
      }
      return seen.size;
    };
    expect(arrivals(true)).toBeGreaterThan(arrivals(false) * 2);
  });

  test('wrecks and belts keep clear of wherever you have to wait, and leave room to get through', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { wrecks, crates, exits } = setOut(seed, 'yard');
      expect(wrecks.length).toBeGreaterThan(30);
      for (const w of wrecks) {
        expect(w.y).toBeGreaterThan(LAIR_HEIGHT);
        for (const s of crates) expect(Math.hypot(w.x - s.x, w.y - s.y)).toBeGreaterThan(w.radius + CRATE_REACH);
        for (const s of exits) expect(Math.hypot(w.x - s.x, w.y - s.y)).toBeGreaterThan(w.radius + EXIT_REACH);
        for (const o of wrecks) if (o !== w) expect(Math.hypot(w.x - o.x, w.y - o.y) - w.radius - o.radius).toBeGreaterThan(ENEMIES.brute.radius * 2);
      }
      const line = setOut(seed, 'belts');
      expect(line.belts.length).toBeGreaterThanOrEqual(8);
      for (const b of line.belts) {
        expect(b.y - BELT.height / 2).toBeGreaterThan(LAIR_HEIGHT);
        for (const s of line.crates) expect(Math.abs(b.y - s.y)).toBeGreaterThan(BELT.height / 2 + CRATE_REACH);
        for (const s of line.exits) expect(Math.abs(b.y - s.y)).toBeGreaterThan(BELT.height / 2 + EXIT_REACH);
      }
    }
  });

  test('nobody walks through a wreck, but enemies find their way around', () => {
    const run = unarmed('yard');
    while (run.enemies.length === 0) hold(run, 0.1, run.player);
    const enemy = run.enemies.find((e) => e.kind === 'swarmer')!;
    const [wreck] = run.wrecks;
    run.wrecks = [wreck];
    // Straight behind it, the worst place to be.
    Object.assign(enemy, { x: wreck.x, y: wreck.y - wreck.radius - 60, wait: 9 });
    const you = { x: wreck.x, y: wreck.y + wreck.radius + 60 };
    let nearest = Infinity;
    for (let i = 0; i < 6 * TICKS_PER_SECOND; i++) {
      run.enemies = [enemy];
      hold(run, 1 / TICKS_PER_SECOND, you);
      expect(Math.hypot(enemy.x - wreck.x, enemy.y - wreck.y)).toBeGreaterThan(wreck.radius + enemy.radius - 3);
      nearest = Math.min(nearest, Math.hypot(enemy.x - you.x, enemy.y - you.y));
    }
    expect(nearest).toBeLessThan(40);

    Object.assign(run.player, you);
    for (let i = 0; i < 3 * TICKS_PER_SECOND; i++) {
      run.enemies = [];
      Object.assign(run, { health: 100 });
      run.step({ moveX: 0, moveY: -1 });
      expect(Math.hypot(run.player.x - wreck.x, run.player.y - wreck.y)).toBeGreaterThan(wreck.radius);
    }
  });

  test('the gun leaves whoever is behind a wreck for someone it can hit', () => {
    // Nothing goes around inside this gun, so it stops as soon as it is told to.
    const run = new Expedition({ gun: STARTERS[0].build }, MODULES, SUITS.mid, 1000, { level: 'yard', seed: 1 });
    while (run.enemies.length < 2) hold(run, 0.1, run.player);
    const [wreck] = run.wrecks;
    run.wrecks = [wreck];
    const you = { x: wreck.x, y: wreck.y + wreck.radius + 40 };
    const [behind, open] = run.enemies;
    const put = () => {
      Object.assign(behind, { x: wreck.x, y: wreck.y - wreck.radius - 30, wait: 9, health: behind.maxHealth, burning: 0 });
      Object.assign(open, { x: you.x, y: you.y + 250, wait: 9, health: open.maxHealth, burning: 0 });
    };
    put();
    run.enemies = [behind, open];
    hold(run, 0.05, you);
    expect(run.target).toBe(open);
    // With nobody else about, it aims there but saves its shots.
    let fired = false;
    for (let i = 0; i < 4 * TICKS_PER_SECOND; i++) {
      put();
      run.enemies = [behind];
      Object.assign(run.player, you);
      const step = run.step(STILL);
      if (i > TICKS_PER_SECOND) fired ||= step.fired;
      expect(behind.health).toBe(behind.maxHealth);
    }
    expect(run.target).toBe(behind);
    expect(fired).toBe(false);
  });

  test('belts carry you, enemies and loot to a press, and loot stops short of it', () => {
    const run = unarmed('belts');
    while (run.enemies.length === 0) hold(run, 0.1, run.player);
    const enemy = run.enemies[0];
    const [belt] = run.belts;
    belt.way = 1;
    const { width } = run.size;
    const start = { x: width / 2, y: belt.y };
    Object.assign(run.player, start);
    run.pickups = [{ ...start, x: 300, kind: 'module', found: { module: 'crossover', tier: 'common' } }];
    run.enemies = [];
    for (let i = 0; i < TICKS_PER_SECOND; i++) {
      run.enemies = [];
      run.step(STILL);
    }
    expect(run.player.x - start.x).toBeCloseTo(BELT.speed, 0);
    expect(run.pickups[0].x - 300).toBeCloseTo(BELT.speed, 0);

    // Under the press, an enemy gets crushed. Clear of the belt, you don't.
    Object.assign(enemy, { health: enemy.maxHealth });
    let landed = 0;
    for (let i = 0; i < 20 * TICKS_PER_SECOND; i++) {
      run.enemies = enemy.gone ? [] : [enemy];
      Object.assign(run, { health: 100 });
      Object.assign(run.player, { x: 300, y: belt.y + 200 });
      if (!enemy.gone) Object.assign(enemy, { x: width - BELT.press, y: belt.y, wait: 9 });
      landed += run.step(STILL).landed.length;
    }
    expect(landed).toBeGreaterThan(4);
    expect(enemy.gone).toBe(true);
    const [loot] = run.pickups.filter((p) => p.kind === 'module');
    expect(loot.x).toBeCloseTo(width - BELT.loot, 0);
    expect(BELT.loot - BELT.press).toBeGreaterThan(BELT.radius + 30);
    expect(95).toBeGreaterThan(BELT.speed);
  });

  test('a cart shows its way, hits whoever is in it once, and leaves you alone at a crate', () => {
    expect(95 * CART.aim).toBeGreaterThan(CART.radius + 14);
    const trip = (aside: number) => {
      const run = unarmed('press');
      const you = { ...run.player };
      while (run.carts.length === 0) {
        run.enemies = [];
        hold(run, 1 / TICKS_PER_SECOND, you);
      }
      const { angle } = run.carts[0];
      const at = { x: you.x - Math.sin(angle) * aside, y: you.y + Math.cos(angle) * aside };
      let hurt = 0;
      let hits = 0;
      while (run.carts.length > 0) {
        run.enemies = [];
        hold(run, 1 / TICKS_PER_SECOND, at, (now) => {
          hurt += now;
          if (now > 0) hits++;
        });
      }
      return { hurt, hits };
    };
    expect(trip(0).hits).toBe(1);
    expect(trip(0).hurt).toBeGreaterThan(CART.damage * 0.9);
    expect(trip(70).hits).toBe(0);

    const run = unarmed('press');
    for (let i = 0; i < 20 * TICKS_PER_SECOND; i++) {
      run.enemies = [];
      const crate = run.crates[0];
      crate.progress = Math.min(crate.progress, 0.5);
      hold(run, 1 / TICKS_PER_SECOND, crate);
      expect(run.carts).toEqual([]);
    }
  });

  test('a bulwark armours others near it, but not itself, and only while it lives', () => {
    const run = unarmed('yard');
    while (run.enemies.length < 2) hold(run, 0.1, run.player);
    run.wrecks = [];
    const soft = run.enemies.find((e) => e.kind === 'swarmer')!;
    const other = run.enemies.find((e) => e !== soft)!;
    const bulwark = Object.assign(other, { kind: 'bulwark', radius: ENEMIES.bulwark.radius, maxHealth: 900, health: 900 });
    const hit = (target: typeof soft, gap: number) => {
      const spot = { x: run.player.x, y: run.player.y - 500 };
      Object.assign(soft, { ...spot, health: soft.maxHealth, wait: 9 });
      Object.assign(bulwark, { x: spot.x + gap, y: spot.y, health: 900, wait: 9 });
      run.enemies = [soft, bulwark];
      Object.assign(run, { health: 100 });
      run.projectiles.burst({ damage: 10, burn: 0, chill: 0, arc: 0 }, target.x, target.y, 5);
      return run.step(STILL).damage.find((d) => d.target === target)!.damage;
    };
    expect(hit(soft, 100)).toBeCloseTo(10 - ENEMIES.bulwark.guards!.armour, 1);
    expect(hit(soft, 300)).toBeCloseTo(10, 1);
    expect(hit(bulwark, 100)).toBeCloseTo(10 - ENEMIES.bulwark.armour, 1);
  });

  test('a cinder blows up a moment after it dies, and can take others with it', () => {
    const run = unarmed('forge');
    while (!run.enemies.some((e) => e.kind === 'cinder') || run.enemies.length < 3) hold(run, 0.1, run.player);
    const cinder = run.enemies.find((e) => e.kind === 'cinder')!;
    const [near, far] = run.enemies.filter((e) => e !== cinder);
    run.enemies = [cinder, near, far];
    const spot = { x: run.player.x, y: run.player.y - 500 };
    Object.assign(cinder, { ...spot, health: 0.01, burning: 100 });
    Object.assign(near, { x: spot.x + 40, y: spot.y, health: near.maxHealth * 0.5 });
    Object.assign(far, { x: spot.x + 400, y: spot.y, health: far.maxHealth });
    run.step(STILL);
    expect(cinder.gone).toBe(true);
    expect(near.gone).toBeFalsy();
    expect(run.marks).toHaveLength(1);
    const pickups = run.pickups.length;
    for (let i = 0; i < ENEMIES.cinder.blasts!.fuse * TICKS_PER_SECOND + 2; i++) run.step(STILL);
    expect(near.gone).toBe(true);
    expect(far.health).toBe(far.maxHealth);
    // Those count as yours, so they leave their scrap.
    expect(run.pickups.length).toBeGreaterThan(pickups);
  });
});

describe('the Deep', () => {
  const unarmed = (level: LevelId, seed = 1) =>
    new Expedition({ gun: { width: 1, height: 1, placements: [] } }, MODULES, SUITS.mid, 1000, { level, seed });
  const alone = (run: Expedition, commands = STILL) => {
    run.enemies = [];
    run.health = 100;
    return run.step(commands);
  };

  test('you slide on ice, faster than you walk, and stand firm in the snow around crates and exits', () => {
    const run = unarmed('ice');
    run.snow.length = 0;
    const start = run.player.x;
    for (let i = 0; i < 2 * TICKS_PER_SECOND; i++) alone(run, { moveX: 1, moveY: 0 });
    expect(run.moving.x).toBeGreaterThan(run.speed * 1.1);
    expect(run.moving.x).toBeLessThan(run.speed * ICE.speed + 1);
    const released = run.player.x;
    for (let i = 0; i < 2 * TICKS_PER_SECOND; i++) alone(run);
    expect(run.player.x - released).toBeGreaterThan(40);
    expect(run.player.x).toBeGreaterThan(start);
    expect(Math.abs(run.moving.x)).toBeLessThan(5);

    for (let seed = 1; seed <= 20; seed++) {
      const { snow, crates, exits } = setOut(seed, 'ice');
      const around = (s: { x: number; y: number }, reach: number) => snow.some((n) => Math.hypot(n.x - s.x, n.y - s.y) + reach < n.radius);
      for (const s of crates) expect(around(s, CRATE_REACH)).toBe(true);
      for (const s of exits) expect(around(s, EXIT_REACH)).toBe(true);
    }
    const firm = unarmed('ice');
    Object.assign(firm.player, { x: firm.exits[0].x, y: firm.exits[0].y });
    alone(firm, { moveX: 1, moveY: 0 });
    alone(firm);
    expect(firm.moving.x).toBe(0);
  });

  test('sliding ends at a wall, and enemies slide too', () => {
    const run = unarmed('ice');
    run.snow.length = 0;
    for (let i = 0; i < 12 * TICKS_PER_SECOND; i++) alone(run, { moveX: 1, moveY: 0 });
    expect(run.player.x).toBeCloseTo(run.size.width - PLAYER_RADIUS);
    expect(run.moving.x).toBe(0);
    while (run.enemies.length === 0) run.step(STILL);
    const enemy = run.enemies.find((e) => e.kind === 'swarmer')!;
    Object.assign(enemy, { x: run.player.x - 300, y: run.player.y, wait: 9, slideX: -100, slideY: 0 });
    run.enemies = [enemy];
    run.step(STILL);
    // Still going the wrong way.
    expect(enemy.vx).toBeLessThan(-80);
  });

  test('in the dark the gun only aims at whoever is near, on fire, or was just hit', () => {
    const run = new Expedition({ gun: STARTERS[0].build }, MODULES, SUITS.mid, 1000, { level: 'dark', seed: 1 });
    while (run.enemies.length === 0) alone(run) && run.step(STILL);
    const [enemy] = run.enemies;
    const aimed = (away: number, over: object = {}) => {
      Object.assign(enemy, { x: run.player.x + away, y: run.player.y, wait: 9, seen: 0, burning: 0, health: 1e6, ...over });
      run.enemies = [enemy];
      run.projectiles.count = 0;
      run.step(STILL);
      return run.target;
    };
    expect(aimed(DARK.sight - 20)).toBe(enemy);
    expect(aimed(DARK.sight + 60)).toBeNull();
    expect(aimed(DARK.sight + 60, { burning: 50 })).toBe(enemy);
    expect(aimed(DARK.sight + 60, { seen: DARK.lit })).toBe(enemy);
    run.projectiles.burst({ damage: 1, burn: 0, chill: 0, arc: 0 }, enemy.x, enemy.y, 5);
    run.enemies = [enemy];
    enemy.seen = 0;
    run.step(STILL);
    expect(enemy.seen).toBeCloseTo(DARK.lit, 1);
  });

  test('a wave spares whoever is in its gap, hits everyone else once, and lets you open crates', () => {
    // From the far side of the gap, the slowest build gets there in time.
    expect((95 * PULSE.from) / PULSE.speed).toBeGreaterThan(PULSE.stray);
    const pass = (aside: number, waiting = false) => {
      const run = unarmed('heart');
      const y = run.player.y - 1500;
      while (run.waves.length === 0) {
        Object.assign(run.player, { x: 650, y });
        alone(run);
      }
      const at = { x: run.waves[0].x + aside, y };
      let hits = 0;
      while (run.waves.length > 0) {
        Object.assign(run.player, at);
        // Never quite open.
        if (waiting) Object.assign(run.crates[0], { x: at.x, y, open: false, progress: 0.5 });
        if (alone(run).hurt > 0) hits++;
      }
      return hits;
    };
    expect(pass(0)).toBe(0);
    expect(pass(PULSE.gap / 2 - 10)).toBe(0);
    expect(pass(PULSE.gap)).toBe(1);
    expect(pass(PULSE.gap, true)).toBe(0);
  });

  test('a wave hurts enemies as well', () => {
    const run = unarmed('heart');
    while (run.enemies.length === 0) run.step(STILL);
    const [enemy] = run.enemies;
    run.waves = [{ x: 200, y: 5000, way: 300, struck: new Set() }];
    Object.assign(run.player, { x: 200, y: 5400 });
    Object.assign(enemy, { x: 800, y: 5040, wait: 9, health: enemy.maxHealth });
    for (let i = 0; i < 30; i++) {
      run.enemies = [enemy];
      run.step(STILL);
    }
    expect(enemy.health / enemy.maxHealth).toBeCloseTo(1 - PULSE.share, 1);
  });

  test('a stalker stops, then leaps to where you were, so stepping aside is enough', () => {
    const leap = (dodge: number) => {
      const run = unarmed('ice');
      while (!run.enemies.some((e) => e.kind === 'stalker')) {
        run.health = 100;
        run.step(STILL);
      }
      const stalker = run.enemies.find((e) => e.kind === 'stalker')!;
      const { x, y } = { x: 700, y: run.player.y };
      Object.assign(run.player, { x, y });
      Object.assign(stalker, { x: x - 190, y, wait: 0, rest: 0, aim: null, slideX: 0, slideY: 0, thrownX: 0, thrownY: 0 });
      let hurt = 0;
      let aimed = 0;
      for (let i = 0; i < 0.9 * TICKS_PER_SECOND; i++) {
        run.enemies = [stalker];
        run.enemyShots = [];
        Object.assign(run.player, { x, y: y + Math.min(dodge, (95 * i) / TICKS_PER_SECOND) });
        hurt += run.step(STILL).hurt;
        if (stalker.aim !== null) aimed++;
      }
      return { hurt, aimed };
    };
    expect(leap(0).hurt).toBeGreaterThan(5);
    expect(leap(0).aimed).toBeGreaterThan(20);
    expect(leap(60).hurt).toBe(0);
  });
});

describe('the star map', () => {
  const beat = (loot: Loot, level: LevelId, threat = 1) => bank(loot, { level, threat, scrap: 0, cores: 0, modules: [], legendary: null, boss: LEVELS[level].boss });

  test('levels open one after another, and only for beating the boss', () => {
    let loot = startingLoot();
    for (const [i, level] of LEVEL_IDS.entries()) {
      expect(LEVEL_IDS.filter((id) => isOpen(loot, { level: id, threat: 1 }))).toEqual(LEVEL_IDS.slice(0, i + 1));
      expect(nextPlace(loot)).toEqual({ level: nextPlace(loot).level, threat: 1 });
      expect(isOpen(loot, nextPlace(loot))).toBe(true);
      expect(bank(loot, { level, threat: 1, scrap: 5, cores: 0, modules: [], legendary: null, boss: null }).beaten).toEqual(loot.beaten);
      loot = beat(loot, level);
    }
    expect(loot.beaten).toEqual(Object.fromEntries(LEVEL_IDS.map((id) => [id, 1])));
    expect(beat(loot, 'plain').beaten).toBe(loot.beaten);
  });

  test('beating a whole cluster opens the next Threat there, and only there, without end', () => {
    let loot = startingLoot();
    for (let threat = 1; threat <= 30; threat++) {
      for (const level of ['plain', 'nests', 'swarm'] as const) {
        expect(openThreat(loot, 'swarms')).toBe(threat);
        expect(isOpen(loot, { level: 'swarm', threat: threat + 1 })).toBe(false);
        // In any order, once it is above 1.
        if (threat > 1) expect(isOpen(loot, { level: 'swarm', threat })).toBe(true);
        loot = beat(loot, level, threat);
      }
    }
    expect(openThreat(loot, 'swarms')).toBe(31);
    expect(openThreat(loot, 'heat')).toBe(1);
    // Beating it again lower down takes nothing away.
    expect(beat(loot, 'plain', 2).beaten.plain).toBe(30);
  });

  test('what comes next is the rest of the cluster, then new levels, then more Threat', () => {
    let loot = beat(startingLoot(), 'plain');
    expect(nextPlace(loot, { level: 'plain', threat: 1 })).toEqual({ level: 'nests', threat: 1 });
    loot = beat(beat(loot, 'nests'), 'swarm');
    for (const level of LEVEL_IDS.slice(3)) {
      expect(nextPlace(loot, { level: 'swarm', threat: 1 })).toEqual({ level, threat: 1 });
      loot = beat(loot, level);
    }
    expect(nextPlace(loot, { level: 'swarm', threat: 1 })).toEqual({ level: 'plain', threat: 2 });
    loot = beat(loot, 'nests', 2);
    expect(nextPlace(loot, { level: 'nests', threat: 2 })).toEqual({ level: 'plain', threat: 2 });
  });

  test.each(['plain', 'nests'] as const)('%s can be beaten with the first suit', (level) => {
    const raised = (build: Build, grade: number) => ({ ...build, placements: build.placements.map((p) => ({ ...p, grade })) });
    const [name, grade] = { plain: ['Simple repeater', 0], nests: ['Burner', 2] }[level] as [string, number];
    const { build } = STARTERS.find((s) => s.name === name)!;
    // Landing, the first level, has overclockers.
    const overclocker = { id: 'overclocker', module: 'overclocker', x: 2, y: 4, rotation: 0 } as const;
    const gun = raised(level === 'plain' ? build : { ...build, placements: [...build.placements, overclocker] }, grade);
    const won = [1, 2, 3].some((seed) => {
      const run = new Expedition({ gun, shield: raised(STARTER_SHIELDS[0].build, grade) }, MODULES, SUITS.early, 1000, { level, seed });
      explore(run, { zones: 3, boss: true }, 700);
      return run.outcome === 'home' && run.haul.boss !== null;
    });
    expect(won).toBe(true);
  });
});

/** Whether any of a few runs gets home with the boss beaten, with these ready-made builds at this grade. */
function beats(level: LevelId, name: string, grade: number, suit: Suit, runs: number): boolean {
  const better = (build: Build) => ({ ...build, placements: build.placements.map((p) => ({ ...p, grade })) });
  const { build } = STARTERS.find((s) => s.name === name)!;
  // Nests, the second level, has drills.
  const drill = { id: 'drill', module: 'drill', x: 7, y: 1, rotation: 0 } as const;
  const gun = better(name === 'Cooled loop' ? { ...build, placements: [...build.placements, drill] } : build);
  const shield = better(STARTER_SHIELDS.find((s) => s.name === 'Layered shield')!.build);
  return Array.from({ length: runs }, (_, i) => (i + 1) * 37).some((seed) => {
    const run = explore(new Expedition({ gun, shield }, MODULES, suit, 1000, { level, seed }), { zones: 3, boss: true });
    return run.haul.boss !== null && run.outcome === 'home';
  });
}

test.each([['ash', 4], ['pipes', 6], ['yard', 9], ['belts', 10], ['ice', 11], ['dark', 12]] as const)('%s can be beaten with what the levels before it leave', (level, grade) => {
  expect(beats(level, 'Cooled loop', grade, LEVEL_IDS.indexOf(level) >= LEVEL_IDS.indexOf('press') ? SUITS.late : SUITS.mid, 6)).toBe(true);
});

/** The last level of each cluster, with what is enough for the levels before it, and what farming then leads to. */
const BARRIERS = [
  ['swarm', ['Burner', 2, 'early'], ['Cooled loop', 5, 'mid']],
  ['forge', ['Cooled loop', 5, 'mid'], ['Recycler', 10, 'late']],
  ['press', ['Cooled loop', 9, 'mid'], ['Cooled loop', 10, 'late']],
  ['heart', ['Cooled loop', 10, 'late'], ['Rail needle', 14, 'late']],
] as const;

describe('the end of a cluster', () => {
  test.each(BARRIERS)('%s takes better gear than the levels before it', (level, [name, grade, suit]) => {
    expect(beats(level, name, grade, SUITS[suit], 3)).toBe(false);
  });

  test.each(BARRIERS)('%s can be beaten after farming, with a ready-made gun', (level, _, [name, grade, suit]) => {
    expect(beats(level, name, grade, SUITS[suit], 6)).toBe(true);
  });
});

describe('Threat', () => {
  test('makes everyone tougher and pays more, for as high as it goes', () => {
    for (const id of LEVEL_IDS) {
      for (const threat of [2, 3, 8, 40]) {
        const [lower, higher] = [threat - 1, threat].map((t) => atThreat(LEVELS[id], t));
        expect(harshness(threat)).toBeGreaterThan(harshness(threat - 1));
        higher.stretches.forEach((stretch, i) => {
          const before = lower.stretches[i];
          expect(stretch.toughness).toBeGreaterThan(before.toughness * 1.4);
          expect(stretch.scrap).toBeGreaterThan(before.scrap);
          expect(stretch.core).toBeGreaterThanOrEqual(before.core);
          expect(stretch.tiers.rare).toBeGreaterThan(before.tiers.rare);
          expect(stretch.tiers.epic).toBeGreaterThan(before.tiers.epic);
          // The same place, with the same things to find.
          expect(stretch).toMatchObject({ modules: before.modules, crates: before.crates, enemies: before.enemies, most: before.most });
        });
        expect(higher.bossLoot.cores).toBeGreaterThanOrEqual(lower.bossLoot.cores);
      }
      expect(atThreat(LEVELS[id], 1)).toEqual(LEVELS[id]);
    }
  });

  test('is felt out there: in health, in damage, and in the map staying the same', () => {
    const at = (threat: number) => {
      const run = new Expedition({ gun: LOADOUT.gun }, MODULES, SUITS.mid, 1000, { level: 'plain', threat });
      while (run.enemies.length === 0) run.step(STILL);
      const [enemy] = run.enemies;
      Object.assign(enemy, { x: run.player.x + 1, y: run.player.y, wait: 0 });
      const health = enemy.maxHealth;
      Object.assign(enemy, { health: 1e9 });
      run.enemies = [enemy];
      return { health, hurt: run.step(STILL).hurt, crates: run.crates.map(({ x, y }) => [x, y]) };
    };
    const [one, four] = [at(1), at(4)];
    expect(four.health / one.health).toBeCloseTo(THREAT.health ** 3, 1);
    expect(four.hurt / one.hurt).toBeCloseTo(THREAT.damage ** 3, 1);
    expect(four.crates).toEqual(one.crates);
  });

  test('in the end nobody can win, however good their gear', () => {
    const best = (build: Build) => ({ ...build, placements: build.placements.map((p) => ({ ...p, grade: 14 })) });
    const gun = best(STARTERS.find((s) => s.name === 'Recycler')!.build);
    const shield = best(STARTER_SHIELDS.find((s) => s.name === 'Shockwave shield')!.build);
    for (const seed of [1, 2, 3]) {
      const run = new Expedition({ gun, shield }, MODULES, SUITS.late, 1000, { level: 'plain', threat: 16, seed });
      // Running away can take a while.
      explore(run, { zones: 3, boss: true, careful: 0 }, 900);
      expect(run.outcome).toBe('lost');
      expect(run.haul.boss).toBeNull();
    }
  });

  test('standing still is never safe for long, even in the best gear, unless the level is far beneath it', () => {
    const best = (build: Build) => ({ ...build, placements: build.placements.map((p) => ({ ...p, grade: 14 })) });
    const gun = best(STARTERS.find((s) => s.name === 'Recycler')!.build);
    const shield = best(STARTER_SHIELDS.find((s) => s.name === 'Shockwave shield')!.build);
    for (const [threat, minutes] of [[8, 15], [12, 5]]) {
      const run = new Expedition({ gun, shield }, MODULES, SUITS.late, 1000, { level: 'plain', threat });
      while (run.outcome === 'out there' && run.seconds < minutes * 60) run.step(STILL);
      expect(run.outcome).toBe('lost');
    }
  });
});
