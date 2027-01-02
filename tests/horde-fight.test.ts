import { describe, expect, it } from 'vitest';
import { ARENA_SIZE, type Commands } from '../src/sim/combat/arena.ts';
import { HordeFight } from '../src/sim/combat/horde-fight.ts';
import { ENEMIES, HORDE_LIMITS, HORDES, type HordeSetup, PLAYER_HEALTH } from '../src/sim/content/enemies.ts';
import { type ModuleId, MODULES } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { PLAYER_RADIUS, SUITS } from '../src/sim/content/tuning.ts';
import { layoutWarnings } from '../src/sim/pipeline/grid.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { layout, shotWith, TEST_SUIT } from './helpers.ts';
import { bot, fight } from './horde-bot.ts';

const idle: Commands = { moveX: 0, moveY: 0 };
const horde = (over: Partial<HordeSetup>): HordeSetup => ({ swarmer: 0, shooter: 0, brute: 0, toughness: 1, ...over });
/** For watching enemies without the gun joining in. */
const unarmed: Build = { width: 6, height: 6, placements: [] };
const start = (setup: HordeSetup, build: Build = unarmed, seed = 1) =>
  new HordeFight({ gun: build }, MODULES, TEST_SUIT, 3000, setup, seed);
const everyone = HORDES[0].setup;

/** The cooled loop with either barrel, so only the barrel differs. */
const loop = (barrel: 'scatter-muzzle' | 'long-barrel') => {
  const gun = STARTERS[3].build;
  const placements = gun.placements.map((p) => (p.module === 'scatter-muzzle' ? { ...p, module: barrel } : p));
  return { ...gun, width: 10, placements };
};

describe('the horde', () => {
  it('all arrives, away from the player, and stays inside the walls', () => {
    const f = start(horde({ swarmer: 60, shooter: 20, brute: 10 }));
    const seen = new Set<object>();
    let nearestArrival = Infinity;
    let nearest = Infinity;
    let outside = 0;
    for (let i = 0; i < 60 * 19; i++) {
      f.health = PLAYER_HEALTH;
      f.step(idle);
      for (const e of f.enemies) {
        const distance = Math.hypot(e.x - f.player.x, e.y - f.player.y);
        if (!seen.has(e)) nearestArrival = Math.min(nearestArrival, distance);
        seen.add(e);
        nearest = Math.min(nearest, distance - e.radius);
        if (e.x < e.radius || e.x > ARENA_SIZE.width - e.radius) outside++;
        if (e.y < e.radius || e.y > ARENA_SIZE.height - e.radius) outside++;
      }
    }
    expect(seen.size).toBe(90);
    expect(nearestArrival).toBeGreaterThan(440);
    expect(nearest).toBeGreaterThan(PLAYER_RADIUS - 1);
    expect(outside).toBe(0);
    expect(f.left).toBe(90);
  });

  it('overwhelms someone who stands still, then stops', () => {
    const f = start(everyone);
    for (let i = 0; i < 60 * 60 && f.outcome === 'fighting'; i++) f.step(idle);
    expect(f.outcome).toBe('lost');
    expect(f.health).toBe(0);
    const { seconds } = f;
    f.step(idle);
    expect(f.seconds).toBe(seconds);
  });

  it('shooters keep their distance and still hit', () => {
    const f = start(horde({ shooter: 1 }));
    let closest = Infinity;
    for (let i = 0; i < 60 * 25 && f.outcome === 'fighting'; i++) {
      f.step(idle);
      closest = Math.min(closest, Math.hypot(f.enemies[0].x - f.player.x, f.enemies[0].y - f.player.y));
    }
    expect(closest).toBeGreaterThan(ENEMIES.shooter.gun!.range * 0.7);
    expect(f.health).toBeLessThan(PLAYER_HEALTH);
  });

  it('gets tougher without hitting harder', () => {
    const [normal, tough] = [1, 3].map((toughness) => {
      const f = start(horde({ swarmer: 5, toughness }));
      for (let i = 0; i < 60 * 10; i++) f.step(idle);
      return f;
    });
    expect(tough.enemies[0].maxHealth).toBe(normal.enemies[0].maxHealth * 3);
    expect(tough.health).toBe(normal.health);
  });
});

describe('damage', () => {
  it.each(STARTERS)('$name: every point is accounted for', ({ build, suit }) => {
    const f = fight(build, SUITS[suit], everyone, 3);
    // Let shots in the air and fires finish.
    for (let i = 0; i < 60 * 30; i++) f.step(idle);
    const used = f.damageDealt + f.overkill + f.stoppedByArmour;
    expect(used).toBeGreaterThan(0);
    expect(used).toBeLessThanOrEqual(f.fired + 1e-6);
    // Only these can hurt several enemies with one shot.
    const several = build.placements.some((p) => ['rail-barrel', 'nova-ring', 'mine-layer', 'warhead', 'drill'].includes(p.module));
    if (!several) expect(f.projectiles.extra).toBe(0);
    if (f.outcome === 'won') expect(f.damageDealt).toBeCloseTo(50 * 12 + 8 * 45 + 2 * 360);
  });

  it('armour blunts scattered pellets more than one heavy shot, and burn not at all', () => {
    const lost = (build: Build) => {
      const f = fight(build, TEST_SUIT, horde({ brute: 4 }), 1);
      return f.stoppedByArmour / (f.stoppedByArmour + f.damageDealt);
    };
    expect(lost(loop('scatter-muzzle'))).toBeGreaterThan(lost(loop('long-barrel')) * 3);

    const f = start(horde({ brute: 1 }));
    f.step(idle);
    f.enemies[0].burning = 100;
    for (let i = 0; i < 60 * 40; i++) {
      f.health = PLAYER_HEALTH;
      f.step(idle);
    }
    expect(f.damageDealt).toBeCloseTo(100);
    expect(f.stoppedByArmour).toBe(0);
  });

  it('shots pass through enemies killed in the same moment', () => {
    // Four shots arrive together. Each swarmer needs one, so the rest must fly on.
    const f = start(horde({ swarmer: 2, toughness: 0.5 }));
    f.step(idle);
    f.step(idle);
    while (f.enemies.length < 2) f.step(idle);
    Object.assign(f.enemies[0], { x: f.player.x + 60, y: f.player.y });
    Object.assign(f.enemies[1], { x: f.player.x + 90, y: f.player.y });
    for (let i = 0; i < 4; i++) {
      f.projectiles.fire(
        shotWith({ damage: 6 }),
        f.player.x, f.player.y, 0, () => 0.5,
      );
    }
    for (let i = 0; i < 12; i++) f.step(idle);
    expect(f.kills).toBe(2);
  });
});

it('the same fight always plays out the same way', () => {
  const play = () => fight(STARTERS[2].build, SUITS.early, everyone, 9);
  const [a, b] = [play(), play()];
  expect([a.seconds, a.health, a.damageDealt]).toEqual([b.seconds, b.health, b.damageDealt]);
  expect(fight(STARTERS[2].build, SUITS.early, everyone, 10).seconds).not.toBe(a.seconds);
});

it('the first gun can clear the first horde', () => {
  const [{ build, suit }] = STARTERS;
  for (const seed of [1, 2, 3]) expect(fight(build, SUITS[suit], everyone, seed).outcome).toBe('won');
});

describe('different builds suit different hordes', () => {
  // Average over several fights, counting a loss as the longest time.
  const time = (build: Build, name: string) => {
    const { setup } = HORDES.find((h) => h.name === name)!;
    const times = [1, 2, 3, 4].map((seed) => {
      const f = fight(build, SUITS.mid, setup, seed);
      return f.outcome === 'won' ? f.seconds : 150;
    });
    return times.reduce((a, b) => a + b) / times.length;
  };

  /** A light gun, moved down to leave room for the longer barrel. */
  const burner = (barrel: 'scatter-muzzle' | 'long-barrel'): Build => {
    const gun = STARTERS[2].build;
    const placements = gun.placements.map((p) =>
      p.module === 'scatter-muzzle' ? { ...p, module: barrel, y: barrel === 'long-barrel' ? 1 : 3 } : { ...p, y: p.y + 3 },
    );
    return { ...gun, height: 9, placements };
  };

  it('shooters outrange light guns with a scatter muzzle, but not a long barrel', { timeout: 20_000 }, () => {
    expect(layoutWarnings(burner('long-barrel'), MODULES)).toEqual([]);
    expect(time(burner('long-barrel'), 'Firing line')).toBeLessThan(time(burner('scatter-muzzle'), 'Firing line') * 0.5);
  });

  it.each([
    ['Mine runner', 'Brutes'],
    ['Frost nova', 'Swarm'],
  ])('%s suits %s, but not shooters', { timeout: 20_000 }, (name, suited) => {
    const { build } = STARTERS.find((s) => s.name === name)!;
    expect(time(build, suited)).toBeLessThan(60);
    expect(time(build, 'Firing line')).toBe(150);
  });

  it('one heavy slug suits brutes, and many light ones suit swarms', { timeout: 20_000 }, () => {
    const [hammer, twin] = ['Hammer', 'Twin charge'].map((name) => STARTERS.find((s) => s.name === name)!.build);
    expect(time(hammer, 'Brutes')).toBeLessThan(time(twin, 'Brutes') * 0.7);
    expect(time(twin, 'Swarm')).toBeLessThan(time(hammer, 'Swarm') * 0.7);
  });

  it('a warhead clears swarms faster, but brutes slower', { timeout: 20_000 }, () => {
    const gun = (module: ModuleId) =>
      layout([
        ['feeder', 0, 11], ['generator', 0, 9], ['accelerator', 0, 7], [module, 0, 6], ['long-barrel', 0, 3],
        ['radiator', 2, 9], ['radiator', 2, 6], ['radiator', 2, 4],
      ], 9, 13);
    expect(time(gun('warhead'), 'Swarm')).toBeLessThan(time(gun('conduit'), 'Swarm') * 0.85);
    expect(time(gun('warhead'), 'Brutes')).toBeGreaterThan(time(gun('conduit'), 'Brutes') * 1.1);
  });

  it('a chiller keeps tough swarms off a nova', () => {
    const { build } = STARTERS.find((s) => s.name === 'Frost nova')!;
    const warm = { ...build, placements: build.placements.map((p) => (p.module === 'chiller' ? { ...p, module: 'conduit' } : p)) };
    const tough = { ...HORDES.find((h) => h.name === 'Swarm')!.setup, toughness: 3 };
    for (const seed of [1, 2, 3]) {
      expect(fight(build, SUITS.mid, tough, seed).outcome).toBe('won');
      expect(fight(warm, SUITS.mid, tough, seed).outcome).toBe('lost');
    }
  });

  it.each([
    ['Swarm', 'scatter-muzzle', 'long-barrel'],
    ['Brutes', 'long-barrel', 'scatter-muzzle'],
  ] as const)('%s: %s beats %s', { timeout: 20_000 }, (name, better, worse) => {
    expect(time(loop(better), name)).toBeLessThan(time(loop(worse), name) * 0.85);
  });
});

it('the largest horde phones allow stays within its limits', () => {
  const f = start({ ...HORDE_LIMITS, toughness: 1 }, loop('scatter-muzzle'));
  let mostShots = 0;
  for (let i = 0; i < 60 * 20; i++) {
    f.health = PLAYER_HEALTH;
    f.step(bot(f, 220));
    mostShots = Math.max(mostShots, f.enemyShots.length);
  }
  expect(f.enemies.every((e) => Number.isFinite(e.x + e.y + e.health))).toBe(true);
  expect(f.enemies.length).toBeLessThanOrEqual(500);
  // As many as the view can draw.
  expect(mostShots).toBeLessThanOrEqual(300);
});
