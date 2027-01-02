import { describe, expect, test } from 'vitest';
import { benchTest } from '../src/sim/bench.ts';
import { Effects, type Victim } from '../src/sim/combat/effects.ts';
import { FiringRange } from '../src/sim/combat/firing-range.ts';
import { HordeFight } from '../src/sim/combat/horde-fight.ts';
import { type Hit, Projectiles } from '../src/sim/combat/projectiles.ts';
import { EFFECT, type Trick } from '../src/sim/content/effects.ts';
import { LEVEL_IDS, LEVELS } from '../src/sim/content/levels.ts';
import { MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { BEST_GRADE, GAIN_PER_STAR, SUITS, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import { carries, plainPacket, sum } from '../src/sim/pipeline/packet.ts';
import type { Build, ModuleDef, Packet, Shot } from '../src/sim/pipeline/types.ts';
import { layout, loopGun, RIGHT, run, shotWith } from './helpers.ts';

const STILL = { moveX: 0, moveY: 0 };
const NEEDY = (Object.keys(MODULES) as ModuleId[]).filter((id) => (MODULES[id] as ModuleDef).needs);

/** Enough of every element for anything. */
const LADEN: Packet = { ...plainPacket(20), burn: 5, blast: 5, chill: 5, arc: 5 };

/** One line of modules from a feeder to a barrel. */
function line(...modules: ModuleId[]): Build {
  let y = 20;
  const entries: Parameters<typeof layout>[0] = [['feeder', 5, y]];
  for (const module of modules) {
    y -= Math.max(...MODULES[module].cells.map((c) => c.y)) + 1;
    entries.push([module, 5, y]);
  }
  return layout(entries, 12, 22);
}

describe('modules that need something', () => {
  const shotOf = (...modules: ModuleId[]): Shot => run(line(...modules, 'scatter-muzzle'), 600, 600).shots.at(-1)!;

  test('there is one for every pair of elements, and two that need only one', () => {
    const needs = NEEDY.map((id) => [...(MODULES[id] as ModuleDef).needs!].sort().join('+'));
    expect(needs.sort()).toEqual(['blast+cold', 'blast+fire', 'blast+shock', 'cold', 'cold+fire', 'cold+shock', 'fire', 'fire+shock']);
  });

  test('do nothing to a packet that lacks any of it, whichever that is', () => {
    const amount = { fire: 'burn', cold: 'chill', blast: 'blast', shock: 'arc' } as const;
    for (const id of NEEDY) {
      for (const element of (MODULES[id] as ModuleDef).needs!) expect(carries({ ...LADEN, [amount[element]]: 0 }, element)).toBe(false);
      const { useless } = benchTest(line(id, 'scatter-muzzle'), MODULES, SUITS.late);
      expect(useless, id).toHaveLength(1);
    }
  });

  test('come after what they need, and not before', () => {
    expect(shotOf('chiller', 'arc-coil', 'superconductor').tricks).toEqual({ superconductor: 1 });
    expect(shotOf('chiller', 'superconductor', 'arc-coil').tricks).toBeUndefined();
    expect(shotOf('superconductor', 'chiller', 'arc-coil').tricks).toBeUndefined();
  });

  test('plasma waits for the igniter to have some heat to take', () => {
    const cold = plainPacket(20);
    expect(carries({ ...cold, arc: 5 }, 'fire')).toBe(false);
    const hot = STARTERS.find((s) => s.name === 'Plasma coil')!;
    const { shots } = run(hot.build, 600, 600);
    expect(shots.at(-1)!.tricks).toEqual({ plasma: 1 });
    expect(benchTest(hot.build, MODULES, SUITS.mid).useless).toEqual([]);
  });

  test('work on what a compressor fuses out of two lines', () => {
    const fused = sum([{ ...plainPacket(10), burn: 4 }, { ...plainPacket(10), arc: 3 }]);
    expect(carries(fused, 'fire') && carries(fused, 'shock')).toBe(true);
    expect(sum([{ ...plainPacket(1), tricks: { plasma: 1 } }, { ...plainPacket(1), tricks: { plasma: 1.3, storm: 1 } }]).tricks).toEqual({ plasma: 1.3, storm: 1 });
  });

  test('are no better for a second one, or for going around a loop', () => {
    expect(shotOf('chiller', 'brittle', 'brittle', 'brittle').tricks).toEqual({ brittle: 1 });
    const loop = loopGun(60);
    loop.placements = loop.placements.map((p) => (p.x === 6 && p.y === 1 ? { ...p, module: 'chiller' } : p.x === 6 && p.y === 2 ? { ...p, module: 'brittle' } : p));
    expect(run(loop, 1200, 1200).shots.at(-1)!.tricks).toEqual({ brittle: 1 });
  });

  test('get stronger with upgrades, and twice as strong at epic', () => {
    const build = line('chiller', 'brittle', 'scatter-muzzle');
    build.placements[2].grade = 14;
    expect(run(build, 300, 300).shots.at(-1)!.tricks!.brittle).toBeCloseTo(2 * (1 + BEST_GRADE * GAIN_PER_STAR));
  });

  test('can each be found on a level, after what they need', () => {
    const at = (id: ModuleId) => LEVEL_IDS.findIndex((level) => LEVELS[level].stretches[0].modules.includes(id));
    const from = { fire: 'igniter', cold: 'chiller', blast: 'warhead', shock: 'arc-coil' } as const;
    for (const id of NEEDY) for (const element of (MODULES[id] as ModuleDef).needs!) {
      expect(at(id), id).toBeGreaterThanOrEqual(at(from[element]));
      expect(at(from[element]), element).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('an arc coil', () => {
  const coil = (p: Packet) => MODULES['arc-coil'].process!(p, { efficiency: 1, temperature: 0.5, sinceLast: 1, input: 0, config: {}, bonus: 1, held: [], stats: MODULES['arc-coil'].stats!, shield: false }).outputs![0]!;

  test('turns part of the damage into lightning, adding none', () => {
    const once = coil(plainPacket(20));
    expect(once).toMatchObject({ momentum: 20, arc: 6 });
    expect(coil(once).arc).toBeCloseTo(6 + 14 * 0.3);
    // What is blast already stays that way.
    expect(coil({ ...plainPacket(20), blast: 10 }).arc).toBeCloseTo(3);
  });
});

interface Dummy extends Victim {
  hits: number;
  wounds: number;
}

/** Effects among a few dummies, with no gun and no armour. */
function scene(...spots: [x: number, over?: Partial<Dummy>][]) {
  const all: Dummy[] = spots.map(([x, over]) => ({ x, y: 0, radius: 10, burning: 0, chilled: 0, wild: 0, hits: 0, wounds: 0, ...over }));
  const effects = new Effects<Dummy>({
    near: ({ x, y }, reach, most) =>
      all.filter((d) => !d.gone && Math.hypot(d.x - x, d.y - y) - d.radius <= reach).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)).slice(0, most),
    hit: (d, damage) => (d.hits += damage),
    wound: (d, damage) => (d.wounds += damage),
  });
  const strike = (over: Partial<Hit<Dummy>> = {}) => effects.strike({ target: all[0], x: all[0].x, y: 0, damage: 10, arc: 0, burn: 0, chill: 0, explosion: false, ...over });
  const blast = (over: Partial<Parameters<typeof effects.settle>[0][number]> = {}) => effects.settle([{ x: 0, y: 0, radius: 55, damage: 10, burn: 0, chill: 0, fire: 0, ...over }]);
  return { all, effects, strike, blast };
}
const tricks = (...names: Trick[]) => Object.fromEntries(names.map((n) => [n, 1]));

describe('what effects do', () => {
  test('lightning goes through armour, and jumps to the two nearest', () => {
    const { all, effects, strike } = scene([0], [50], [100], [115], [900]);
    strike({ arc: 4 });
    expect(all.map((d) => d.hits)).toEqual([6, 0, 0, 0, 0]);
    expect(all.map((d) => d.wounds)).toEqual([4, 4, 4, 0, 0]);
    expect(effects.arcs).toHaveLength(2);
    expect(effects.extra).toBe(8);
  });

  test('plasma sets fire to whoever lightning jumps to', () => {
    const { all, strike } = scene([0], [50]);
    strike({ arc: 4, tricks: tricks('plasma') });
    expect(all[1].burning).toBeCloseTo(4 * EFFECT.plasma);
  });

  test('a superconductor goes on for as long as they are slowed', () => {
    const crowd = (chilled: number) => {
      const s = scene(...Array.from({ length: 12 }, (_, i): [number, Partial<Dummy>] => [i * 100, { chilled }]));
      s.strike({ arc: 4, tricks: tricks('superconductor') });
      return s;
    };
    expect(crowd(0).effects.arcs).toHaveLength(1);
    const { all, effects } = crowd(3);
    expect(effects.arcs).toHaveLength(1 + EFFECT.superJumps);
    // Nobody is struck twice.
    for (const d of all) expect(d.wounds).toBeLessThanOrEqual(4);
    expect(all[1].chilled).toBe(3 + EFFECT.superChill);
  });

  test('thermal shock deals all of the burn at once, and more, but only to the slowed', () => {
    const { all, strike } = scene([0, { burning: 20 }]);
    strike({ tricks: tricks('thermal') });
    expect(all[0]).toMatchObject({ burning: 20, wounds: 0 });
    all[0].chilled = 3;
    strike({ tricks: tricks('thermal'), burn: 10 });
    expect(all[0].burning).toBe(0);
    expect(all[0].wounds).toBeCloseTo(30 * (1 + EFFECT.thermal));
  });

  test('brittle and shatter hurt the slowed more, shatter only in explosions', () => {
    const dealt = (chilled: number, trick: Trick, explosion: boolean) => {
      const { all, strike } = scene([0, { chilled }]);
      strike({ tricks: tricks(trick), explosion });
      return all[0].hits;
    };
    expect(dealt(3, 'brittle', false)).toBeCloseTo(10 * (1 + EFFECT.brittle));
    expect(dealt(0, 'brittle', false)).toBe(10);
    expect(dealt(3, 'shatter', true)).toBeCloseTo(20);
    expect(dealt(3, 'shatter', false)).toBe(10);
    expect(dealt(0, 'shatter', true)).toBe(10);
  });

  test('a storm throws lightning out of explosions, which can be plasma as well', () => {
    const { all, blast } = scene([40], [80], [120], [160]);
    blast({ tricks: tricks('storm', 'plasma') });
    expect(all.map((d) => d.wounds)).toEqual([5, 5, 5, 0].map((n) => (n * EFFECT.storm) / 0.5));
    expect(all[0].burning).toBeGreaterThan(0);
  });

  test('napalm burns whoever stays in it, for as much as the shot carried, and then goes out', () => {
    const { all, effects, blast } = scene([20], [400]);
    blast({ fire: 10, tricks: tricks('napalm') });
    for (let i = 0; i < 20 * TICKS_PER_SECOND && effects.pools.length > 0; i++) effects.settle([]);
    expect(effects.pools).toEqual([]);
    expect(all[0].burning).toBeGreaterThan(10 * EFFECT.napalm * 0.95);
    expect(all[0].burning).toBeLessThanOrEqual(10 * EFFECT.napalm);
    expect(all[1].burning).toBe(0);
    // Without fire in the shot, there is nothing to leave.
    blast({ tricks: tricks('napalm') });
    expect(effects.pools).toEqual([]);
    // Many in one place feed the same pool.
    for (let i = 0; i < 100; i++) blast({ x: i * 200, fire: 10, tricks: tricks('napalm') });
    expect(effects.pools.length).toBeLessThanOrEqual(24);
  });

  test('wildfire spreads from the dead to three others, who pass it on', () => {
    const { all, effects, strike } = scene([0], [30], [60], [90], [110]);
    strike({ tricks: tricks('wildfire') });
    expect(all[0].wild).toBe(0);
    strike({ burn: 1, tricks: tricks('wildfire') });
    expect(all[0].wild).toBe(1);
    all[0].gone = true;
    effects.spread(all[0], 100);
    expect(all.map((d) => Math.round(d.burning))).toEqual([1, 35, 35, 35, 0]);
    expect(all[1].wild).toBe(1);
  });

  test('wildfire never gives everyone enough to die of, however strong it is', () => {
    const { all, effects } = scene([0, { wild: 5 }], [30]);
    effects.strength = 3;
    all[0].gone = true;
    effects.spread(all[0], 100);
    expect(all[1].burning).toBe(100 * EFFECT.wildfireMost);
  });
});

describe('effects in the air', () => {
  test('a mine and a nova carry everything they were loaded with', () => {
    const hits: Hit[] = [];
    const p = new Projectiles(10);
    const load = { arc: 3, tricks: { storm: 1 } };
    p.fire(shotWith({ ...load, mine: true }), 100, 100, 0, () => 0.5);
    p.fire(shotWith({ ...load, pulse: 100 }), 100, 100, 0, () => 0.5);
    for (let i = 0; i < 30; i++) p.step([{ x: 100, y: 100, radius: 10 }], (hit) => hits.push(hit));
    expect(hits).toHaveLength(2);
    for (const hit of hits) expect(hit).toMatchObject({ damage: 10, arc: 3, tricks: { storm: 1 }, explosion: true });
  });

  test('pellets share the lightning, and keep it when others are removed', () => {
    const p = new Projectiles(10);
    p.fire(shotWith({ arc: 5, pellets: 5, spread: 0.5, tricks: { plasma: 1 } }), 100, 100, 0, () => 0.5);
    p.fire(shotWith({ range: 0.01 }), 100, 100, 0, () => 0.5);
    for (let i = 0; i < 5; i++) p.step([], () => {});
    expect(p.count).toBe(5);
    expect(Array.from(p.arc.slice(0, 5))).toEqual([1, 1, 1, 1, 1]);
    expect(p.tricks.slice(0, 5)).toEqual(Array(5).fill({ plasma: 1 }));
  });
});

describe('in every place there is to shoot', () => {
  const STARS = ['Plasma coil', 'Firebomber', 'Cold snap', 'Plasma loop', 'Storm loop'].map((name) => STARTERS.find((s) => s.name === name)!);

  test.each(STARS)('$name makes its mix without overheating', ({ build, suit }) => {
    const { useless, overheats, jams, batteryEmptyAt } = benchTest(build, MODULES, SUITS[suit]);
    expect({ useless, overheats, jams, batteryEmptyAt }).toEqual({ useless: [], overheats: 0, jams: 0, batteryEmptyAt: null });
  });

  test.each(STARS)('$name beats a horde sooner than without its mix', ({ build }) => {
    // Its place is taken by two conduits.
    const plain = {
      ...build,
      placements: build.placements.flatMap((p) =>
        !(MODULES[p.module as ModuleId] as ModuleDef).needs
          ? [p]
          : [{ ...p, module: 'conduit' }, { ...p, id: `${p.id}b`, module: 'conduit', x: p.x + (p.rotation === RIGHT ? 1 : 0), y: p.y + (p.rotation === RIGHT ? 0 : 1) }],
      ),
    };
    const seconds = (gun: Build) =>
      [1, 2, 3].reduce((total, seed) => {
        const fight = new HordeFight({ gun }, MODULES, SUITS.late, 1000, { swarmer: 60, shooter: 0, brute: 4, toughness: 3 }, seed);
        while (fight.outcome === 'fighting' && fight.seconds < 200) {
          fight.health = 100;
          fight.step(STILL);
        }
        return total + fight.seconds;
      }, 0);
    expect(seconds(build)).toBeLessThan(seconds(plain) * 0.97);
  });

  test('dummies in the range get arcs and burning ground too', () => {
    const shoot = (name: string) => {
      const range = new FiringRange({ gun: STARTERS.find((s) => s.name === name)!.build }, MODULES, SUITS.late, 1000);
      Object.assign(range.player, { x: 1450, y: 300 });
      let arcs = 0;
      let pools = 0;
      for (let i = 0; i < 12 * TICKS_PER_SECOND; i++) {
        range.step(STILL);
        arcs += range.effects.arcs.length;
        pools = Math.max(pools, range.effects.pools.length);
      }
      return { arcs, pools };
    };
    expect(shoot('Plasma coil')).toMatchObject({ arcs: expect.any(Number), pools: 0 });
    expect(shoot('Plasma coil').arcs).toBeGreaterThan(20);
    expect(shoot('Firebomber').pools).toBeGreaterThan(0);
  });
});
