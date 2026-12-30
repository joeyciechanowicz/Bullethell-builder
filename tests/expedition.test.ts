import { describe, expect, test } from 'vitest';
import { bank, isOpen, type Loot, nextLevel, startingLoot } from '../src/sim/collection.ts';
import type { Loadout } from '../src/sim/combat/arena.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import type { BoostId } from '../src/sim/content/boosts.ts';
import { CRATE_CHOICES, dangerAfter, EXIT_SECONDS, FIERCER, LAIR_HEIGHT } from '../src/sim/content/expedition.ts';
import { homeOf, LEVEL_IDS, type LevelId, LEVELS, LOOT_MODULES, modulesIn } from '../src/sim/content/levels.ts';
import { carriedWeight, rollFound, STARTING_SET } from '../src/sim/content/loot.ts';
import { ENEMIES } from '../src/sim/content/enemies.ts';
import { LEGENDARIES, MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { createRandom } from '../src/sim/random.ts';
import { explore } from './explorer.ts';

const STILL = { moveX: 0, moveY: 0 };
const LOADOUT: Loadout = {
  gun: STARTERS.find((s) => s.name === 'Cooled loop')!.build,
  shield: STARTER_SHIELDS.find((s) => s.name === 'Layered shield')!.build,
};
const ZONES = LEVELS.old.stretches;
const setOut = (seed = 1, level: LevelId = 'old') => new Expedition(LOADOUT, MODULES, SUITS.mid, 1000, { level, seed });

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
    const rolls = ZONES.map((zone) => Array.from({ length: 4000 }, () => rollFound(zone, random)));
    rolls.forEach((found, zone) => {
      expect(new Set(found.map((f) => f.module))).toEqual(new Set(ZONES[zone].modules));
    });
    const share = (zone: number, tier: string) => rolls[zone].filter((f) => f.tier === tier).length / 4000;
    expect(share(0, 'common')).toBe(1);
    expect(share(1, 'epic')).toBe(0);
    expect(share(2, 'rare')).toBeGreaterThan(share(1, 'rare'));
    expect(share(2, 'epic')).toBeGreaterThan(0.025);
  });

  test('has a home level for every module, and only a few in each', () => {
    for (const id of LOOT_MODULES) expect(homeOf(id)).toBeDefined();
    for (const level of ['plain', 'nests', 'swarm'] as const) {
      expect(modulesIn(level).length).toBeLessThanOrEqual(4);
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
    expect(new Set(run.offer!.choices.map((c) => c.boost)).size).toBe(CRATE_CHOICES);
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

  test('there is scrap for those who want no boost', () => {
    const run = setOut();
    stayAt(run, run.crates[0], 2);
    const { scrap } = run.offer!;
    run.choose(null);
    expect(run.boosts.list).toEqual([]);
    expect(scrap).toBeGreaterThan(0);
    expect(run.haul.scrap).toBe(scrap);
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
      const run = new Expedition({ gun: LOADOUT.gun }, MODULES, SUITS.mid, 1000, { level: 'old' });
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
    // About as many levels as every crate on the map gives, spent as well as they can be.
    const boosts = { volatile: 3, arc: 3, static: 3, plating: 3, 'heavy-rounds': 3, 'cold-rounds': 1, shatter: 1 };
    for (const [boost, level] of Object.entries(boosts)) {
      run.offer = { choices: [{ boost: boost as BoostId, level }], scrap: 0 };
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

describe('the star map', () => {
  const beat = (loot: Loot, level: LevelId) => bank(loot, { level, scrap: 0, cores: 0, modules: [], legendary: null, boss: LEVELS[level].bosses[0] });

  test('levels open one after another, and only for beating the boss', () => {
    let loot = startingLoot();
    for (const [i, level] of LEVEL_IDS.entries()) {
      expect(LEVEL_IDS.filter((id) => isOpen(loot, id))).toEqual(LEVEL_IDS.slice(0, i + 1));
      expect(nextLevel(loot)).toBe(level);
      expect(bank(loot, { level, scrap: 5, cores: 0, modules: [], legendary: null, boss: null }).beaten).toEqual(loot.beaten);
      loot = beat(loot, level);
    }
    expect(loot.beaten).toEqual(LEVEL_IDS);
    expect(beat(loot, 'plain').beaten).toEqual(LEVEL_IDS);
  });

  test.each(['plain', 'nests', 'swarm'] as const)('%s can be beaten with the first suit', (level) => {
    const raised = (build: Build, grade: number) => ({ ...build, placements: build.placements.map((p) => ({ ...p, grade })) });
    const [name, grade] = { plain: ['Simple repeater', 0], nests: ['Twin charge', 1], swarm: ['Burner', 3] }[level] as [string, number];
    const gun = raised(STARTERS.find((s) => s.name === name)!.build, grade);
    const won = [1, 2, 3].some((seed) => {
      const run = new Expedition({ gun, shield: raised(STARTER_SHIELDS[0].build, grade) }, MODULES, SUITS.early, 1000, { level, seed });
      explore(run, { zones: 3, boss: true }, 700);
      return run.outcome === 'home' && run.haul.boss !== null;
    });
    expect(won).toBe(true);
  }, 30_000);
});
