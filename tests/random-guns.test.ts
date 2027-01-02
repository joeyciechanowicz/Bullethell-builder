import { expect, it } from 'vitest';
import { LEGENDARIES, MODULES, type ModuleId, worksIn } from '../src/sim/content/modules.ts';
import {
  BURN_PER_HEAT,
  COOL_EFFICIENCY,
  ENERGY_PER_DAMAGE,
  GUN_GRIDS,
  JAM_TICKS,
  SUITS,
  TICKS_PER_SECOND,
} from '../src/sim/content/tuning.ts';
import { TRAIT_IDS } from '../src/sim/content/traits.ts';
import { checkPlacement, compileGrid, placeShape } from '../src/sim/pipeline/grid.ts';
import { Pipeline } from '../src/sim/pipeline/pipeline.ts';
import type { Build, Placement, Rotation } from '../src/sim/pipeline/types.ts';
import { createRandom } from '../src/sim/random.ts';
import { layout, loopGun, TEST_SUIT } from './helpers.ts';

const GUNS = 400;
const SECONDS = 40;
const IDS = (Object.keys(MODULES) as ModuleId[]).filter((id) => worksIn(id, 'gun'));
/** Hot modules and the parts loops are made of come up more often. */
const PLUG_IN: ModuleId[] = [
  ...IDS, 'generator', 'generator', 'generator', 'accelerator', 'accelerator', 'merger', 'merger', 'gate',
  'conduit', 'conduit-left', 'conduit-right', 'conduit-right', 'conduit-right',
];
const ROTATIONS: Rotation[] = [0, 1, 2, 3];

const TEMPLATES = [
  loopGun(60),
  layout([['long-barrel', 2, 0], ['accelerator', 2, 3], ['feeder', 0, 5, 1], ['conduit-left', 2, 5, 1]], 8, 6),
  layout([['scatter-muzzle', 3, 0], ['accelerator', 3, 1], ['generator', 3, 3], ['feeder', 1, 5, 1], ['conduit-left', 3, 5, 1]], 8, 6),
];

/**
 * Half the guns grow outward from a feeder, mostly by plugging modules into open outputs.
 * The rest start as a working gun that gets damaged and extended at random.
 */
function randomGun(random: () => number): Build {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const build: Build = { ...pick(GUN_GRIDS), placements: [] };
  const tryPlace = (module: ModuleId, x: number, y: number, rotation: Rotation): boolean => {
    const placement: Placement = { id: `m${build.placements.length}`, module, x, y, rotation };
    if (module === 'gate') placement.config = { threshold: pick([5, 30, 60, 150, 1e9]), swapped: random() < 0.5 };
    if (!checkPlacement(build, placement, MODULES, TEST_SUIT).ok) return false;
    build.placements.push(placement);
    return true;
  };
  const anywhere = (module: ModuleId) =>
    tryPlace(module, Math.floor(random() * build.width), Math.floor(random() * build.height), pick(ROTATIONS));

  if (random() < 0.5) {
    while (!anywhere('feeder'));
  } else {
    const kept = pick(TEMPLATES).placements.filter(() => random() < 0.97);
    build.width = Math.max(8, build.width); // The templates need this much room.
    build.placements = kept.map((p, i) => ({ ...p, id: `m${i}`, config: { threshold: pick([5, 30, 100, 1e9]) } }));
  }
  for (let attempt = 0; attempt < 300; attempt++) {
    if (random() < 0.1) {
      anywhere(pick(IDS));
      continue;
    }
    const open = compileGrid(build, MODULES).flatMap((n) => n.shape.outputs.filter((_, i) => !n.links[i]));
    if (open.length === 0) continue;
    const out = pick(open);
    const module = pick(PLUG_IN);
    const rotation = pick(ROTATIONS);
    const inputs = placeShape(MODULES[module], { x: 0, y: 0, rotation }).inputs;
    if (inputs.length === 0) continue;
    const input = pick(inputs);
    const target = { x: out.x + [0, 1, 0, -1][out.dir], y: out.y + [-1, 0, 1, 0][out.dir] };
    if (input.dir === (out.dir + 2) % 4) tryPlace(module, target.x - input.x, target.y - input.y, rotation);
  }
  return build;
}

it(`${GUNS} random guns never freeze, break or create free damage`, () => {
  const suits = Object.values(SUITS);
  const seen = { checked: 0, fired: 0, looped: 0, burst: 0, overheated: 0 };

  for (let seed = 0; seed < GUNS; seed++) {
    const build = randomGun(createRandom(seed));
    // Legendaries come with upgrades, chosen apart so the guns themselves stay as they were.
    const chance = createRandom(seed + 1e6);
    const traits = LEGENDARIES.map((id) => [id, Array.from({ length: 5 }, () => TRAIT_IDS[Math.floor(chance() * TRAIT_IDS.length)])] as const);
    for (const p of build.placements) p.traits = traits.find(([id]) => id === p.module)?.[1];
    const suit = suits[seed % suits.length];
    const sim = new Pipeline(build, MODULES, suit);
    const label = `seed ${seed}`;
    const stuckFor = new Map<string, number>();
    const progressAt = new Map<string, number>();
    let overheated = false;

    for (let tick = 0; tick < SECONDS * TICKS_PER_SECOND; tick++) {
      sim.step(true);
      for (const s of sim.status()) {
        overheated ||= s.overheated;
        if (MODULES[s.module as ModuleId].feeder) continue;
        // Unless it is cooling down, a module must finish its work or shed its packet.
        const moved = s.state === 'idle' || s.progress !== progressAt.get(s.placementId);
        const stuck = moved || s.overheated ? 0 : (stuckFor.get(s.placementId) ?? 0) + 1;
        if (stuck > JAM_TICKS + 1) expect.fail(`${label}: ${s.placementId} froze at tick ${tick}`);
        stuckFor.set(s.placementId, stuck);
        progressAt.set(s.placementId, s.progress);
        if (!Number.isFinite(s.temperature) || s.temperature < 0) expect.fail(`${label}: bad temperature`);
      }
    }

    const t = sim.totals;
    const has = (id: ModuleId) => build.placements.some((p) => p.module === id);
    // Amplifiers do more with the same power, just as better modules do, and it adds up along the way.
    if (!has('amplifier')) {
      const best = Math.max(1, ...compileGrid(build, MODULES).filter((n) => n.def.id === 'sunheart').map((n) => n.def.bonus ?? 1));
      const ceiling = t.slugDamage + t.echoedDamage + (t.energyUsed / ENERGY_PER_DAMAGE) * COOL_EFFICIENCY * best;
      const twin = has('twin-mount') ? 1 + MODULES['twin-mount'].twins! : 1;
      expect(t.damageFired, `${label}: free damage`).toBeLessThanOrEqual(ceiling * twin + 1e-6);
      expect(t.burnFired, `${label}: free burn`).toBeLessThanOrEqual((t.heatMade * BURN_PER_HEAT + t.echoedBurn) * twin + 1e-6);
      seen.checked++;
    }
    expect(t.energyUsed, `${label}: free energy`).toBeLessThanOrEqual(
      suit.batteryCapacity + suit.recharge * SECONDS + t.energyMade + 1e-6,
    );
    expect(t.energyMade, `${label}: energy from nothing`).toBeLessThanOrEqual(t.heatMade / 2 + 1e-6);

    if (t.shots > 0) seen.fired++;
    if (t.bursts > 0) seen.burst++;
    if (overheated) seen.overheated++;
    if (hasLoop(build)) seen.looped++;
  }

  // Guard against the generator quietly producing only trivial guns.
  expect(seen.checked).toBeGreaterThan(200);
  expect(seen.fired).toBeGreaterThan(150);
  expect(seen.looped).toBeGreaterThan(30);
  expect(seen.burst).toBeGreaterThan(100);
  expect(seen.overheated).toBeGreaterThan(15);
}, 60_000);

function hasLoop(build: Build): boolean {
  const nodes = compileGrid(build, MODULES);
  const reaches = (from: number, goal: number, visited = new Set<number>()): boolean =>
    nodes[from].links.some((l) => {
      if (!l || visited.has(l.to)) return false;
      visited.add(l.to);
      return l.to === goal || reaches(l.to, goal, visited);
    });
  return nodes.some((_, i) => reaches(i, i));
}
