import { describe, expect, test } from 'vitest';
import { benchTest, shieldTest } from '../src/sim/bench.ts';
import { type Loot, nextStep, readyModules, readyUpgrades, startingLoot, upgrade, wear } from '../src/sim/collection.ts';
import { LOOT_MODULES } from '../src/sim/content/levels.ts';
import { gradeOf, SPARES_PER_STAR, STAR_COST, starsOf, starWorth, tierOf, TIERS, worthOf } from '../src/sim/content/loot.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { FIRST_SUIT } from '../src/sim/content/suit-parts.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { BEST_GRADE, GAIN_PER_STAR, LIGHTER_PER_STAR, SUITS } from '../src/sim/content/tuning.ts';
import { TRAIT_COSTS } from '../src/sim/content/traits.ts';
import { graded } from '../src/sim/pipeline/graded.ts';
import { buildLoad } from '../src/sim/pipeline/grid.ts';
import type { Build } from '../src/sim/pipeline/types.ts';

const having = (grade: number, spare: number, scrap = 1e6): Loot => ({ scrap, cores: 0, legendaries: [], traits: {}, suit: FIRST_SUIT, beaten: {}, modules: { generator: { grade, spare } } });
const at = (build: Build, grade: number): Build => ({ ...build, placements: build.placements.map((p) => ({ ...p, grade })) });

describe('stars and tiers', () => {
  test('a grade is a tier and its stars', () => {
    expect([0, 4, 5, 14].map((g) => `${tierOf(g)} ${starsOf(g)}`)).toEqual(['common 1', 'common 5', 'rare 1', 'epic 5']);
    expect(gradeOf('epic', 5)).toBe(BEST_GRADE);
  });

  test('climb at the agreed price in duplicates', () => {
    expect([gradeOf('common', 5), gradeOf('rare'), gradeOf('epic'), BEST_GRADE].map(worthOf)).toEqual([9, 11, 121, 1089]);
    for (let grade = 0; grade < BEST_GRADE; grade++) expect(worthOf(grade + 1), `from ${grade}`).toBe(worthOf(grade) + starWorth(grade));
    for (const tier of TIERS) expect(starWorth(gradeOf(tier))).toBe(SPARES_PER_STAR * worthOf(gradeOf(tier)));
  });

  test('eleven commons really do make a rare', () => {
    let loot = having(0, 10);
    for (let i = 0; i < 5; i++) loot = upgrade(loot, 'generator');
    expect(loot.modules.generator).toEqual({ grade: gradeOf('rare'), spare: 0 });
    expect(loot.scrap).toBe(1e6 - 5 * STAR_COST.common);
  });

  test('say what is still short, in this tier or the one below', () => {
    expect(nextStep(having(0, 1), 'generator')).toMatchObject({ to: 1, short: [{ tier: 'common', count: 1 }] });
    expect(nextStep(having(5, 10), 'generator')).toMatchObject({ progress: 10 / 22, short: [{ tier: 'rare', count: 2 }, { tier: 'common', count: 12 }] });
    expect(nextStep(having(10, 0), 'generator')!.short).toEqual([{ tier: 'epic', count: 2 }, { tier: 'rare', count: 22 }]);
    expect(nextStep(having(5, 22), 'generator')).toMatchObject({ progress: 1, short: [] });
  });

  test('need enough duplicates and scrap', () => {
    for (const loot of [having(0, 1), having(0, 2, STAR_COST.common - 1), having(BEST_GRADE, 1e6)]) expect(upgrade(loot, 'generator')).toBe(loot);
    expect(upgrade(having(0, 5), 'generator').modules.generator).toEqual({ grade: 1, spare: 3 });
    expect(nextStep(having(BEST_GRADE, 9), 'generator')).toBeNull();
    expect(nextStep(having(0, 9), 'gate')).toBeNull();
  });
});

describe('wearing upgraded modules', () => {
  test('puts every copy at the level you have, without touching the builds', () => {
    const [gun, shield] = [STARTERS[1].build, STARTER_SHIELDS[0].build];
    const worn = wear(having(7, 0), { gun, shield });
    expect(worn.gun.placements.filter((p) => p.module === 'generator').map((p) => p.grade)).toEqual([7, 7]);
    expect(worn.gun.placements.filter((p) => p.module !== 'generator').every((p) => p.grade === 0)).toBe(true);
    expect(gun.placements.every((p) => p.grade === undefined)).toBe(true);
    expect(wear(startingLoot(), { gun, shield }).shield.placements.every((p) => p.grade === 0)).toBe(true);
  });

  test('every module that can be found gets better at something, and never heavier or hungrier', () => {
    for (const id of LOOT_MODULES) {
      const [before, after] = [MODULES[id], graded(MODULES[id], BEST_GRADE)];
      expect(after.weight, id).toBeLessThanOrEqual(before.weight);
      expect(after.idlePower, id).toBeLessThanOrEqual(before.idlePower);
      if (before.gains) expect(after.bonus, id).toBeCloseTo(1 + BEST_GRADE * GAIN_PER_STAR);
      else expect(after.weight, id).toBeCloseTo(before.weight * (1 - BEST_GRADE * LIGHTER_PER_STAR));
    }
  });

  test.each([...STARTERS])('$name gets steadily better, and no less reliable', ({ build, suit }) => {
    const worn = SUITS[suit ?? 'early'];
    const results = [0, 4, 9, BEST_GRADE].map((grade) => benchTest(at(build, grade), MODULES, worn));
    const damage = results.map((r) => r.damagePerSecond + r.burnPerSecond);
    for (let i = 1; i < damage.length; i++) expect(damage[i]).toBeGreaterThan(damage[i - 1]);
    expect(damage[3] / damage[0]).toBeGreaterThan(5);
    expect(results[3].overheats).toBeLessThanOrEqual(results[0].overheats);
    expect(results[3].jams).toBeLessThanOrEqual(results[0].jams);
    expect(buildLoad(at(build, BEST_GRADE), MODULES).weight).toBeLessThanOrEqual(buildLoad(build, MODULES).weight);
  });

  test.each([...STARTER_SHIELDS])('$name blocks at least as much', ({ build, suit }) => {
    const blocked = [0, BEST_GRADE].map((grade) => shieldTest(at(build, grade), STARTERS[0].build, MODULES, SUITS[suit ?? 'early']).stopped);
    expect(blocked[1]).toBeGreaterThanOrEqual(blocked[0]);
  });
});

describe('what is ready to upgrade', () => {
  const broke: Loot = { ...startingLoot(), scrap: 0, cores: 0 };

  test('is nothing for someone with nothing to spend', () => {
    expect(readyUpgrades(broke)).toEqual({ modules: false, legendary: false, suit: false });
  });

  test('takes both the duplicates and the scrap', () => {
    const modules = { generator: { grade: 0, spare: 2 }, feeder: { grade: 0, spare: 1 } };
    expect(readyModules({ ...broke, modules, scrap: STAR_COST.common })).toEqual(['generator']);
    expect(readyModules({ ...broke, modules, scrap: STAR_COST.common - 1 })).toEqual([]);
  });

  test('counts a legendary once its next upgrade is affordable, and the suit by scrap', () => {
    const cost = TRAIT_COSTS[1];
    const loot: Loot = { ...broke, legendaries: ['siphon'], traits: { siphon: ['power'] }, cores: cost };
    expect(readyUpgrades(loot).legendary).toBe(true);
    expect(readyUpgrades({ ...loot, cores: cost - 1 }).legendary).toBe(false);
    expect(readyUpgrades({ ...loot, legendaries: [] }).legendary).toBe(false);
    expect(readyUpgrades({ ...broke, scrap: 99_999 }).suit).toBe(true);
  });
});
