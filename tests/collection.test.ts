import { describe, expect, test } from 'vitest';
import { bank, copies, type Loot, owned, placedCount, shortages, startingLoot } from '../src/sim/collection.ts';
import { gradeOf } from '../src/sim/content/loot.ts';
import { MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { buildLoad } from '../src/sim/pipeline/grid.ts';
import { grades } from './helpers.ts';

const [gun] = STARTERS;
const [shield] = STARTER_SHIELDS;
const named = (name: string) => [...STARTERS, ...STARTER_SHIELDS].find((s) => s.name === name)!.build;

describe('the starting set', () => {
  test('is enough to wear the first gun and shield together', () => {
    expect(shortages(startingLoot(), [gun.build, shield.build])).toEqual([]);
    const loads = [gun, shield].map((s) => buildLoad(s.build, MODULES));
    expect(loads[0].weight + loads[1].weight).toBeLessThanOrEqual(SUITS.early.weightCap);
    expect(loads[0].idlePower + loads[1].idlePower).toBeLessThanOrEqual(SUITS.early.idlePowerCap);
  });

  test('leaves something over to change the gun with', () => {
    const loot = startingLoot();
    const spare = (Object.keys(loot.modules) as ModuleId[]).filter((id) => owned(loot, id) > placedCount(id, [gun.build, shield.build]));
    expect(spare).toEqual(['generator', 'radiator']);
  });
});

describe('owning modules', () => {
  test('conduits never run out, and copies of every tier count', () => {
    const loot: Loot = { ...startingLoot(), modules: { gate: grades({ 0: 2, 5: 1, 10: 1 }) } };
    expect(owned(loot, 'conduit')).toBe(Infinity);
    expect(owned(loot, 'gate')).toBe(4);
    expect(owned(loot, 'igniter')).toBe(0);
  });

  test('the gun and shield draw on the same copies', () => {
    const loot = startingLoot();
    expect(shortages(loot, [named('Frost nova')])).toEqual([{ module: 'chiller', count: 1 }, { module: 'nova-ring', count: 1 }]);
    // Both radiators are in the gun, so the shield has none.
    expect(shortages(loot, [named('Frost nova'), shield.build])).toContainEqual({ module: 'radiator', count: 1 });
  });

  test('what is brought home adds to what you have', () => {
    const before = startingLoot();
    const after = bank(before, {
      scrap: 30,
      cores: 1,
      modules: [{ module: 'generator', tier: 'common' }, { module: 'igniter', tier: 'rare' }, { module: 'igniter', tier: 'rare' }],
    });
    expect(after).toMatchObject({ scrap: 30, cores: 1 });
    expect(owned(after, 'generator')).toBe(3);
    expect(copies(after, 'igniter')).toEqual([gradeOf('rare'), gradeOf('rare')]);
    expect(shortages(after, [named('Burner')])).toEqual([]);
    expect(before).toEqual(startingLoot());
  });
});
