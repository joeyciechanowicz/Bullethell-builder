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
    hint: 'One line, no cooling. Watch it overheat, then fix it',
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
    hint: 'Splits each slug first, so the generator bonus applies twice',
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
    hint: 'An igniter cools the generator and turns its heat into burn',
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
    hint: 'Packets circle until the gate sees 60 charge',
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
    hint: 'Fire first, then lightning. Plasma needs both, and spreads the fire to everyone the lightning reaches',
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
    hint: 'Napalm turns fire and blast into burning ground. Lead them through it',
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
    hint: 'Sets them on fire, slows them, and then thermal shock deals all of the burn at once',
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
    hint: 'A loop for big shots, with the igniter inside it to gather fire. Lightning and plasma wait outside',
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
    hint: 'A cooled loop for big shots. Blast and lightning on the way out make a storm of each',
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
    hint: 'Three accelerators, so each shot goes through a whole line of enemies',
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
    hint: 'Cold shockwaves hit everything around you. Let them get close',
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
    hint: 'Leaves mines behind you, so keep moving and let them chase',
    ...on('gun', 'early', ['feeder', 1, 5, 1], ['conduit-left', 3, 5, 1], ['generator', 3, 3], ['mine-layer', 3, 1], ['radiator', 5, 3]),
  },
  {
    name: 'Hammer',
    hint: 'One big slug a second, made fast. Shrugs off armour, but slow against swarms',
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
    hint: 'No cooling, on purpose: the hotter it gets, the harder it hits',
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
    hint: 'Two lines meet, so packets arrive close enough together to resonate',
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
    hint: 'Four generators need more power than the suit has. Heat engines make some from their heat',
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
  hint: 'The simple repeater, with a radiator to keep the generator going',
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
    hint: 'Two generators in a row. Their safety valves do all the cooling',
    needs: { module: 'generator', tier: 'rare' },
    ...on('gun', 'early', ['feeder', 1, 5, 1], ['conduit-left', 3, 5, 1], ['generator', 3, 3], ['generator', 3, 1], ['scatter-muzzle', 3, 0]),
  },
  {
    name: 'Twin stream',
    hint: 'Two lines of heavy slugs. No generator, hardly any heat, and light enough to run with',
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
    hint: 'All of its damage comes from splitting. Uses next to no power',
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
    hint: 'Plasma without an igniter: lightning that burns everyone it jumps to',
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
    hint: 'Two pilot lights that need no heat to burn. Everything it touches goes up in flames',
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
    hint: 'Takes 15 off big hits, but a swarm is too quick for it',
    ...on('shield', 'early', ['collector', 1, 4], ['absorber', 1, 2], ['radiator', 2, 2]),
  },
  {
    name: 'Layered shield',
    hint: 'A plate stops small hits before they reach the slow absorber',
    ...on('shield', 'early', ['collector', 1, 4], ['deflector', 1, 3], ['absorber', 1, 1], ['radiator', 2, 1]),
  },
  {
    name: 'Shockwave shield',
    hint: 'Stores what it blocks, then throws everything near you back',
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
    hint: 'Sends hits back at the nearest enemy, until it gets too hot',
    ...on('shield', 'early', ['collector', 1, 4], ['reflector', 1, 2]),
  },
  {
    name: 'Split shield',
    hint: 'Halves each hit first, so big ones are absorbed twice',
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
      hint: 'The singularity barrel drags a crowd together, and the next blast hits all of it',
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
      hint: 'Heat engines all around the Sunheart turn what it throws off back into power',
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
      hint: 'A loop closed by the phase link instead of conduits, with an echo on the way out',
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
      hint: 'Every hit it stops helps to pay for your next shots',
      ...on('shield', 'early', ['collector', 1, 4], ['deflector', 1, 3], ['absorber', 1, 1], ['siphon', 2, 1], ['radiator', 0, 1]),
    },
  ],
};

export const ALL_STARTERS: Readonly<Record<GridKind, readonly Starter[]>> = {
  gun: [FIRST_GUN, ...STARTERS, ...BREAKTHROUGH_GUNS],
  shield: STARTER_SHIELDS,
};
