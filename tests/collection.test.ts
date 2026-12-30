import { describe, expect, test } from 'vitest';
import { bank, type Loot, missing, owned, startingLoot, withStartingSet } from '../src/sim/collection.ts';
import { gradeOf, SCRAP_VALUE, worthOf } from '../src/sim/content/loot.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { BEST_GRADE, SUITS } from '../src/sim/content/tuning.ts';
import { buildLoad } from '../src/sim/pipeline/grid.ts';

const [gun] = STARTERS;
const [shield] = STARTER_SHIELDS;
const named = (name: string) => [...STARTERS, ...STARTER_SHIELDS].find((s) => s.name === name)!.build;
const nothing = { level: 'plain' as const, threat: 1, scrap: 0, cores: 0, modules: [], legendary: null, boss: null };

describe('the starting set', () => {
  test('is enough to wear the first gun and shield together', () => {
    expect(missing(startingLoot(), gun.build)).toEqual([]);
    expect(missing(startingLoot(), shield.build)).toEqual([]);
    const loads = [gun, shield].map((s) => buildLoad(s.build, MODULES));
    expect(loads[0].weight + loads[1].weight).toBeLessThanOrEqual(SUITS.early.weightCap);
    expect(loads[0].idlePower + loads[1].idlePower).toBeLessThanOrEqual(SUITS.early.idlePowerCap);
  });

  test('never lowers what you have already', () => {
    const loot: Loot = { ...startingLoot(), modules: { generator: { grade: 6, spare: 2 } } };
    expect(withStartingSet(loot).modules).toMatchObject({ generator: { grade: 6, spare: 2 }, feeder: { grade: 0, spare: 0 } });
  });
});

describe('having modules', () => {
  test('one is enough for a build that uses several', () => {
    const loot = startingLoot();
    expect(owned(loot, 'conduit')).toBe(true);
    expect(owned(loot, 'igniter')).toBe(false);
    // Twin charge has two generators and an accelerator.
    expect(missing(loot, named('Twin charge')).includes('generator')).toBe(false);
    expect(missing(loot, named('Frost nova'))).toEqual(['chiller', 'nova-ring']);
  });

  test('what is brought home is new, better, or a duplicate', () => {
    const before = startingLoot();
    const after = bank(before, {
      scrap: 30,
      cores: 1,
      modules: [
        { module: 'generator', tier: 'common' },
        { module: 'igniter', tier: 'rare' },
        { module: 'igniter', tier: 'common' },
        { module: 'feeder', tier: 'common' },
        { module: 'feeder', tier: 'epic' },
      ],
      level: 'plain', threat: 1,
      legendary: null,
      boss: null,
    });
    expect(after).toMatchObject({ scrap: 30, cores: 1, boss: before.boss });
    expect(after.modules.generator).toEqual({ grade: 0, spare: 1 });
    expect(after.modules.igniter).toEqual({ grade: gradeOf('rare'), spare: 1 });
    // The better one takes over, and what came before goes towards raising it.
    expect(after.modules.feeder).toEqual({ grade: gradeOf('epic'), spare: 2 });
    expect(missing(after, named('Burner'))).toEqual([]);
    expect(before).toEqual(startingLoot());
  });

  test('nothing is lost by the order you find things in', () => {
    const found = (['common', 'rare', 'common', 'epic', 'rare'] as const).map((tier) => ({ module: 'gate' as const, tier }));
    const worth = [found, [...found].reverse()].map((modules) => bank(startingLoot(), { ...nothing, modules }).modules.gate!);
    expect(worth[0]).toEqual(worth[1]);
    expect(worthOf(worth[0].grade) + worth[0].spare).toBe(1 + 16 + 1 + 256 + 16);
  });

  test('duplicates of a finished module become scrap', () => {
    const loot: Loot = { ...startingLoot(), modules: { gate: { grade: BEST_GRADE, spare: 0 }, merger: { grade: BEST_GRADE - 1, spare: 500 } } };
    const after = bank(loot, { ...nothing, modules: [{ module: 'gate', tier: 'rare' }, { module: 'merger', tier: 'epic' }, { module: 'merger', tier: 'epic' }] });
    expect(after.modules).toEqual({ gate: { grade: BEST_GRADE, spare: 0 }, merger: { grade: BEST_GRADE - 1, spare: 1012 } });
    expect(after.scrap).toBe(SCRAP_VALUE.rare);
  });
});
