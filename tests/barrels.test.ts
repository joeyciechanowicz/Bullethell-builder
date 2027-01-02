import { describe, expect, it } from 'vitest';
import { HordeFight } from '../src/sim/combat/horde-fight.ts';
import { type Hit, Projectiles, type Target } from '../src/sim/combat/projectiles.ts';
import { ENEMIES, type HordeSetup } from '../src/sim/content/enemies.ts';
import { MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { BLAST_RADIUS, MINE_BLAST_RADIUS, MINE_LIMIT, MINE_SECONDS } from '../src/sim/content/tuning.ts';
import { plainPacket } from '../src/sim/pipeline/packet.ts';
import type { ModuleDef, Packet } from '../src/sim/pipeline/types.ts';
import { layout, run, shotWith, TEST_SUIT } from './helpers.ts';

const middle = () => 0.5;
const target = (x: number, y = 100, radius = 10): Target => ({ x, y, radius });

/** Runs until everything has landed, faded or gone off. */
function land(p: Projectiles, targets: Target[], seconds = 3): Hit[] {
  const hits: Hit[] = [];
  for (let i = 0; i < seconds * 60; i++) p.step(targets, (hit) => hits.push(hit));
  return hits;
}
const shoot = (over: Parameters<typeof shotWith>[0], targets: Target[]) => {
  const p = new Projectiles(100);
  p.fire(shotWith(over), 0, 100, 0, middle);
  return { hits: land(p, targets), p };
};
const process = (module: ModuleId, packet: Partial<Packet>, efficiency = 1) =>
  MODULES[module].process!({ ...plainPacket(20), ...packet }, { efficiency, temperature: 0.5, sinceLast: 60, input: 0, config: {}, bonus: 1, held: [], stats: (MODULES[module] as ModuleDef).stats ?? {}, shield: false });

describe('rail barrel', () => {
  it.each([[1, 0], [1.2, 0], [1.25, 1], [1.75, 3], [9, 8]])('at velocity %d goes through %d enemies', (velocity, pierce) => {
    expect(process('rail-barrel', { momentum: 20 * velocity }).shot).toMatchObject({ pierce, damage: 20 * velocity });
  });

  it('hits each enemy in line once, at full strength, and stops at the last', () => {
    const line = [target(100), target(112), target(200), target(300)];
    const { hits, p } = shoot({ pierce: 2 }, line);
    expect(hits.map((h) => h.target)).toEqual(line.slice(0, 3));
    expect(hits.every((h) => h.damage === 10)).toBe(true);
    expect(p.extra).toBe(20);
    expect(p.count).toBe(0);
  });
});

describe('warhead', () => {
  it('turns half the direct damage into blast each time, adding none', () => {
    const once = process('warhead', {}).outputs![0]!;
    expect(once).toMatchObject({ momentum: 20, blast: 10 });
    expect(process('warhead', once).outputs![0]).toMatchObject({ momentum: 20, blast: 15 });
  });

  it('hits a lone enemy for all of it, in two parts', () => {
    const { hits, p } = shoot({ blast: 6 }, [target(100)]);
    expect(hits.map((h) => h.damage)).toEqual([4, 6]);
    expect(p.extra).toBe(0);
  });

  it('reaches others nearby, with less at the edge and nothing past it', () => {
    const near = target(100, 100 + 20 + BLAST_RADIUS / 2);
    const { hits, p } = shoot({ blast: 6 }, [target(100), near, target(100, 100 + 40 + BLAST_RADIUS)]);
    expect(hits).toHaveLength(3);
    const reached = hits.find((h) => h.target === near)!.damage;
    expect(reached).toBeGreaterThan(3);
    expect(reached).toBeLessThan(5.5);
    expect(p.extra).toBeCloseTo(reached);
  });

  it('goes off once, even when the shot goes through several enemies', () => {
    const { hits } = shoot({ blast: 6, pierce: 3 }, [target(100), target(300)]);
    expect(hits.map((h) => h.damage)).toEqual([4, 6, 4]);
  });
});

describe('chiller', () => {
  it('slows small enemies more than big ones, until it wears off', () => {
    const travel = (kind: 'swarmer' | 'brute', chilled: number) => {
      const setup: HordeSetup = { swarmer: 0, shooter: 0, brute: 0, toughness: 1, [kind]: 1 };
      const f = new HordeFight({ gun: { width: 6, height: 6, placements: [] } }, MODULES, TEST_SUIT, 100, setup);
      f.step({ moveX: 0, moveY: 0 });
      const [enemy] = f.enemies;
      enemy.chilled = chilled;
      const from = { x: enemy.x, y: enemy.y };
      for (let i = 0; i < 60; i++) f.step({ moveX: 0, moveY: 0 });
      return { share: Math.hypot(enemy.x - from.x, enemy.y - from.y) / ENEMIES[kind].speed, enemy };
    };
    expect(travel('swarmer', 0).share).toBeCloseTo(1);
    expect(travel('swarmer', 6).share).toBeLessThan(0.6);
    expect(travel('brute', 6).share).toBeGreaterThan(0.75);
    expect(travel('swarmer', 0.1).enemy.chilled).toBe(0);
  });

  it('heats whatever it touches instead of itself', () => {
    const { sim } = run(layout([['scatter-muzzle', 0, 0], ['chiller', 0, 1], ['feeder', 0, 2]]), 120, 120);
    const [muzzle, chiller] = sim.status();
    expect(muzzle.temperature).toBeGreaterThan(chiller.temperature);
    expect(sim.totals.heatMade).toBeGreaterThan(6 * 2.5);
  });
});

describe('nova ring', () => {
  it('hits everything close at once for up to half, and nothing further away', () => {
    const { shot } = process('nova-ring', { chill: 6 });
    expect(shot).toMatchObject({ damage: 10, chill: 3 });
    const p = new Projectiles(100);
    p.fire(shot!, 500, 500, 0, middle);
    const close = [target(520, 500), target(500, 440), target(420, 500)];
    const hits = land(p, [...close, target(700, 500)], 0.1);
    expect(hits.map((h) => h.target)).toHaveLength(3);
    expect(Math.max(...hits.map((h) => h.damage))).toBeGreaterThan(9);
    expect(Math.min(...hits.map((h) => h.damage))).toBeGreaterThan(5);
  });
});

describe('mines', () => {
  it('do about two thirds of the damage, as they never miss', () => {
    expect(process('mine-layer', {}).shot).toMatchObject({ mine: true, damage: 13 });
  });

  const lay = (targets: Target[], count = 1) => {
    const p = new Projectiles(100);
    for (let i = 0; i < count; i++) p.fire(shotWith({ mine: true, chill: 3 }), 500, 500, 0, middle);
    const hits: Hit[] = [];
    let ticks = 0;
    while (p.mines.length === count && ticks < 1000) {
      p.step(targets, (hit) => hits.push(hit));
      ticks++;
    }
    return { hits, seconds: ticks / 60, p };
  };

  it('go off as an enemy steps on them, hitting everyone near', () => {
    const { hits, seconds } = lay([target(515, 500), target(500, 500 + MINE_BLAST_RADIUS)]);
    expect(seconds).toBeLessThan(0.5);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ damage: 10 * (1 - (0.5 * 1) / MINE_BLAST_RADIUS) });
    expect(hits[1].chill).toBeGreaterThan(1);
  });

  it('are not set off by an enemy touching a player who stands on them, but run out in time', () => {
    // Bodies touch 24 apart.
    const { hits, seconds } = lay([target(524, 500)]);
    expect(seconds).toBeCloseTo(MINE_SECONDS, 0);
    expect(hits).toHaveLength(1);
  });

  it('never pile up past the limit', () => {
    const { p } = lay([], MINE_LIMIT + 5);
    expect(p.mines).toHaveLength(MINE_LIMIT);
    expect(p.blasts).toHaveLength(5);
  });
});

describe('walls', () => {
  const walled = (over: Parameters<typeof shotWith>[0], targets: Target[]) => {
    const p = new Projectiles(100);
    p.walls = [{ x: 200, y: 100, radius: 40 }];
    p.fire(shotWith(over), 0, 100, 0, middle);
    return { hits: land(p, targets), p };
  };

  it('stop shots, even those that go through enemies', () => {
    const [before, behind] = [target(100), target(300)];
    expect(walled({}, [behind]).hits).toEqual([]);
    const { hits, p } = walled({ pierce: 5 }, [before, behind]);
    expect(hits.map((h) => h.target)).toEqual([before]);
    expect(p.count).toBe(0);
  });

  it('set off blasts, which can reach around them', () => {
    const beside = target(150, 100 + 20);
    const { hits, p } = walled({ blast: 6 }, [target(150, 100 + 20 + BLAST_RADIUS * 2)]);
    expect(hits).toEqual([]);
    expect(p.count).toBe(0);
    expect(walled({ blast: 6 }, [target(160, 145)]).hits.map((h) => h.damage < 6)).toEqual([true]);
    expect(beside.gone).toBeUndefined();
  });
});
