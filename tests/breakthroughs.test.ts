import { describe, expect, test } from 'vitest';
import { benchTest, shieldTest } from '../src/sim/bench.ts';
import { type Loot, arrivals, bank, hunt, roadAhead, startingLoot } from '../src/sim/collection.ts';
import { BREAKTHROUGHS } from '../src/sim/content/breakthroughs.ts';
import { LOOT_MODULES } from '../src/sim/content/levels.ts';
import { gradeOf } from '../src/sim/content/loot.ts';
import { MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { ALL_STARTERS, BREAKTHROUGH_GUNS, FIRST_GUN, gradeNeeded, STARTER_SHIELDS, type Starter } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { graded, learned } from '../src/sim/pipeline/graded.ts';
import type { Build } from '../src/sim/pipeline/types.ts';

const RARE = gradeOf('rare');
const EPIC = gradeOf('epic');

/** This build with one module at a grade, and the rest new. */
const having = (build: Build, module: string, grade: number): Build => ({
  ...build,
  placements: build.placements.map((p) => (p.module === module ? { ...p, grade } : p)),
});
const harm = ({ suit }: Starter, build: Build) => {
  const { damagePerSecond, burnPerSecond } = benchTest(build, MODULES, SUITS[suit]);
  return damagePerSecond + burnPerSecond;
};
const lootIn = (build: Build) => [...new Set(build.placements.map((p) => p.module as ModuleId))].filter((id) => LOOT_MODULES.includes(id));

describe('breakthroughs', () => {
  test('there are two for every module that can be found, each with a name of its own', () => {
    expect(Object.keys(BREAKTHROUGHS).sort()).toEqual([...LOOT_MODULES].sort());
    for (const id of LOOT_MODULES) expect(new Set(BREAKTHROUGHS[id]!.map((b) => b.name)).size, id).toBe(2);
  });

  test('come with the first star of a tier, and change nothing else about the module', () => {
    for (const id of LOOT_MODULES) {
      const def = MODULES[id];
      expect([RARE - 1, RARE, EPIC - 1, EPIC].map((grade) => learned(def, grade).length), id).toEqual([0, 1, 1, 2]);
      for (const grade of [RARE, EPIC]) expect(graded(def, grade), id).toMatchObject({ id, name: def.name, cells: def.cells });
    }
  });

  test.each(ALL_STARTERS.gun)('never make $name worse', (starter) => {
    for (const id of lootIn(starter.build)) {
      for (const grade of [RARE, EPIC]) {
        const [before, after] = [grade - 1, grade].map((g) => harm(starter, having(starter.build, id, g)));
        // Packets can fall in step a little differently.
        expect(after, `${id} at ${grade}`).toBeGreaterThan(before * 0.97);
      }
    }
  }, 30_000);

  test.each([...STARTER_SHIELDS])('never make $name worse', (starter) => {
    const blocked = (build: Build) => shieldTest(build, FIRST_GUN.build, MODULES, SUITS[starter.suit]).stopped;
    for (const id of lootIn(starter.build)) {
      for (const grade of [RARE, EPIC]) {
        const [before, after] = [grade - 1, grade].map((g) => blocked(having(starter.build, id, g)));
        expect(after, `${id} at ${grade}`).toBeGreaterThan(before - 0.03);
      }
    }
  }, 30_000);

  test.each([...BREAKTHROUGH_GUNS])('$name only works with the one it is built around', (starter) => {
    const needs = starter.needs!;
    const grade = gradeNeeded(needs);
    const [before, after] = [grade - 1, grade].map((g) => harm(starter, having(starter.build, needs.module, g)));
    expect(after / before).toBeGreaterThan(1.5);
    // By then it is worth swapping to.
    expect(after).toBeGreaterThan(harm(FIRST_GUN, FIRST_GUN.build));
  });
});

describe('the way to a breakthrough', () => {
  const nothing = { level: 'plain' as const, threat: 1, scrap: 0, cores: 0, modules: [], legendary: null, boss: null };
  const find = (loot: Loot, tier: 'common' | 'rare', count: number) => bank(loot, { ...nothing, modules: Array.from({ length: count }, () => ({ module: 'feeder' as const, tier })) });

  test('counts everything found, whether or not it is spent yet', () => {
    const loot = startingLoot();
    expect(roadAhead(loot, 'feeder')).toMatchObject({ tier: 'rare', progress: 0 });
    expect(roadAhead(find(loot, 'common', 5), 'feeder')!.progress).toBeCloseTo(0.5);
    expect(roadAhead(find(loot, 'common', 10), 'feeder')!.progress).toBe(1);
    expect(roadAhead(loot, 'storm')).toBeNull();
    expect(roadAhead({ ...loot, modules: { feeder: { grade: EPIC, spare: 0 } } }, 'feeder')).toBeNull();
  });

  test('is pointed out once, when a haul gets you there', () => {
    const loot = startingLoot();
    expect(arrivals(loot, find(loot, 'common', 9))).toEqual([]);
    expect(arrivals(loot, find(loot, 'common', 10))).toMatchObject([{ module: 'feeder', tier: 'rare', learned: false }]);
    // Finding a rare one is a shortcut.
    expect(arrivals(loot, find(loot, 'rare', 1))).toMatchObject([{ module: 'feeder', tier: 'rare', learned: true }]);
    const ready = find(loot, 'common', 10);
    expect(arrivals(ready, find(ready, 'common', 1))).toEqual([]);
  });

  test('can be hunted for, one module at a time', () => {
    const loot = hunt(startingLoot(), 'generator');
    expect(loot.hunted).toBe('generator');
    expect(hunt(loot, 'feeder').hunted).toBe('feeder');
    expect(hunt(loot, null).hunted).toBeNull();
  });
});
