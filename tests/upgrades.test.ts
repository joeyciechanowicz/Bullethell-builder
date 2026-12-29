import { describe, expect, test } from 'vitest';
import { benchTest, shieldTest } from '../src/sim/bench.ts';
import { breakDown, copies, type Loot, nextStep, startingLoot, upgrade, wear, worstSpare } from '../src/sim/collection.ts';
import { FOUND_FROM, gradeOf, SCRAP_VALUE, SPARES_PER_STAR, STAR_COST, starsOf, tierOf } from '../src/sim/content/loot.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { BEST_GRADE, SUITS } from '../src/sim/content/tuning.ts';
import { graded } from '../src/sim/pipeline/graded.ts';
import { buildLoad } from '../src/sim/pipeline/grid.ts';
import type { Build } from '../src/sim/pipeline/types.ts';
import { grades } from './helpers.ts';

const owning = (counts: Record<number, number>, scrap = 1e6): Loot => ({ scrap, cores: 0, wanted: null, modules: { generator: grades(counts) } });
const at = (build: Build, grade: number): Build => ({ ...build, placements: build.placements.map((p) => ({ ...p, grade })) });

describe('stars and tiers', () => {
  test('a grade is a tier and its stars', () => {
    expect([0, 4, 5, 14].map((g) => `${tierOf(g)} ${starsOf(g)}`)).toEqual(['common 1', 'common 5', 'rare 1', 'epic 5']);
    expect(gradeOf('epic', 5)).toBe(BEST_GRADE);
  });

  test('climb at the agreed price in copies', () => {
    /** Everything needed to make one copy of this grade out of new commons. */
    const commons = (grade: number): number => {
      if (grade === 0) return 1;
      const fuel = commons(gradeOf(tierOf(grade - 1)));
      return commons(grade - 1) + SPARES_PER_STAR * fuel;
    };
    expect([gradeOf('common', 5), gradeOf('rare'), gradeOf('epic'), BEST_GRADE].map(commons)).toEqual([13, 16, 256, 3328]);
  });

  test('sixteen commons really do make a rare', () => {
    let loot = owning({ 0: 16 });
    for (let grade = 0; grade < 5; grade++) loot = upgrade(loot, 'generator', grade, 0);
    expect(copies(loot, 'generator')).toEqual([gradeOf('rare')]);
    expect(loot.scrap).toBe(1e6 - 5 * STAR_COST.common);
  });

  test('use up the worst copies of the same tier, and never a better one', () => {
    const loot = owning({ 0: 2, 1: 2, 3: 1, 5: 4 });
    expect(nextStep(loot, 'generator', 3, 0)!.uses).toEqual([0, 0, 1]);
    expect(nextStep(loot, 'generator', 1, 0)!.uses).toEqual([0, 0, 1]);
    expect(nextStep(loot, 'generator', 0, 0)).toMatchObject({ uses: [0], missing: 2 });
    expect(copies(upgrade(loot, 'generator', 3, 0), 'generator')).toEqual([5, 5, 5, 5, 4, 1]);
  });

  test('need spares, scrap, and enough left for what you wear', () => {
    const four = owning({ 0: 4 });
    expect(nextStep(four, 'generator', 0, 1)).toMatchObject({ missing: 0, inUse: 0 });
    expect(nextStep(four, 'generator', 0, 3)).toMatchObject({ missing: 0, inUse: 2 });
    for (const [loot, placed] of [[four, 3], [owning({ 0: 3 }), 0], [owning({ 0: 4 }, STAR_COST.common - 1), 0]] as const) {
      expect(upgrade(loot, 'generator', 0, placed)).toBe(loot);
    }
    expect(nextStep(owning({ [BEST_GRADE]: 9 }), 'generator', BEST_GRADE, 0)).toBeNull();
  });

  test('breaking down takes the worst spare, and never one you wear', () => {
    const loot = owning({ 0: 1, 5: 1 }, 0);
    const after = breakDown(loot, 'generator', 1);
    expect(copies(after, 'generator')).toEqual([5]);
    expect(after.scrap).toBe(SCRAP_VALUE.common);
    expect(worstSpare(after, 'generator', 1)).toBeNull();
    expect(breakDown(after, 'generator', 1)).toBe(after);
  });
});

describe('wearing upgraded modules', () => {
  test('puts the best copies on, the gun first, without touching the builds', () => {
    const [gun, shield] = [STARTERS[1].build, STARTER_SHIELDS[0].build];
    const worn = wear(owning({ 0: 3, 7: 1 }), { gun, shield });
    expect(worn.gun.placements.filter((p) => p.module === 'generator').map((p) => p.grade)).toEqual([7, 0]);
    expect(gun.placements.every((p) => p.grade === undefined)).toBe(true);
    expect(wear(startingLoot(), { gun, shield }).shield.placements.every((p) => p.grade === 0)).toBe(true);
  });

  test('every module that can be found gets better at something, and never heavier or hungrier', () => {
    for (const id of FOUND_FROM.flat()) {
      const [before, after] = [MODULES[id], graded(MODULES[id], BEST_GRADE)];
      expect(after.weight, id).toBeLessThanOrEqual(before.weight);
      expect(after.idlePower, id).toBeLessThanOrEqual(before.idlePower);
      if (before.gains) expect(after.bonus, id).toBeCloseTo(1.3);
      else expect(after.weight, id).toBeCloseTo(before.weight * 0.7);
    }
  });

  test.each([...STARTERS])('$name gets steadily better, and no less reliable', ({ build, suit }) => {
    const worn = SUITS[suit ?? 'early'];
    const results = [0, 4, 9, BEST_GRADE].map((grade) => benchTest(at(build, grade), MODULES, worn));
    const damage = results.map((r) => r.damagePerSecond + r.burnPerSecond);
    for (let i = 1; i < damage.length; i++) expect(damage[i]).toBeGreaterThan(damage[i - 1]);
    expect(damage[3] / damage[0]).toBeGreaterThan(1.25);
    expect(results[3].overheats).toBeLessThanOrEqual(results[0].overheats);
    expect(results[3].jams).toBeLessThanOrEqual(results[0].jams);
    expect(buildLoad(at(build, BEST_GRADE), MODULES).weight).toBeLessThanOrEqual(buildLoad(build, MODULES).weight);
  });

  test.each([...STARTER_SHIELDS])('$name blocks at least as much', ({ build, suit }) => {
    const blocked = [0, BEST_GRADE].map((grade) => shieldTest(at(build, grade), STARTERS[0].build, MODULES, SUITS[suit ?? 'early']).stopped);
    expect(blocked[1]).toBeGreaterThanOrEqual(blocked[0]);
  });
});
