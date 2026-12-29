import { E, N, S, W, type Cell, type GridKind, type ModuleDef, type Packet } from '../pipeline/types.ts';

/** Reads a shape drawn with '#' for filled cells. */
function shape(...rows: string[]): Cell[] {
  return rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [{ x, y }] : [])));
}

function scaled(p: Packet, by: number): Packet {
  return { charge: p.charge * by, momentum: p.momentum * by, burn: p.burn * by };
}

function sum(packets: readonly Packet[]): Packet {
  const total = { charge: 0, momentum: 0, burn: 0 };
  for (const p of packets) {
    total.charge += p.charge;
    total.momentum += p.momentum;
    total.burn += p.burn;
  }
  return total;
}

const GENERATOR_CHARGE = 20;
const ACCELERATOR_VELOCITY = 0.25;
const COMPRESSOR_PACKETS = 3;
const IGNITER_HEAT = 5;
const ABSORBER_CHARGE = 15;
/** Heat per point of damage, on top of what every module pays. */
const ABSORBER_HEAT = 1;
const REFLECTOR_HEAT = 0.75;
export const DEFAULT_GATE_THRESHOLD = 40;

/** Unrotated modules point up: packets enter from the south and leave to the north. */
const defs = [
  {
    id: 'feeder',
    name: 'Bullet feeder',
    description: 'Emits 4 slugs per second',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 2,
    heatCapacity: 50,
    venting: 4,
    feeder: { intervalTicks: 15, charge: 4 },
  },
  {
    id: 'generator',
    name: 'Explosion generator',
    description: 'Adds 20 charge. Runs very hot',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 12,
    idlePower: 6,
    heatCapacity: 100,
    venting: 8,
    process: (p, { efficiency }) => ({
      ticks: 12,
      nominalDamage: GENERATOR_CHARGE,
      // New charge arrives at velocity 1, so it dilutes any speed the packet already had.
      outputs: [
        {
          ...p,
          charge: p.charge + GENERATOR_CHARGE * efficiency,
          momentum: p.momentum + GENERATOR_CHARGE * efficiency,
        },
      ],
    }),
  },
  {
    id: 'accelerator',
    name: 'Accelerator',
    description: 'Adds 0.25 velocity',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 5,
    heatCapacity: 50,
    venting: 4,
    process: (p, { efficiency }) => ({
      ticks: 8,
      nominalDamage: p.charge * ACCELERATOR_VELOCITY,
      outputs: [{ ...p, momentum: p.momentum + p.charge * ACCELERATOR_VELOCITY * efficiency }],
    }),
  },
  {
    id: 'compressor',
    name: 'Compressor',
    description: 'Fuses 3 packets into one',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 10,
    idlePower: 4,
    heatCapacity: 100,
    venting: 8,
    process: (p, { held }) => {
      held.push(p);
      const full = held.length >= COMPRESSOR_PACKETS;
      return { ticks: 6, outputs: full ? [sum(held.splice(0))] : [] };
    },
  },
  {
    id: 'splitter',
    name: 'Splitter',
    description: 'Divides a packet between 2 outputs',
    cells: shape('###', '.#.'),
    inputs: [{ x: 1, y: 1, dir: S }],
    outputs: [
      { x: 0, y: 0, dir: N },
      { x: 2, y: 0, dir: N },
    ],
    weight: 4,
    idlePower: 1,
    heatCapacity: 60,
    venting: 8,
    process: (p) => ({ ticks: 4, outputs: [scaled(p, 0.5), scaled(p, 0.5)] }),
  },
  {
    id: 'merger',
    name: 'Merger',
    description: 'Joins 2 lines into 1, taking turns',
    cells: shape('.#.', '###'),
    inputs: [
      { x: 0, y: 1, dir: S },
      { x: 2, y: 1, dir: S },
    ],
    outputs: [{ x: 1, y: 0, dir: N }],
    weight: 4,
    idlePower: 1,
    heatCapacity: 60,
    venting: 8,
    process: (p) => ({ ticks: 4, outputs: [p] }),
  },
  {
    id: 'gate',
    name: 'Gate',
    description: 'Releases packets at or above a set charge and turns the rest aside',
    cells: shape('#'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [
      { x: 0, y: 0, dir: N },
      { x: 0, y: 0, dir: E },
    ],
    weight: 2,
    idlePower: 2,
    heatCapacity: 25,
    venting: 2,
    process: (p, { config }) => {
      const released = p.charge >= (config.threshold ?? DEFAULT_GATE_THRESHOLD);
      return { ticks: 2, outputs: released !== (config.swapped ?? false) ? [p, null] : [null, p] };
    },
  },
  {
    id: 'igniter',
    name: 'Igniter',
    description: 'Removes heat from neighbours and adds it to the packet as burn',
    cells: shape('#.', '##'),
    inputs: [{ x: 1, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 4,
    heatCapacity: 75,
    venting: 4,
    process: (p) => ({ ticks: 8, outputs: [{ ...p }], drawHeat: IGNITER_HEAT }),
  },
  {
    id: 'long-barrel',
    name: 'Long barrel',
    description: 'Fires accurately at long range',
    cells: shape('#', '#', '#'),
    inputs: [{ x: 0, y: 2, dir: S }],
    outputs: [],
    weight: 8,
    idlePower: 0,
    heatCapacity: 75,
    venting: 8,
    process: (p) => ({ ticks: 6, shot: shot(p, { pellets: 1, spread: 0.02, range: 1 }) }),
  },
  {
    id: 'scatter-muzzle',
    name: 'Scatter muzzle',
    description: 'Light, with short range and a wide spread',
    cells: shape('#'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [],
    weight: 2,
    idlePower: 0,
    heatCapacity: 25,
    venting: 3,
    process: (p) => ({ ticks: 3, shot: shot(p, { pellets: 5, spread: 0.7, range: 0.45 }) }),
  },
  {
    id: 'radiator',
    name: 'Radiator',
    description: 'Vents heat from whatever it touches',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [],
    weight: 4,
    idlePower: 0,
    heatCapacity: 50,
    venting: 40,
  },
  {
    id: 'coolant-pump',
    name: 'Coolant pump',
    description: 'Cools neighbours strongly, but uses power',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [],
    weight: 8,
    idlePower: 4,
    heatCapacity: 50,
    venting: 4,
    coolant: { heatPerSecond: 30, energyPerSecond: 8 },
  },
  {
    id: 'collector',
    name: 'Collector',
    description: 'Takes hits into the shield. Up to 6 can wait; more go straight to you',
    cells: shape('##'),
    inputs: [],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 4,
    idlePower: 1,
    heatCapacity: 50,
    venting: 4,
    collector: { queue: 6, intervalTicks: 4 },
  },
  {
    id: 'absorber',
    name: 'Absorber',
    description: 'Removes up to 15 damage from each hit and turns it into heat',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 5,
    idlePower: 3,
    heatCapacity: 60,
    venting: 6,
    stopsHits: true,
    process: (p, { efficiency }) => {
      const absorbed = Math.min(p.charge, ABSORBER_CHARGE * efficiency);
      const left = scaled(p, 1 - absorbed / p.charge);
      return {
        ticks: 12,
        nominalDamage: absorbed,
        heat: absorbed * ABSORBER_HEAT,
        absorbed,
        outputs: [left.charge > 0 ? left : null],
      };
    },
  },
  {
    id: 'delay-coil',
    name: 'Delay coil',
    description: 'Holds up to 6 hits for 1.5 seconds each, to spread out a burst',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 2,
    heatCapacity: 60,
    venting: 8,
    delay: { ticks: 90, capacity: 6 },
  },
  {
    id: 'reflector',
    name: 'Reflector',
    description: 'Fires what is left of a hit at the nearest enemy. Runs hot',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [],
    weight: 7,
    idlePower: 4,
    heatCapacity: 60,
    venting: 5,
    stopsHits: true,
    process: (p) => ({
      ticks: 15,
      nominalDamage: p.charge,
      heat: p.charge * REFLECTOR_HEAT,
      shot: shot(p, { pellets: 1, spread: 0, range: 1 }),
    }),
  },
  conduit('conduit', 'Conduit', N),
  conduit('conduit-right', 'Right-turn conduit', E),
  conduit('conduit-left', 'Left-turn conduit', W),
] as const satisfies ModuleDef[];

function conduit<Id extends string>(id: Id, name: string, exit: typeof N | typeof E | typeof W) {
  return {
    id,
    name,
    description: 'Carries packets across a gap',
    cells: shape('#'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: exit }],
    weight: 1,
    idlePower: 0,
    heatCapacity: 25,
    venting: 2,
    process: (p: Packet) => ({ ticks: 2, outputs: [p] }),
  } satisfies ModuleDef;
}

function shot(p: Packet, barrel: { pellets: number; spread: number; range: number }) {
  return { damage: p.momentum, charge: p.charge, velocity: p.momentum / p.charge, burn: p.burn, ...barrel };
}

export type ModuleId = (typeof defs)[number]['id'];

export const MODULES = Object.fromEntries<ModuleDef>(defs.map((d) => [d.id, d])) as Record<ModuleId, ModuleDef>;

const GUN_ONLY: ReadonlySet<string> = new Set<ModuleId>([
  'feeder',
  'generator',
  'accelerator',
  'igniter',
  'long-barrel',
  'scatter-muzzle',
]);
const SHIELD_ONLY: ReadonlySet<string> = new Set<ModuleId>(['collector', 'absorber', 'delay-coil', 'reflector']);

/** Whether a module can go in this kind of grid. Routing and cooling work in both. */
export function worksIn(module: string, kind: GridKind): boolean {
  return !(kind === 'gun' ? SHIELD_ONLY : GUN_ONLY).has(module);
}
