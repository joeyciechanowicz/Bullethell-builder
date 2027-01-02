import { describe, expect, test } from 'vitest';
import { BOOST_LEVELS, boostText, isBoostable } from '../src/sim/content/boosts.ts';
import { BREAKTHROUGHS } from '../src/sim/content/breakthroughs.ts';
import { LEGENDARIES, MODULES, type ModuleId } from '../src/sim/content/modules.ts';
import { ALL_STARTERS, SHOWCASES } from '../src/sim/content/starters.ts';

const longerThan = (most: number, texts: string[]) => texts.filter((text) => text.length > most);

describe('text stays short', () => {
  test('modules', () => {
    expect(longerThan(80, Object.values(MODULES).map((m) => m.description))).toEqual([]);
    expect(longerThan(40, LEGENDARIES.map((id) => MODULES[id].empowers!.does(5)))).toEqual([]);
  });

  test('breakthroughs', () => {
    expect(longerThan(42, Object.values(BREAKTHROUGHS).flatMap((pair) => pair.map((b) => b.text)))).toEqual([]);
  });

  test('boosts', () => {
    expect(longerThan(30, (Object.keys(MODULES) as ModuleId[]).filter(isBoostable).map((id) => boostText(id, BOOST_LEVELS)))).toEqual([]);
  });

  test('ready-made builds', () => {
    const builds = [ALL_STARTERS, SHOWCASES].flatMap((all) => [...all.gun, ...all.shield]);
    expect(longerThan(30, builds.map((b) => b.hint))).toEqual([]);
  });
});
