import type { Build, GridKind, ModuleConfig, Rotation } from '../pipeline/types.ts';
import { gradeOf, type Tier } from './loot.ts';
import type { ModuleId } from './modules.ts';
import { STAGE_GRIDS, type SUITS } from './tuning.ts';

type Entry = [module: ModuleId, x: number, y: number, rotation?: Rotation, config?: ModuleConfig];

function on(kind: GridKind, stage: keyof typeof SUITS, ...entries: Entry[]): Pick<Starter, 'suit' | 'build'> {
  const build = {
    ...STAGE_GRIDS[stage][kind],
    placements: entries.map(([module, x, y, rotation = 0, config], i) => ({
      id: `m${i + 1}`,
      module,
      x,
      y,
      rotation,
      ...(config && { config }),
    })),
  };
  return { suit: stage, build };
}

export interface Starter {
  name: string;
  hint: string;
  suit: keyof typeof SUITS;
  build: Build;
  /** The module whose breakthrough it is built around. Without that it is hardly a gun. */
  needs?: { module: ModuleId; tier: Exclude<Tier, 'common'> };
}

/** The grade a module has to reach for a build to come into its own. */
export const gradeNeeded = ({ tier }: NonNullable<Starter['needs']>): number => gradeOf(tier);

export const STARTERS: readonly Starter[] = [
  {
    name: 'Simple repeater',
    hint: 'No cooling',
    ...on(
      'gun',
      'early',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['generator', 3, 3],
      ['accelerator', 3, 1],
      ['scatter-muzzle', 3, 0],
    ),
  },
  {
    name: 'Twin charge',
    hint: 'Splitter before the generator',
    ...on(
      'gun',
      'early',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['splitter', 2, 3],
      ['generator', 2, 1],
      ['generator', 4, 1],
      ['scatter-muzzle', 2, 0],
      ['scatter-muzzle', 4, 0],
    ),
  },
  {
    name: 'Burner',
    hint: 'Igniter cools the generator',
    ...on(
      'gun',
      'early',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['generator', 3, 3],
      ['igniter', 2, 1],
      ['scatter-muzzle', 2, 0],
    ),
  },
  {
    name: 'Cooled loop',
    hint: 'Loops up to 60 charge',
    ...on(
      'gun',
      'mid',
      ['feeder', 0, 5, 1],
      ['conduit-left', 2, 5, 1],
      ['merger', 2, 3],
      ['generator', 3, 1],
      ['conduit-right', 3, 0],
      ['accelerator', 4, 0, 1],
      ['gate', 6, 0, 1, { threshold: 60 }],
      ['scatter-muzzle', 7, 0, 1],
      ['conduit', 6, 1, 2],
      ['conduit', 6, 2, 2],
      ['conduit', 6, 3, 2],
      ['conduit', 6, 4, 2],
      ['conduit-right', 6, 5, 2],
      ['conduit', 5, 5, 3],
      ['conduit-right', 4, 5, 3],
      ['coolant-pump', 5, 1],
    ),
  },
  {
    name: 'Plasma coil',
    hint: 'Fire + lightning',
    ...on(
      'gun',
      'mid',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['generator', 3, 3],
      ['igniter', 2, 1],
      ['conduit-right', 2, 0],
      ['arc-coil', 3, 0, 1],
      ['plasma', 5, 0, 1],
      ['scatter-muzzle', 7, 0, 1],
    ),
  },
  {
    name: 'Firebomber',
    hint: 'Fire + blast',
    ...on(
      'gun',
      'mid',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['generator', 3, 3],
      ['igniter', 2, 1],
      ['conduit-right', 2, 0],
      ['warhead', 3, 0, 1],
      ['napalm', 4, 0, 1],
      ['scatter-muzzle', 6, 0, 1],
    ),
  },
  {
    name: 'Cold snap',
    hint: 'Fire + cold',
    ...on(
      'gun',
      'mid',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['generator', 3, 3],
      ['igniter', 2, 1],
      ['conduit-right', 2, 0],
      ['chiller', 3, 0, 1],
      ['thermal-shock', 4, 0, 1],
      ['scatter-muzzle', 6, 0, 1],
    ),
  },
  {
    name: 'Plasma loop',
    hint: 'Loop, fire + lightning',
    ...on(
      'gun',
      'late',
      ['feeder', 0, 7, 1],
      ['conduit-left', 2, 7, 1],
      ['merger', 2, 5],
      ['generator', 3, 3],
      ['igniter', 2, 1],
      ['conduit-right', 2, 0],
      ['accelerator', 3, 0, 1],
      ['conduit', 5, 0, 1],
      ['gate', 6, 0, 1, { threshold: 40 }],
      ['conduit', 6, 1, 2],
      ['conduit', 6, 2, 2],
      ['conduit', 6, 3, 2],
      ['conduit', 6, 4, 2],
      ['conduit', 6, 5, 2],
      ['conduit', 6, 6, 2],
      ['conduit-right', 6, 7, 2],
      ['conduit', 5, 7, 3],
      ['conduit-right', 4, 7, 3],
      ['coolant-pump', 5, 3],
      ['conduit-right', 7, 0, 1],
      ['arc-coil', 7, 1, 2],
      ['plasma', 7, 3, 2],
      ['scatter-muzzle', 7, 5, 2],
    ),
  },
  {
    name: 'Storm loop',
    hint: 'Loop, blast + lightning',
    ...on(
      'gun',
      'late',
      ['feeder', 0, 5, 1],
      ['conduit-left', 2, 5, 1],
      ['merger', 2, 3],
      ['generator', 3, 1],
      ['conduit-right', 3, 0],
      ['accelerator', 4, 0, 1],
      ['gate', 6, 0, 1, { threshold: 60 }],
      ['conduit', 6, 1, 2],
      ['conduit', 6, 2, 2],
      ['conduit', 6, 3, 2],
      ['conduit', 6, 4, 2],
      ['conduit-right', 6, 5, 2],
      ['conduit', 5, 5, 3],
      ['conduit-right', 4, 5, 3],
      ['coolant-pump', 5, 1],
      ['warhead', 7, 0, 1],
      ['conduit-right', 8, 0, 1],
      ['arc-coil', 8, 1, 2],
      ['storm', 8, 3, 2],
      ['radiator', 7, 2],
      ['scatter-muzzle', 8, 5, 2],
    ),
  },
  {
    name: 'Rail needle',
    hint: '3 accelerators, piercing',
    ...on(
      'gun',
      'mid',
      ['feeder', 0, 5, 1],
      ['conduit-left', 2, 5, 1],
      ['generator', 2, 3],
      ['accelerator', 2, 1],
      ['conduit-right', 2, 0],
      ['accelerator', 3, 0, 1],
      ['accelerator', 5, 0, 1],
      ['conduit-right', 7, 0, 1],
      ['rail-barrel', 7, 1, 2],
      ['radiator', 4, 3],
    ),
  },
  {
    name: 'Frost nova',
    hint: 'Cold, close range',
    ...on(
      'gun',
      'mid',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['generator', 3, 3],
      ['chiller', 3, 2],
      ['nova-ring', 3, 0],
      ['radiator', 2, 1],
      ['radiator', 5, 3],
    ),
  },
  {
    name: 'Mine runner',
    hint: 'Mines',
    ...on('gun', 'early', ['feeder', 1, 5, 1], ['conduit-left', 3, 5, 1], ['generator', 3, 3], ['mine-layer', 3, 1], ['radiator', 5, 3]),
  },
  {
    name: 'Hammer',
    hint: 'Heavy slugs',
    ...on(
      'gun',
      'mid',
      ['heavy-feeder', 0, 4],
      ['accelerator', 0, 2],
      ['conduit-right', 0, 1],
      ['accelerator', 1, 1, 1],
      ['accelerator', 3, 1, 1],
      ['long-barrel', 5, 1, 1],
    ),
  },
  {
    name: 'Furnace',
    hint: 'Stronger when hot',
    ...on(
      'gun',
      'mid',
      ['heat-feeder', 1, 3, 2],
      ['conduit-left', 1, 5, 2],
      ['conduit-left', 2, 5, 1],
      ['generator', 2, 3],
      ['furnace-accelerator', 2, 1],
      ['scatter-muzzle', 2, 0],
    ),
  },
  {
    name: 'Twin resonator',
    hint: '2 lines into a resonator',
    ...on(
      'gun',
      'mid',
      ['feeder', 0, 0, 1],
      ['generator', 2, 0, 1],
      ['feeder', 0, 2, 1],
      ['generator', 2, 2, 1],
      ['merger', 4, 0, 1],
      ['resonator', 6, 1, 1],
      ['scatter-muzzle', 7, 1, 1],
      ['coolant-pump', 5, 2],
      ['radiator', 0, 1, 1],
    ),
  },
  {
    name: 'Recycler',
    hint: '4 generators, 2 heat engines',
    ...on(
      'gun',
      'mid',
      ['feeder', 0, 0, 1],
      ['generator', 2, 0, 1],
      ['generator', 4, 0, 1],
      ['scatter-muzzle', 6, 0, 1],
      ['feeder', 0, 4, 1],
      ['generator', 2, 4, 1],
      ['generator', 4, 4, 1],
      ['scatter-muzzle', 6, 4, 1],
      ['heat-engine', 2, 2, 0],
      ['heat-engine', 3, 2, 0],
      ['heat-engine', 4, 2, 0],
    ),
  },
];

/** What everyone sets out with the first time. */
export const FIRST_GUN: Starter = {
  name: 'Cooled repeater',
  hint: 'Simple repeater + radiator',
  ...on(
    'gun',
    'early',
    ['feeder', 1, 5, 1],
    ['conduit-left', 3, 5, 1],
    ['generator', 3, 3],
    ['accelerator', 3, 1],
    ['scatter-muzzle', 3, 0],
    ['radiator', 2, 3],
  ),
};

/** Guns that only one breakthrough makes worth building. They are goals to work towards. */
export const BREAKTHROUGH_GUNS: readonly Starter[] = [
  {
    name: 'Double charge',
    hint: '2 generators, no cooling',
    needs: { module: 'generator', tier: 'rare' },
    ...on('gun', 'early', ['feeder', 1, 5, 1], ['conduit-left', 3, 5, 1], ['generator', 3, 3], ['generator', 3, 1], ['scatter-muzzle', 3, 0]),
  },
  {
    name: 'Twin stream',
    hint: '2 lines, no generator',
    needs: { module: 'feeder', tier: 'rare' },
    ...on(
      'gun',
      'early',
      ['feeder', 1, 4],
      ['accelerator', 1, 2],
      ['scatter-muzzle', 1, 1],
      ['feeder', 4, 4],
      ['accelerator', 4, 2],
      ['scatter-muzzle', 4, 1],
    ),
  },
  {
    name: 'Spark tree',
    hint: 'All damage from splitting',
    needs: { module: 'splitter', tier: 'rare' },
    ...on(
      'gun',
      'early',
      ['feeder', 2, 5, 3],
      ['conduit-right', 1, 5, 3],
      ['splitter', 0, 3],
      ['scatter-muzzle', 0, 2],
      ['splitter', 1, 1],
      ['scatter-muzzle', 1, 0],
      ['scatter-muzzle', 3, 0],
    ),
  },
  {
    name: 'Lone spark',
    hint: 'Plasma, no igniter',
    needs: { module: 'plasma', tier: 'rare' },
    ...on(
      'gun',
      'mid',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['generator', 3, 3],
      ['arc-coil', 3, 1],
      ['conduit-right', 3, 0],
      ['plasma', 4, 0, 1],
      ['scatter-muzzle', 6, 0, 1],
      ['radiator', 2, 3],
    ),
  },
  {
    name: 'Torches',
    hint: '2 igniters, no heat',
    needs: { module: 'igniter', tier: 'epic' },
    ...on(
      'gun',
      'early',
      ['feeder', 1, 4],
      ['igniter', 0, 2],
      ['scatter-muzzle', 0, 1],
      ['feeder', 4, 4],
      ['igniter', 3, 2],
      ['scatter-muzzle', 3, 1],
    ),
  },
];

export const STARTER_SHIELDS: readonly Starter[] = [
  {
    name: 'Basic shield',
    hint: 'Absorber',
    ...on('shield', 'early', ['collector', 1, 4], ['absorber', 1, 2], ['radiator', 2, 2]),
  },
  {
    name: 'Layered shield',
    hint: 'Plate, then absorber',
    ...on('shield', 'early', ['collector', 1, 4], ['deflector', 1, 3], ['absorber', 1, 1], ['radiator', 2, 1]),
  },
  {
    name: 'Shockwave shield',
    hint: 'Pushes enemies away',
    ...on(
      'shield',
      'mid',
      ['collector', 2, 5],
      ['deflector', 2, 4],
      ['absorber', 2, 2],
      ['pulse-emitter', 3, 2],
      ['radiator', 1, 2],
    ),
  },
  {
    name: 'Mirror shield',
    hint: 'Reflects hits',
    ...on('shield', 'early', ['collector', 1, 4], ['reflector', 1, 2]),
  },
  {
    name: 'Split shield',
    hint: 'Halves big hits',
    ...on(
      'shield',
      'mid',
      ['collector', 2, 5],
      ['splitter', 1, 3],
      ['absorber', 1, 1],
      ['absorber', 3, 1],
      ['radiator', 2, 1],
    ),
  },
];

/** What legendaries can do, to try in the test lab. */
export const SHOWCASES: Readonly<Record<GridKind, readonly Starter[]>> = {
  gun: [
    {
      name: 'Black hole',
      hint: 'Singularity + blast',
      ...on(
        'gun',
        'mid',
        ['feeder', 0, 5, 1],
        ['conduit-left', 2, 5, 1],
        ['generator', 2, 3],
        ['warhead', 2, 2],
        ['singularity-barrel', 2, 0],
        ['radiator', 1, 3],
        ['radiator', 4, 3],
      ),
    },
    {
      name: 'Sun engine',
      hint: 'Sunheart + heat engines',
      ...on(
        'gun',
        'mid',
        ['feeder', 0, 5, 1],
        ['conduit-left', 2, 5, 1],
        ['sunheart', 2, 3],
        ['accelerator', 2, 1],
        ['scatter-muzzle', 2, 0],
        ['heat-engine', 1, 3],
        ['heat-engine', 4, 3],
        ['heat-engine', 3, 5, 1],
      ),
    },
    {
      name: 'Phase echo',
      hint: 'Phase link loop + echo',
      ...on(
        'gun',
        'mid',
        ['feeder', 0, 5, 1],
        ['conduit-left', 2, 5, 1],
        ['merger', 2, 3],
        ['generator', 3, 1],
        ['conduit-right', 3, 0],
        ['accelerator', 4, 0, 1],
        ['gate', 6, 0, 1, { threshold: 60 }],
        ['phase-link', 6, 1, 2],
        ['phase-link', 4, 5],
        ['conduit-right', 7, 0, 1],
        ['echo-chamber', 7, 1, 2],
        ['scatter-muzzle', 7, 3, 2],
        ['coolant-pump', 5, 1],
      ),
    },
  ],
  shield: [
    {
      name: 'Siphon shield',
      hint: 'Charges the battery',
      ...on('shield', 'early', ['collector', 1, 4], ['deflector', 1, 3], ['absorber', 1, 1], ['siphon', 2, 1], ['radiator', 0, 1]),
    },
  ],
};

export const ALL_STARTERS: Readonly<Record<GridKind, readonly Starter[]>> = {
  gun: [FIRST_GUN, ...STARTERS, ...BREAKTHROUGH_GUNS],
  shield: STARTER_SHIELDS,
};
