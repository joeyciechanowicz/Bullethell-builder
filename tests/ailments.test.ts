import { describe, expect, test } from 'vitest';
import type { Commands } from '../src/sim/combat/arena.ts';
import { Ailments } from '../src/sim/combat/ailments.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { type Ailment, AILMENT_KINDS, AILMENTS, BREATHER, DIZZY_TURN, ON_FIRE, SLOWED, STUN_PROOF } from '../src/sim/content/ailments.ts';
import { BOSS_KINDS, BOSSES } from '../src/sim/content/bosses.ts';
import { BELT, CART, CHANNEL, CRATE_REACH, EXIT_REACH, FALLS, ICE, PULSE, VENT } from '../src/sim/content/expedition.ts';
import { LEVEL_IDS, type LevelId, LEVELS } from '../src/sim/content/levels.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { PLAYER_RADIUS, SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import type { Build } from '../src/sim/pipeline/types.ts';

const STILL: Commands = { moveX: 0, moveY: 0 };
const RIGHT: Commands = { moveX: 1, moveY: 0 };
const NO_GUN: Build = { width: 1, height: 1, placements: [] };
const GUN = STARTERS.find((s) => s.name === 'Simple repeater')!.build;
/** The best there is, which used to stop every hazard. */
const SHIELD: Build = (({ build }) => ({ ...build, placements: build.placements.map((p) => ({ ...p, grade: 14 })) }))(STARTER_SHIELDS.find((s) => s.name === 'Layered shield')!);
/** The heaviest build there can be. */
const SLOWEST = 95;

const setOut = (level: LevelId, gun = NO_GUN, seed = 1) => new Expedition({ gun, shield: SHIELD }, MODULES, SUITS.late, 1000, { level, seed });
/** One step with nobody else around. */
const alone = (run: Expedition, commands = STILL) => {
  run.enemies = [];
  run.enemyShots = [];
  return run.step(commands);
};

describe('hazards', () => {
  /** Where not to stand on each level that has such a place. */
  const WORST: Partial<Record<LevelId, { at(run: Expedition): { x: number; y: number }; ailment: Ailment; within: number }>> = {
    ash: { at: ({ vents }) => vents[0], ailment: 'burn', within: 20 },
    pipes: { at: ({ size }) => ({ x: size.width / 2, y: size.height - 2000 }), ailment: 'strip', within: 45 },
    forge: { at: ({ channels }) => ({ x: 600, y: channels[0].y }), ailment: 'burn', within: 15 },
    yard: { at: ({ size }) => ({ x: size.width / 2, y: size.height - 2000 }), ailment: 'jam', within: 40 },
    belts: { at: ({ size, belts: [{ way, y }] }) => ({ x: way > 0 ? size.width - BELT.press : BELT.press, y }), ailment: 'stun', within: 15 },
    press: { at: ({ size }) => ({ x: size.width / 2, y: size.height - 2000 }), ailment: 'stun', within: 30 },
    ice: { at: ({ size }) => ({ x: size.width / 2, y: size.height - 2000 }), ailment: 'slow', within: 40 },
    dark: { at: ({ size }) => ({ x: size.width / 2, y: size.height - 2000 }), ailment: 'blind', within: 40 },
    heart: { at: ({ size }) => ({ x: size.width / 2, y: size.height - 2000 }), ailment: 'dizzy', within: 45 },
  };

  test('are on every level after the Rim', () => {
    expect(LEVEL_IDS.filter((id) => !WORST[id]).map((id) => LEVELS[id].cluster)).toEqual(['swarms', 'swarms', 'swarms']);
  });

  test.each(Object.entries(WORST))('standing still on %s is death, whatever your shield', (level, { at, ailment, within }) => {
    const run = setOut(level as LevelId);
    // Clear of anywhere you can wait in peace.
    run.crates.length = 0;
    for (const exit of run.exits) exit.x = -5000;
    const spot = { ...at(run) };
    const seen = new Set<Ailment>();
    let seconds = 0;
    while (run.outcome === 'out there' && seconds < 120) {
      Object.assign(run.player, { x: spot.x, y: spot.y });
      for (const blow of alone(run).blows) if (blow.ailment) seen.add(blow.ailment);
      seconds += 1 / TICKS_PER_SECOND;
    }
    expect(run.outcome).toBe('lost');
    expect(seconds).toBeLessThan(within);
    expect(seen).toEqual(new Set([ailment]));
  });

  test('teach you what the boss of their level does', () => {
    for (const [level, { ailment }] of Object.entries(WORST)) {
      const { attacks } = BOSSES[LEVELS[level as LevelId].boss];
      expect(attacks.map(({ strike }) => ('ailment' in strike ? strike.ailment : null)), level).toContain(ailment);
    }
  });

  test('take the same share of your health everywhere, and never all of it at once', () => {
    const blows = [VENT.blow, CHANNEL.blow, BELT.blow, CART.blow, PULSE.blow, ...Object.values(FALLS).map((f) => f.blow)];
    for (const { damage } of blows) {
      expect(damage).toBeGreaterThan(10);
      expect(damage).toBeLessThan(50);
    }
  });

  test('a train and whatever comes down meet whoever walks on without looking, but not whoever turns', () => {
    const walk = (level: LevelId, turns: boolean) => {
      let hits = 0;
      for (const seed of [1, 2, 3, 4, 5]) {
        const run = setOut(level, NO_GUN, seed);
        run.crates.length = run.snow.length = run.wrecks.length = 0;
        for (const exit of run.exits) exit.x = -5000;
        Object.assign(run.player, { x: 250, y: run.size.height - 2000 });
        run.speed = SLOWEST;
        let since = 0;
        for (let i = 0; i < 8.9 * TICKS_PER_SECOND; i++) {
          const warned = run.carts.length > 0 || run.marks.length > 0;
          since = warned ? since + 1 : 0;
          const [cart] = run.carts;
          // Away from the line of the train, or back from where both marks are.
          const aside = cart && (run.player.y - cart.y) * Math.cos(cart.angle) - (run.player.x - cart.x) * Math.sin(cart.angle) < 0 ? -1 : 1;
          const away = cart ? { moveX: -Math.sin(cart.angle) * aside, moveY: Math.cos(cart.angle) * aside } : { moveX: 0, moveY: 1 };
          // A third of a second to react.
          if (alone(run, turns && since > TICKS_PER_SECOND / 3 ? away : RIGHT).blows.length > 0) {
            hits++;
            break;
          }
        }
      }
      return hits;
    };
    expect(walk('press', false)).toBe(5);
    expect(walk('press', true)).toBe(0);
    expect(walk('yard', false)).toBe(5);
    expect(walk('yard', true)).toBeLessThanOrEqual(1);
  });

  test('nothing comes down where you have to wait', () => {
    for (const level of ['pipes', 'yard', 'ice', 'dark'] as const) {
      const run = setOut(level);
      for (const exit of run.exits) {
        // Just too far off to be leaving.
        for (let i = 0; i < 20 * TICKS_PER_SECOND; i++) {
          Object.assign(run.player, { x: exit.x, y: exit.y + EXIT_REACH + 5 });
          run.health = 100;
          alone(run);
          for (const m of run.marks) {
            expect(Math.hypot(m.x - exit.x, m.y - exit.y)).toBeGreaterThanOrEqual(EXIT_REACH + m.radius);
            for (const c of run.crates) if (!c.open) expect(Math.hypot(m.x - c.x, m.y - c.y)).toBeGreaterThanOrEqual(CRATE_REACH + m.radius);
          }
        }
      }
    }
  });

  test('the heaviest build has time to get clear of all of them', () => {
    for (const { radius, fuse } of [VENT, ...Object.values(FALLS)]) expect(SLOWEST * fuse).toBeGreaterThan(radius);
    // The gap in a wave, from standing still.
    expect((SLOWEST * (PULSE.from - 30)) / PULSE.speed).toBeGreaterThan(PULSE.aside.furthest - PULSE.gap / 2 + PLAYER_RADIUS);
    expect(PULSE.aside.nearest).toBeGreaterThan(PULSE.gap / 2);
    // From a standstill on ice.
    const { radius, fuse } = FALLS.icicles;
    expect(SLOWEST * ICE.speed * (fuse - (1 - Math.exp(-ICE.grip * fuse)) / ICE.grip)).toBeGreaterThan(radius + 15);
  });

  test('a vent goes off as you step on it, and flings you off it', () => {
    const run = setOut('ash');
    const [vent] = run.vents;
    run.vents.length = 1;
    vent.left = 2.5;
    Object.assign(run.player, { x: vent.x + 20, y: vent.y });
    alone(run);
    expect(run.marks).toHaveLength(1);
    while (run.marks.length > 0) alone(run);
    for (let i = 0; i < TICKS_PER_SECOND; i++) alone(run);
    expect(run.player.x - vent.x).toBeGreaterThan(VENT.radius);
    expect(run.player.y).toBeCloseTo(vent.y, 0);
  });
});

describe('ailments', () => {
  /** Somewhere open, with this one just begun. */
  const suffering = (kind: Ailment | null, level: LevelId = 'plain', gun = NO_GUN) => {
    const run = setOut(level, gun);
    run.crates.length = 0;
    if (kind) run.ailments.add(kind);
    return run;
  };
  const walked = (kind: Ailment | null, seconds = 0.5) => {
    const run = suffering(kind);
    const { x, y } = run.player;
    for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) alone(run, RIGHT);
    return { x: run.player.x - x, y: run.player.y - y };
  };
  const shots = (kind: Ailment | null) => {
    const run = suffering(null, 'plain', GUN);
    while (run.enemies.length === 0) run.step(STILL);
    if (kind) run.ailments.add(kind);
    const [enemy] = run.enemies;
    let fired = 0;
    for (let i = 0; i < 0.8 * TICKS_PER_SECOND; i++) {
      Object.assign(enemy, { x: run.player.x + 150, y: run.player.y, health: 1e6, wait: 9 });
      run.enemies = [enemy];
      if (run.step(STILL).fired) fired++;
    }
    return fired;
  };

  test.each(AILMENT_KINDS)('%s wears off', (kind) => {
    const run = suffering(kind);
    expect(run.ailments.list).toEqual([kind]);
    for (let i = 0; i < AILMENTS[kind].seconds * TICKS_PER_SECOND + 2; i++) alone(run);
    expect(run.ailments.list).toEqual([]);
    expect(run.ailments.share(kind)).toBe(0);
  });

  test('a stun stops your feet and your gun', () => {
    expect(walked('stun')).toEqual({ x: 0, y: 0 });
    expect(shots(null)).toBeGreaterThan(1);
    expect(shots('stun')).toBe(0);
  });

  test('a jam only stops the gun', () => {
    expect(shots('jam')).toBe(0);
    expect(walked('jam')).toEqual(walked(null));
  });

  test('being frozen slows you down', () => {
    expect(walked('slow').x / walked(null).x).toBeCloseTo(SLOWED);
  });

  test('being dizzy turns where you walk, and wears off bit by bit', () => {
    expect(walked('dizzy', 0.3).x).toBeLessThan(0);
    const run = suffering('dizzy');
    expect(Math.abs(run.ailments.astray)).toBeCloseTo(DIZZY_TURN);
    const first = Math.sign(run.ailments.astray);
    for (let i = 0; i < AILMENTS.dizzy.seconds * TICKS_PER_SECOND * 0.75; i++) alone(run);
    expect(Math.abs(run.ailments.astray)).toBeLessThan(DIZZY_TURN * 0.3);
    for (let i = 0; i < TICKS_PER_SECOND; i++) alone(run);
    // The other way next time.
    run.ailments.add('dizzy');
    expect(Math.sign(run.ailments.astray)).toBe(-first);
  });

  test('fire goes on burning you, through any shield', () => {
    const run = suffering('burn');
    for (let i = 0; i < AILMENTS.burn.seconds * TICKS_PER_SECOND + 5; i++) alone(run);
    expect(100 - run.health).toBeCloseTo(ON_FIRE * AILMENTS.burn.seconds, 0);
  });

  test('without its shield, a ship takes every shot in full', () => {
    const hit = (kind: Ailment | null) => {
      const run = suffering(kind);
      alone(run);
      run.enemyShots = [{ x: run.player.x, y: run.player.y, vx: 0, vy: 0, damage: 9, secondsLeft: 1 }];
      run.enemies = [];
      const before = run.shield.room;
      return { hurt: run.step(STILL).hurt, room: before };
    };
    expect(hit(null)).toEqual({ hurt: 0, room: 1 });
    expect(hit('strip')).toEqual({ hurt: 9, room: 0 });
  });

  test('being blind leaves the gun nobody to aim at but those beside you', () => {
    const run = suffering(null, 'dark', GUN);
    while (run.enemies.length === 0) run.step(STILL);
    const [enemy] = run.enemies;
    const look = () => {
      Object.assign(enemy, { x: run.player.x + 180, y: run.player.y, wait: 9, seen: 0, burning: 0, health: 1e6 });
      run.enemies = [enemy];
      run.projectiles.count = 0;
      run.step(STILL);
      return run.target;
    };
    expect(look()).toBe(enemy);
    run.ailments.add('blind');
    expect(look()).toBeNull();
  });

  test('only comes where it is dark', () => {
    for (const id of LEVEL_IDS) {
      const { falls, boss, dark } = LEVELS[id];
      const all = [falls && FALLS[falls].blow.ailment, ...BOSSES[boss].attacks.map(({ strike }) => ('ailment' in strike ? strike.ailment : undefined))];
      expect(all.includes('blind'), id).toBe(dark === true);
    }
  });

  test('nobody can be stunned over and over', () => {
    const ailments = new Ailments();
    expect(ailments.add('stun')).toBe(true);
    let free = 0;
    while (!ailments.add('stun')) {
      if (ailments.canMove) free++;
      ailments.step();
    }
    expect(free / TICKS_PER_SECOND).toBeGreaterThan(STUN_PROOF - 0.1);
  });

  test('two blows at once are no worse than one, and none lands while you are stunned', () => {
    const blown = (count: number, ailment: Ailment) => {
      const run = suffering(null);
      const { x, y } = run.player;
      for (let i = 0; i < count; i++) run.marks.push({ x, y, radius: 60, fuse: 1, left: 0.01 + i * 0.3, damage: 20, ailment });
      let blows = 0;
      for (let i = 0; i < 1.2 * TICKS_PER_SECOND; i++) blows += alone(run).blows.length;
      return blows;
    };
    expect(BREATHER).toBeGreaterThan(0.3);
    expect(blown(2, 'slow')).toBe(1);
    expect(blown(3, 'slow')).toBe(2);
    expect(blown(4, 'stun')).toBe(1);
  });
});

describe('bosses', () => {
  const blows = BOSS_KINDS.flatMap((kind) => BOSSES[kind].attacks.flatMap(({ strike }) => ('ailment' in strike ? [{ kind, strike }] : [])));

  test('each has something that no shield stops', () => {
    expect(new Set(blows.map((b) => b.kind))).toEqual(new Set(BOSS_KINDS));
  });

  test('between them they do everything there is', () => {
    expect(new Set(blows.map((b) => b.strike.ailment))).toEqual(new Set(AILMENT_KINDS));
  });

  test('being frozen leaves time to get off the next mark', () => {
    for (const { kind, strike } of blows) {
      if (strike.ailment !== 'slow' || !('fuse' in strike)) continue;
      const ice = LEVELS[LEVEL_IDS.find((id) => LEVELS[id].boss === kind)!].ice;
      const speed = SLOWEST * SLOWED * (ice ? ICE.speed : 1);
      const lost = ice ? (1 - Math.exp(-ICE.grip * strike.fuse)) / ICE.grip : 0;
      expect(speed * (strike.fuse - lost), kind).toBeGreaterThan(strike.radius);
    }
  });

  test('running into one hurts and throws you off it', () => {
    const run = new Expedition({ gun: NO_GUN, shield: SHIELD }, MODULES, SUITS.late, 1000, { level: 'press', rehearse: true });
    Object.assign(run.player, { x: run.size.width / 2, y: 700 });
    run.step(STILL);
    const { body } = run.boss!;
    Object.assign(run.player, { x: body.x, y: body.y + body.radius + PLAYER_RADIUS + 1 });
    run.enemies = [body];
    const step = run.step(STILL);
    expect(step.blows).toHaveLength(1);
    expect(step.hurt).toBeGreaterThan(15);
    for (let i = 0; i < 20; i++) run.step(STILL);
    expect(run.player.y - body.y).toBeGreaterThan(body.radius + 60);
  });
});
