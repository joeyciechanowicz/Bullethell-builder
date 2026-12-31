import { describe, expect, it } from 'vitest';
import type { Commands } from '../src/sim/combat/arena.ts';
import { type Dummy, FiringRange, PLAYER_START } from '../src/sim/combat/firing-range.ts';
import { HORDES } from '../src/sim/content/enemies.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTERS } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { layout, RIGHT, TEST_SUIT } from './helpers.ts';
import { fight } from './horde-bot.ts';

const still: Commands = { moveX: 0, moveY: 0 };
const longGun = layout([['feeder', 0, 0, RIGHT], ['generator', 2, 0, RIGHT], ['long-barrel', 4, 0, RIGHT]]);

const dummy = (dx: number, dy: number, path?: Dummy['path']): Dummy => {
  const [x, y] = [PLAYER_START.x + dx, PLAYER_START.y + dy];
  return { x, y, radius: 14, home: { x, y }, path, burning: 0, damageTaken: 0, chilled: 0, wild: 0, travelled: 0 };
};

function range(build: Build, dummies: Dummy[], seconds = 0): FiringRange {
  const r = new FiringRange({ gun: build }, MODULES, TEST_SUIT, 3000, dummies);
  for (let i = 0; i < seconds * 60; i++) r.step(still);
  return r;
}

describe('aiming', () => {
  it('hits the nearest target, all the way round', () => {
    const near = dummy(0, 130);
    const far = dummy(-200, 0);
    const r = range(STARTERS[0].build, [far, near], 4);
    expect(r.player.aim).toBeCloseTo(Math.PI / 2);
    expect(near.damageTaken).toBeGreaterThan(0);
    expect(far.damageTaken).toBe(0);
  });

  it('holds fire until shots could reach', () => {
    const r = range(STARTERS[0].build, [dummy(700, 0)], 3);
    expect(r.gun.totals.damageFired).toBe(0);
    expect(r.player.aim).toBeCloseTo(0);
  });

  it('leads targets that cross in front', () => {
    // Moves about 50 units while each shot is on its way, and is 28 across.
    const crossing = dummy(350, 0, { x: 0, y: 200, seconds: 16 });
    const r = range(longGun, [crossing], 16);
    expect(crossing.damageTaken / r.gun.totals.damageFired).toBeGreaterThan(0.8);
  });

  it('keeps its target until another is clearly nearer', () => {
    const [a, b] = [dummy(150, 0), dummy(-160, 0)];
    const r = range(STARTERS[0].build, [a, b], 0.1);
    expect(r.target).toBe(a);
    b.x = PLAYER_START.x - 140;
    r.step(still);
    expect(r.target).toBe(a);
    b.x = PLAYER_START.x - 100;
    r.step(still);
    expect(r.target).toBe(b);
  });

  it('keeps its last aim, and stops, when nothing is left', () => {
    const gone = dummy(0, 130);
    const r = range(STARTERS[0].build, [gone], 1);
    gone.gone = true;
    const { damageFired } = r.gun.totals;
    for (let i = 0; i < 120; i++) r.step(still);
    expect(r.target).toBeNull();
    expect(r.player.aim).toBeCloseTo(Math.PI / 2);
    // Whatever was already on its way through the gun still leaves.
    expect(r.gun.totals.damageFired - damageFired).toBeLessThan(damageFired);
  });
});

// Novas and mines can't reach the shooters in it.
const reaching = STARTERS.filter(({ name }) => name !== 'Frost nova' && name !== 'Mine runner');
it.each(reaching)('$name: moving well is enough against the Mixed horde', ({ build, suit }) => {
  const f = fight(build, SUITS[suit], HORDES[0].setup);
  expect(f.outcome).toBe('won');
});
