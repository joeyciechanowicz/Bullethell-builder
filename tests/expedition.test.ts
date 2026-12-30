import { describe, expect, test } from 'vitest';
import type { Loadout } from '../src/sim/combat/arena.ts';
import { Expedition, zoneAt } from '../src/sim/combat/expedition.ts';
import type { BoostId } from '../src/sim/content/boosts.ts';
import { CRATE_CHOICES, dangerAfter, EXIT_SECONDS, FIERCER, MAP_SIZE, ZONES } from '../src/sim/content/expedition.ts';
import { carriedWeight, FOUND_FROM, rollFound, zoneOf } from '../src/sim/content/loot.ts';
import { LEGENDARIES, MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import { createRandom } from '../src/sim/random.ts';
import { explore } from './explorer.ts';

const STILL = { moveX: 0, moveY: 0 };
const LOADOUT: Loadout = {
  gun: STARTERS.find((s) => s.name === 'Cooled loop')!.build,
  shield: STARTER_SHIELDS.find((s) => s.name === 'Layered shield')!.build,
};
const setOut = (seed = 1, wanted: ModuleId | null = null) => new Expedition(LOADOUT, MODULES, SUITS.mid, 1000, wanted, seed);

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
    const all = FOUND_FROM.flat();
    expect(new Set(all).size).toBe(all.length);
    const missing = Object.keys(MODULES).filter((id) => !all.includes(id as ModuleId));
    expect(missing.sort()).toEqual(['conduit', 'conduit-left', 'conduit-right', ...LEGENDARIES].sort());
  });

  test('gets better in deeper zones', () => {
    const random = createRandom(1);
    const rolls = ZONES.map((_, zone) => Array.from({ length: 4000 }, () => rollFound(zone, null, random)));
    rolls.forEach((found, zone) => {
      expect(Math.max(...found.map((f) => zoneOf(f.module)))).toBe(zone);
    });
    const share = (zone: number, tier: string) => rolls[zone].filter((f) => f.tier === tier).length / 4000;
    expect(share(0, 'common')).toBe(1);
    expect(share(1, 'epic')).toBe(0);
    expect(share(2, 'rare')).toBeGreaterThan(share(1, 'rare'));
    expect(share(2, 'epic')).toBeGreaterThan(0.025);
  });

  test('has more of what you look for, but only where it can be found', () => {
    const count = (zone: number, wanted: ModuleId | null) => {
      const random = createRandom(2);
      return Array.from({ length: 2000 }, () => rollFound(zone, wanted, random)).filter((f) => f.module === 'igniter').length;
    };
    expect(count(1, 'igniter')).toBeGreaterThan(count(1, null) * 4);
    expect(count(0, 'igniter')).toBe(0);
  });
});

describe('expedition', () => {
  test('has crates and an exit in every zone, all within reach', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const run = setOut(seed);
      ZONES.forEach((zone, z) => {
        expect(run.crates.filter((c) => zoneAt(c.y) === z)).toHaveLength(zone.crates);
        expect(run.exits.filter((e) => zoneAt(e.y) === z)).toHaveLength(1);
      });
      const spots = [...run.crates, ...run.exits];
      for (const a of spots) {
        expect(a.x).toBeGreaterThan(100);
        expect(a.x).toBeLessThan(MAP_SIZE.width - 100);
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
      return Array.from({ length: 4000 }, () => rollFound(2, null, random, danger)).filter((f) => f.tier !== 'common').length;
    };
    expect(better(1.6)).toBeGreaterThan(better(1) * 1.3);
  });

  test('enemies hit harder as it gets more dangerous, but by less than they toughen', () => {
    /** What one touch does this long into a run, without a shield. */
    const touchAfter = (minutes: number) => {
      const run = new Expedition({ gun: LOADOUT.gun }, MODULES, SUITS.mid, 1000, null, 1);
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
