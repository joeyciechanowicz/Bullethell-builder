import { describe, expect, test } from 'vitest';
import { benchTest, shieldTest } from '../src/sim/bench.ts';
import { addTrait, bank, type Loot, resetTerms, resetTraits, startingLoot, traitCost, wear } from '../src/sim/collection.ts';
import { LEGENDARIES, MODULES, type ModuleId, worksIn } from '../src/sim/content/modules.ts';
import { SHOWCASES, STARTERS } from '../src/sim/content/starters.ts';
import { RESET_SCRAP, TRAIT_COSTS, TRAIT_IDS, traitName, TRAITS } from '../src/sim/content/traits.ts';
import { moveSpeed, SUITS } from '../src/sim/content/tuning.ts';
import { shaped } from '../src/sim/pipeline/graded.ts';
import { buildLoad, checkPlacement } from '../src/sim/pipeline/grid.ts';
import { Pipeline } from '../src/sim/pipeline/pipeline.ts';
import type { Build, Trait } from '../src/sim/pipeline/types.ts';
import { layout, TEST_SUIT } from './helpers.ts';

const having = (cores: number, scrap = 0): Loot => ({ ...startingLoot(), cores, scrap, legendaries: ['echo-chamber'] });
const five = (trait: Trait): Trait[] => Array(5).fill(trait);
const shapedIn = (build: Build, module: ModuleId, traits: Trait[]): Build => ({
  ...build,
  placements: build.placements.map((p) => (p.module === module ? { ...p, traits } : p)),
});
const [blackHole, sunEngine, phaseEcho] = SHOWCASES.gun.map((s) => s.build);

describe('names', () => {
  test('grow by a syllable for each choice, in order', () => {
    const echo = MODULES['echo-chamber'];
    expect([[], ['power'], ['power', 'cooling'], ['cooling', 'power']].map((t) => traitName(echo, t as Trait[]))).toEqual([
      'Echo chamber', 'Echo Ka', 'Echo Kave', 'Echo Veka',
    ]);
    expect(traitName(MODULES.sunheart, ['lightness', 'speed', 'thrift'])).toBe('Sunheart Lizino');
  });

  test('never mean two things', () => {
    expect(new Set(TRAIT_IDS.map((t) => TRAITS[t].syllable)).size).toBe(TRAIT_IDS.length);
    // Every syllable is two letters, so any name splits only one way.
    for (const id of TRAIT_IDS) expect(TRAITS[id].syllable).toHaveLength(2);
    expect(new Set(LEGENDARIES.map((id) => traitName(MODULES[id], ['power']))).size).toBe(LEGENDARIES.length);
  });
});

describe('paying for upgrades', () => {
  test('five times, dearer each time', () => {
    let loot = having(100);
    for (const [i, cost] of TRAIT_COSTS.entries()) {
      const before = loot.cores;
      loot = addTrait(loot, 'echo-chamber', TRAIT_IDS[i]);
      expect(before - loot.cores).toBe(cost);
      if (i > 0) expect(cost).toBeGreaterThan(TRAIT_COSTS[i - 1]);
    }
    expect(loot.traits['echo-chamber']).toEqual(TRAIT_IDS);
    expect(traitCost(loot.traits['echo-chamber']!)).toBeNull();
    expect(addTrait(loot, 'echo-chamber', 'power')).toBe(loot);
  });

  test('takes enough cores, and a legendary you have', () => {
    const poor = having(TRAIT_COSTS[0] - 1);
    expect(addTrait(poor, 'echo-chamber', 'power')).toBe(poor);
    const rich = having(100);
    expect(addTrait(rich, 'sunheart', 'power')).toBe(rich);
  });

  test('starting over costs scrap, and half of the cores', () => {
    const loot: Loot = { ...having(1, RESET_SCRAP + 5), traits: { 'echo-chamber': ['power', 'cooling', 'speed'], sunheart: ['power'] } };
    expect(resetTerms(loot.traits['echo-chamber']!)).toEqual({ scrap: RESET_SCRAP, cores: 6, spent: 13 });
    const reset = resetTraits(loot, 'echo-chamber');
    expect(reset).toMatchObject({ scrap: 5, cores: 7 });
    expect(reset.traits).toEqual({ sunheart: ['power'] });
    expect(resetTraits(reset, 'sunheart')).toBe(reset); // Not enough scrap left.
    expect(resetTraits(having(1, 1e6), 'echo-chamber')).toMatchObject({ scrap: 1e6 });
  });

  test('upgrades outlast an expedition, and are worn', () => {
    const loot = addTrait(having(9), 'echo-chamber', 'power');
    expect(bank(loot, { level: 'swarm', threat: 1, scrap: 1, cores: 1, modules: [], legendary: 'sunheart', boss: 'hive' }).traits).toEqual({ 'echo-chamber': ['power'] });
    const worn = wear(loot, { gun: phaseEcho, shield: phaseEcho }).gun.placements;
    expect(worn.find((p) => p.module === 'echo-chamber')!.traits).toEqual(['power']);
    expect(worn.find((p) => p.module === 'phase-link')!.traits).toBeUndefined();
  });
});

describe('what upgrades do', () => {
  test.each(LEGENDARIES)('all five choices change the %s', (id) => {
    const def = MODULES[id];
    expect(def.empowers!.does(2)).not.toBe(def.empowers!.does(1));
    expect(shaped(def, five('power')).bonus).toBeGreaterThan(1);
    expect(shaped(def, five('cooling')).venting).toBeGreaterThan(def.venting);
    expect(shaped(def, five('lightness')).weight).toBeLessThan(def.weight);
    expect(shaped(def, five('speed')).haste).toBeCloseTo(0.5);
    expect(shaped(def, five('thrift')).idlePower).toBeLessThan(def.idlePower);
    expect(shaped(def)).toBe(def);
  });

  test('both ends of a phase link together gain as much as one module would', () => {
    const load = (traits: Trait[]) => buildLoad(shapedIn(phaseEcho, 'phase-link', traits), MODULES);
    expect(load([]).weight - load(['lightness']).weight).toBeCloseTo(3);
    expect(load([]).idlePower - load(['thrift']).idlePower).toBeCloseTo(2);
  });

  test('a legendary lighter than nothing makes room for others', () => {
    const suit = { ...TEST_SUIT, weightCap: 12, idlePowerCap: 60 };
    const gun = layout([['generator', 0, 0]], 8, 6);
    const extra = { id: 'extra', module: 'accelerator', x: 4, y: 0, rotation: 0 } as const;
    expect(checkPlacement(gun, extra, MODULES, suit)).toMatchObject({ problem: 'too-heavy' });
    const echo = { id: 'echo', module: 'echo-chamber', x: 2, y: 0, rotation: 0, traits: five('lightness') } as const;
    expect(checkPlacement(gun, { ...echo, traits: [] }, MODULES, suit)).toMatchObject({ problem: 'too-heavy' });
    expect(checkPlacement(gun, echo, MODULES, suit).ok).toBe(true);
    expect(checkPlacement({ ...gun, placements: [...gun.placements, echo] }, extra, MODULES, suit).ok).toBe(true);
    // It even helps when there is too much already, but never makes anyone faster than with nothing.
    expect(checkPlacement(gun, echo, MODULES, { ...suit, weightCap: 1 }).ok).toBe(true);
    expect(moveSpeed(-9)).toBe(moveSpeed(0));
  });

  test('power makes each gun hit harder, or the siphon give more', () => {
    const damage = (build: Build, module: ModuleId, traits: Trait[]) => benchTest(shapedIn(build, module, traits), MODULES, SUITS.mid).damagePerSecond;
    for (const [build, module] of [[sunEngine, 'sunheart'], [phaseEcho, 'echo-chamber'], [phaseEcho, 'phase-link']] as const) {
      expect(damage(build, module, ['power']), module).toBeGreaterThan(damage(build, module, []) * 1.03);
    }
    const made = (traits: Trait[]) =>
      shieldTest(shapedIn(SHOWCASES.shield[0].build, 'siphon', traits), STARTERS[0].build, MODULES, SUITS.early).energyMadePerSecond;
    expect(made(five('power'))).toBeGreaterThan(made([]) * 1.8);
    const pull = (traits: Trait[]) => benchPull(shapedIn(blackHole, 'singularity-barrel', traits));
    expect(pull(['power'])).toBeCloseTo(pull([]) * 1.15);
  });

  test('speed reaches whatever the legendary touches, and nothing else', () => {
    const shots = (x: number, traits: Trait[]) => {
      // A feeder and barrel, with a sunheart beside the feeder or out of reach.
      const gun = shapedIn(layout([['scatter-muzzle', 0, 0], ['feeder', 0, 1], ['sunheart', x, 1]], 8, 6), 'sunheart', traits);
      const sim = new Pipeline(gun, MODULES, TEST_SUIT);
      for (let i = 0; i < 3600; i++) sim.step(true);
      return sim.totals.shots;
    };
    expect(shots(1, five('speed')) / shots(1, [])).toBeCloseTo(1.5, 1);
    expect(shots(4, five('speed'))).toBe(shots(4, []));
  });

  test('with enough cooling, the strongest echoes are worth it', () => {
    const damage = (traits: Trait[]) => benchTest(shapedIn(phaseEcho, 'echo-chamber', traits), MODULES, SUITS.mid);
    expect(damage(['power', 'power', 'cooling', 'cooling', 'cooling']).damagePerSecond).toBeGreaterThan(damage([]).damagePerSecond * 1.08);
  });
});

function benchPull(build: Build): number {
  const sim = new Pipeline(build, MODULES, SUITS.mid);
  for (;;) for (const e of sim.step(true)) if (e.type === 'shot') return e.shot.pull;
}

test('every legendary goes in one kind of grid', () => {
  for (const id of LEGENDARIES) expect([worksIn(id, 'gun'), worksIn(id, 'shield')].filter(Boolean)).toHaveLength(1);
});
