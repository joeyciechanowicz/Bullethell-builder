import { EFFECT, ELEMENT_NAMES, type Element, type Trick } from './effects.ts';
import { HEAT_PER_DAMAGE } from './tuning.ts';
import { combined, direct, scaled, sum } from '../pipeline/packet.ts';
import { E, N, S, W, type Cell, type GridKind, type ModuleDef, type Packet, type Shot, type Work, type WorkContext } from '../pipeline/types.ts';

/** Reads a shape drawn with '#' for filled cells. */
function shape(...rows: string[]): Cell[] {
  return rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [{ x, y }] : [])));
}

/** How far `value` is from one end to the other, kept between 0 and 1. */
function between(from: number, to: number, value: number): number {
  return Math.max(0, Math.min(1, (value - from) / (to - from)));
}

const GENERATOR_CHARGE = 20;
const ACCELERATOR_VELOCITY = 0.25;
/** The furnace accelerator's boost, up to and from these temperatures. */
const FURNACE = { cool: 0.4, hot: 0.8, least: 0.1, most: 1 };
/** The resonator gives its full boost to packets this many steps apart, and none beyond the slowest. */
const RESONATOR = { fast: 8, slow: 20, velocity: 0.5 };
const COMPRESSOR_PACKETS = 3;
const IGNITER_HEAT = 5;
const WARHEAD_SHARE = 0.5;
const WARHEAD_HEAT = 0.15;
const ARC_SHARE = 0.3;
const ARC_HEAT = 0.2;
/** Heat from each packet that a trick is added to. */
const TRICK_HEAT = 1;
const CHILLER_CHILL = 6;
const CHILLER_HEAT = 2.5;
const MINE_SHARE = 0.65;
const NOVA_SHARE = 0.5;
const NOVA_RADIUS = 120;
/** Velocity above 1 that a rail shot needs for each enemy it goes through. */
const RAIL_VELOCITY = 0.25;
const RAIL_MOST = 8;
const DEFLECTOR_CHARGE = 4;
const DEFLECTOR_HEAT = 0.25;
const ABSORBER_CHARGE = 15;
/** Heat per point of damage, on top of what every module pays. */
const ABSORBER_HEAT = 1;
const REFLECTOR_HEAT = 0.75;
const SUNHEART_CHARGE = 40;
const SINGULARITY_PULL = 130;
/** Damage a phase link adds to each packet for every whole point of bonus. */
const LINK_DAMAGE = 40;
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
    gains: 'damage',
    feeder: { intervalTicks: 15, charge: 4 },
  },
  {
    id: 'heavy-feeder',
    name: 'Heavy feeder',
    description: 'Emits 1 big slug per second. Good against armour, and worth accelerating',
    cells: shape('##', '##'),
    inputs: [],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 9,
    idlePower: 3,
    heatCapacity: 80,
    venting: 6,
    gains: 'damage',
    feeder: { intervalTicks: 60, charge: 60 },
  },
  {
    id: 'heat-feeder',
    name: 'Heat feeder',
    description: 'Emits 4 slugs per second: half speed when cold, up to 4 times as fast when hot',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 3,
    heatCapacity: 50,
    venting: 2,
    gains: 'damage',
    feeder: { intervalTicks: 15, charge: 4, velocity: (t) => 0.5 + 3.5 * t },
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
    gains: 'damage',
    process: (p, { efficiency, bonus }) => ({
      ticks: 12,
      nominalDamage: GENERATOR_CHARGE,
      // New charge arrives at velocity 1, so it dilutes any speed the packet already had.
      outputs: [
        {
          ...p,
          charge: p.charge + GENERATOR_CHARGE * efficiency * bonus,
          momentum: p.momentum + GENERATOR_CHARGE * efficiency * bonus,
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
    gains: 'damage',
    process: (p, { efficiency, bonus }) => ({
      ticks: 8,
      // Better feeders and generators send bigger packets, which would overheat it if it didn't keep up.
      nominalDamage: (p.charge * ACCELERATOR_VELOCITY) / bonus,
      outputs: [{ ...p, momentum: p.momentum + p.charge * ACCELERATOR_VELOCITY * efficiency * bonus }],
    }),
  },
  {
    id: 'furnace-accelerator',
    name: 'Furnace accelerator',
    description: 'Adds 0.1 velocity when cool, rising to 1 at 80% heat',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 7,
    idlePower: 5,
    heatCapacity: 60,
    venting: 5,
    gains: 'damage',
    process: (p, { temperature, bonus }) => {
      const share = between(FURNACE.cool, FURNACE.hot, temperature);
      const added = p.charge * (FURNACE.least + (FURNACE.most - FURNACE.least) * share);
      // It makes no heat of its own. If it did, it would always run away or go cold.
      const heat = -added * HEAT_PER_DAMAGE;
      return { ticks: 8, nominalDamage: added, heat, outputs: [{ ...p, momentum: p.momentum + added * bonus }] };
    },
  },
  {
    id: 'resonator',
    name: 'Resonator',
    description: 'Adds up to 0.5 velocity to packets that arrive close together. Does nothing at under 3 a second',
    cells: shape('##'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 4,
    heatCapacity: 60,
    venting: 6,
    gains: 'damage',
    process: (p, { efficiency, sinceLast, bonus }) => {
      const added = p.charge * RESONATOR.velocity * between(RESONATOR.slow, RESONATOR.fast, sinceLast);
      return { ticks: 4, nominalDamage: added / bonus, outputs: [{ ...p, momentum: p.momentum + added * efficiency * bonus }] };
    },
  },
  {
    id: 'compressor',
    name: 'Compressor',
    description: 'Fuses 3 packets into one',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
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
    id: 'crossover',
    name: 'Crossover',
    description: 'Two lines cross in one cell. If either one jams, both do',
    cells: shape('#'),
    inputs: [
      { x: 0, y: 0, dir: S },
      { x: 0, y: 0, dir: W },
    ],
    outputs: [
      { x: 0, y: 0, dir: N },
      { x: 0, y: 0, dir: E },
    ],
    weight: 2,
    idlePower: 0,
    heatCapacity: 25,
    venting: 2,
    process: (p, { input }) => ({ ticks: 2, outputs: input === 0 ? [p, null] : [null, p] }),
  },
  {
    id: 'overflow-valve',
    name: 'Overflow valve',
    description: 'Turns packets aside when the way ahead is busy, so they skip it instead of jamming',
    cells: shape('#'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [
      { x: 0, y: 0, dir: N },
      { x: 0, y: 0, dir: E },
    ],
    weight: 2,
    idlePower: 1,
    heatCapacity: 25,
    venting: 2,
    overflowTicks: 2,
    process: (p) => ({ ticks: 2, outputs: [p, null] }),
  },
  {
    id: 'igniter',
    name: 'Igniter',
    description: 'Removes heat from neighbours and adds twice as much burn to the packet',
    cells: shape('#.', '##'),
    inputs: [{ x: 1, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 4,
    heatCapacity: 75,
    venting: 4,
    gains: 'damage',
    process: (p, { bonus }) => ({ ticks: 8, outputs: [{ ...p }], drawHeat: IGNITER_HEAT * bonus }),
  },
  {
    id: 'warhead',
    name: 'Warhead',
    description: 'Turns half the direct damage into a blast around the first enemy hit. Weak against armour',
    cells: shape('##'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 7,
    idlePower: 3,
    heatCapacity: 50,
    venting: 5,
    process: (p) => {
      const turned = direct(p) * WARHEAD_SHARE;
      return { ticks: 8, heat: turned * WARHEAD_HEAT, outputs: [{ ...p, blast: p.blast + turned }] };
    },
  },
  {
    id: 'chiller',
    name: 'Chiller',
    description: 'Makes shots slow enemies down. Forces the heat into whatever it touches',
    cells: shape('#'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 5,
    idlePower: 3,
    heatCapacity: 40,
    venting: 3,
    process: (p) => ({ ticks: 6, outputs: [{ ...p, chill: p.chill + CHILLER_CHILL }], pushHeat: CHILLER_HEAT }),
  },
  {
    id: 'arc-coil',
    name: 'Arc coil',
    description: `Turns 30% of the direct damage into lightning. It ignores armour, and jumps to ${EFFECT.jumps} enemies nearby`,
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 4,
    heatCapacity: 50,
    venting: 5,
    gains: 'effect',
    process: (p, { bonus }) => {
      const turned = direct(p) * Math.min(1, ARC_SHARE * bonus);
      // Like every module, no hotter for being upgraded.
      return { ticks: 8, heat: direct(p) * ARC_SHARE * ARC_HEAT, outputs: [{ ...p, arc: p.arc + turned }] };
    },
  },
  trick('wildfire', 'wildfire', 'Wildfire', ['fire'], `Burning enemies that die set ${EFFECT.wildfireTargets} others on fire`),
  trick('brittle', 'brittle', 'Brittle', ['cold'], `Slowed enemies take ${100 * EFFECT.brittle}% more damage`),
  trick('plasma', 'plasma', 'Plasma', ['fire', 'shock'], 'Lightning sets fire to everyone it jumps to'),
  trick('napalm', 'napalm', 'Napalm', ['fire', 'blast'], 'Explosions leave burning ground behind'),
  trick('storm', 'storm', 'Storm', ['shock', 'blast'], `Every explosion throws lightning at ${EFFECT.stormArcs} enemies`),
  trick('shatter', 'shatter', 'Shatter', ['cold', 'blast'], 'Explosions hurt slowed enemies twice as much'),
  trick('superconductor', 'superconductor', 'Superconductor', ['cold', 'shock'], 'Lightning also slows, and jumps on from one slowed enemy to the next'),
  trick('thermal-shock', 'thermal', 'Thermal shock', ['fire', 'cold'], 'Hitting a slowed enemy deals all of its burn at once, and half as much again'),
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
    gains: 'damage',
    process: (p, { bonus }) => ({ ticks: 6, shot: shot(p, bonus, { pellets: 1, spread: 0.02, range: 1 }) }),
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
    gains: 'damage',
    process: (p, { bonus }) => ({ ticks: 3, shot: shot(p, bonus, { pellets: 5, spread: 0.7, range: 0.45 }) }),
  },
  {
    id: 'rail-barrel',
    name: 'Rail barrel',
    description: 'Every 0.25 velocity above 1 takes the shot through one more enemy. Long and heavy',
    cells: shape('#', '#', '#', '#'),
    inputs: [{ x: 0, y: 3, dir: S }],
    outputs: [],
    weight: 14,
    idlePower: 3,
    heatCapacity: 90,
    venting: 8,
    gains: 'damage',
    process: (p, { bonus }) => {
      // Rounded first, as four boosts of 0.25 can add up to a hair under 1.
      const steps = Math.floor((p.momentum / p.charge - 1) / RAIL_VELOCITY + 1e-6);
      const pierce = Math.max(0, Math.min(RAIL_MOST, steps));
      return { ticks: 8, shot: shot(p, bonus, { pellets: 1, spread: 0, range: 0.8, pierce }) };
    },
  },
  {
    id: 'nova-ring',
    name: 'Nova ring',
    description: 'Hits everything close around you at once, at half damage. Best when surrounded',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [],
    weight: 9,
    idlePower: 2,
    heatCapacity: 110,
    venting: 9,
    gains: 'damage',
    process: (p, { bonus }) => ({
      ticks: 8,
      shot: shot(p, NOVA_SHARE * bonus, { pellets: 1, spread: 0, range: 0, pulse: NOVA_RADIUS }),
    }),
  },
  {
    id: 'mine-layer',
    name: 'Mine layer',
    description: 'Drops shots as mines, at 65% damage. Enemies set them off, or they go off after 6 seconds',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [],
    weight: 5,
    idlePower: 1,
    heatCapacity: 50,
    venting: 5,
    gains: 'damage',
    process: (p, { bonus }) => ({ ticks: 6, shot: shot(p, MINE_SHARE * bonus, { pellets: 1, spread: 0, range: 0, mine: true }) }),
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
    id: 'heat-pipe',
    name: 'Heat pipe',
    description: 'Carries heat 8 times faster than touching does, from hot to cold. Gets rid of none itself',
    cells: shape('#', '#', '#'),
    inputs: [],
    outputs: [],
    weight: 2,
    idlePower: 0,
    heatCapacity: 60,
    venting: 0,
    conducts: 8,
  },
  {
    id: 'heat-sink',
    name: 'Heat sink',
    description: 'Soaks up a huge amount of heat, but takes minutes to shed it. Best for short fights',
    cells: shape('##', '##'),
    inputs: [],
    outputs: [],
    weight: 7,
    idlePower: 0,
    heatCapacity: 800,
    venting: 12,
    conducts: 2,
  },
  {
    id: 'heat-engine',
    name: 'Heat engine',
    description: 'Turns heat from neighbours over 50% into battery power',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [],
    weight: 5,
    idlePower: 0,
    heatCapacity: 50,
    venting: 4,
    heatEngine: { heatPerSecond: 24, energyPerHeat: 0.5, above: 0.5 },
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
    id: 'deflector',
    name: 'Deflector plate',
    description: 'Takes 4 off every hit, almost instantly. Stops small hits, but barely helps with big ones',
    cells: shape('##'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 5,
    idlePower: 2,
    heatCapacity: 60,
    venting: 8,
    gains: 'blocking',
    stopsHits: true,
    process: (p, { efficiency, bonus }) => absorb(p, DEFLECTOR_CHARGE * efficiency, bonus, 2, DEFLECTOR_HEAT),
  },
  {
    id: 'absorber',
    name: 'Absorber',
    description: 'Removes up to 15 damage from a hit and turns it into heat. Slow: 2 hits a second',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 5,
    idlePower: 3,
    heatCapacity: 60,
    venting: 6,
    gains: 'blocking',
    stopsHits: true,
    process: (p, { efficiency, bonus }) => absorb(p, ABSORBER_CHARGE * efficiency, bonus, 30, ABSORBER_HEAT),
  },
  {
    id: 'delay-coil',
    name: 'Delay coil',
    description: 'Holds up to 6 packets for 1.5 seconds each, to spread out a burst',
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
    gains: 'damage',
    stopsHits: true,
    process: (p, { bonus }) => ({
      ticks: 15,
      nominalDamage: p.charge,
      heat: p.charge * REFLECTOR_HEAT,
      shot: shot(p, bonus, { pellets: 1, spread: 0, range: 1 }),
    }),
  },
  {
    id: 'pulse-emitter',
    name: 'Pulse emitter',
    description: 'Stores damage absorbed by whatever it touches. At 40, it shoves nearby enemies away',
    cells: shape('##', '##'),
    inputs: [],
    outputs: [],
    weight: 8,
    idlePower: 4,
    heatCapacity: 80,
    venting: 6,
    pulse: { capacity: 40, radius: 170, heat: 12, energy: 8 },
  },
  {
    id: 'siphon',
    name: 'Siphon',
    description: 'Charges the battery with every hit absorbed by what it touches',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [],
    weight: 6,
    idlePower: 0,
    heatCapacity: 60,
    venting: 8,
    most: 1,
    siphon: { energyPerDamage: 1.5 },
    empowers: { by: 0.2, does: (times) => `Charges the battery ${20 * times}% more` },
  },
  {
    id: 'echo-chamber',
    name: 'Echo chamber',
    description: 'Every fourth packet comes out twice. None is ever echoed more than once',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 3,
    heatCapacity: 80,
    venting: 8,
    most: 1,
    echo: { every: 4 },
    empowers: { by: 0.3, does: (times) => `Echoes are ${30 * times}% stronger, and hotter` },
    process: (p) => ({ ticks: 4, outputs: [p] }),
  },
  {
    id: 'sunheart',
    name: 'Sunheart',
    description: 'Adds 40 charge and never overheats. Its heat goes into whatever it touches',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 14,
    idlePower: 8,
    heatCapacity: 100,
    venting: 0,
    most: 1,
    fireproof: true,
    conducts: 3,
    empowers: { by: 0.1, does: (times) => `Adds ${10 * times}% more charge` },
    process: (p, { efficiency, bonus }) => {
      const added = SUNHEART_CHARGE * efficiency * bonus;
      return { ticks: 12, nominalDamage: SUNHEART_CHARGE, outputs: [{ ...p, charge: p.charge + added, momentum: p.momentum + added }] };
    },
  },
  {
    id: 'singularity-barrel',
    name: 'Singularity barrel',
    description: 'Each shot drags everything near what it hits together. Made for blasts',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [],
    weight: 10,
    idlePower: 4,
    heatCapacity: 100,
    venting: 9,
    most: 1,
    empowers: { by: 0.15, does: (times) => `Drags from ${15 * times}% further, and faster` },
    process: (p, { bonus }) => ({ ticks: 6, shot: shot(p, 1, { pellets: 1, spread: 0.02, range: 0.9, pull: SINGULARITY_PULL * bonus }) }),
  },
  {
    id: 'phase-link',
    name: 'Phase link',
    description: 'Comes in two ends. Whatever goes into one comes out of the other',
    cells: shape('#'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 1,
    idlePower: 1,
    heatCapacity: 40,
    venting: 4,
    most: 2,
    linked: true,
    empowers: { by: 0.1, does: (times) => `Adds ${LINK_DAMAGE * 0.1 * times} damage, for heat and power` },
    process: (p, { bonus, efficiency }) => {
      const damage = LINK_DAMAGE * (bonus - 1);
      return { ticks: 2, nominalDamage: damage, outputs: [{ ...p, momentum: p.momentum + damage * efficiency }] };
    },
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

/** Does something with what a packet already carries. One is enough, as several on a line are as good as the best of them. */
function trick<Id extends string>(id: Id, does: Trick, name: string, needs: readonly Element[], effect: string) {
  // Those that need two elements are bigger.
  const size = needs.length;
  return {
    id,
    name,
    description: `Needs ${needs.map((n) => ELEMENT_NAMES[n]).join(' and ')}. ${effect}`,
    cells: size === 1 ? shape('#') : shape('#', '#'),
    inputs: [{ x: 0, y: size - 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 2 + 2 * size,
    idlePower: 2 + size,
    heatCapacity: 40 + 10 * size,
    venting: 7,
    gains: 'effect',
    needs,
    process: (p: Packet, { bonus }: WorkContext): Work => ({ ticks: 4, heat: TRICK_HEAT, outputs: [{ ...p, tricks: combined(p.tricks, { [does]: bonus }) }] }),
  } satisfies ModuleDef;
}

/** Takes up to `most` charge out of a packet for good. */
function absorb(p: Packet, most: number, bonus: number, ticks: number, heatPerDamage: number): Work {
  const absorbed = Math.min(p.charge, most * bonus);
  // An upgraded one blocks more for the same heat and power.
  const cost = absorbed / bonus;
  const left = scaled(p, 1 - absorbed / p.charge);
  return { ticks, nominalDamage: cost, heat: cost * heatPerDamage, absorbed, outputs: [left.charge > 0 ? left : null] };
}

type Barrel = Pick<Shot, 'pellets' | 'spread' | 'range'> & Partial<Pick<Shot, 'pierce' | 'mine' | 'pulse' | 'pull'>>;

/** `share` is how much of the packet's damage the barrel gets out of it. */
function shot(packet: Packet, share: number, barrel: Barrel): Shot {
  const { charge, momentum, burn, blast, chill, arc, tricks } = scaled(packet, share);
  const velocity = momentum / charge;
  return { damage: momentum, charge, velocity, burn, blast, chill, arc, tricks, pierce: 0, mine: false, pulse: 0, pull: 0, ...barrel };
}

export type ModuleId = (typeof defs)[number]['id'];

export const MODULES = Object.fromEntries<ModuleDef>(defs.map((d) => [d.id, d])) as Record<ModuleId, ModuleDef>;

const GUN_ONLY: ReadonlySet<string> = new Set<ModuleId>([
  'feeder',
  'heavy-feeder',
  'heat-feeder',
  'generator',
  'accelerator',
  'furnace-accelerator',
  'resonator',
  'igniter',
  'warhead',
  'chiller',
  'arc-coil',
  'wildfire',
  'brittle',
  'plasma',
  'napalm',
  'storm',
  'shatter',
  'superconductor',
  'thermal-shock',
  'long-barrel',
  'scatter-muzzle',
  'rail-barrel',
  'nova-ring',
  'mine-layer',
  'echo-chamber',
  'sunheart',
  'singularity-barrel',
  'phase-link',
  // Absorbers make more heat than the power they use, so in a shield hits would charge the battery.
  'heat-engine',
]);
const SHIELD_ONLY: ReadonlySet<string> = new Set<ModuleId>(['collector', 'deflector', 'absorber', 'reflector', 'pulse-emitter', 'siphon']);

/** One of a kind, and only ever found on bosses. */
export const LEGENDARIES: readonly ModuleId[] = (Object.keys(MODULES) as ModuleId[]).filter((id) => MODULES[id].most);

export const isLegendary = (module: ModuleId): boolean => LEGENDARIES.includes(module);

/** Whether a module can go in this kind of grid. Routing and cooling work in both. */
export function worksIn(module: string, kind: GridKind): boolean {
  return !(kind === 'gun' ? SHIELD_ONLY : GUN_ONLY).has(module);
}
