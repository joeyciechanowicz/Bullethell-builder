import { EFFECT, ELEMENT_NAMES, type Element, type Mix, type Trick } from './effects.ts';
import { BREAKTHROUGHS } from './breakthroughs.ts';
import { BURN_PER_HEAT, HEAT_PER_DAMAGE } from './tuning.ts';
import { combined, direct, edge, scaled, sum } from '../pipeline/packet.ts';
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
    description: '4 slugs/s',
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
    description: '1 heavy slug/s',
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
    description: '4 slugs/s. ×0.5 when cold, up to ×4 when hot',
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
    description: '+20 charge. Very hot',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 12,
    idlePower: 6,
    heatCapacity: 100,
    venting: 8,
    gains: 'damage',
    stats: { charge: GENERATOR_CHARGE },
    // New charge arrives at velocity 1, so it dilutes any speed the packet already had.
    process: (p, { efficiency, bonus, stats }) => ({
      ticks: 12,
      nominalDamage: GENERATOR_CHARGE,
      outputs: [charged(p, stats.charge * efficiency * bonus, GENERATOR_CHARGE * efficiency)],
    }),
  },
  {
    id: 'accelerator',
    name: 'Accelerator',
    description: '+0.25 velocity',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 5,
    heatCapacity: 50,
    venting: 4,
    gains: 'damage',
    stats: { velocity: ACCELERATOR_VELOCITY, heat: 1 },
    process: (p, { efficiency, bonus, stats }) => {
      const work = p.cost * ACCELERATOR_VELOCITY;
      return {
        ticks: 8,
        nominalDamage: work,
        heat: work * HEAT_PER_DAMAGE * (stats.heat - 1),
        outputs: [{ ...p, momentum: p.momentum + p.charge * stats.velocity * efficiency * bonus }],
      };
    },
  },
  {
    id: 'furnace-accelerator',
    name: 'Furnace accelerator',
    description: '+0.1 velocity when cool, up to +1 at 80% heat',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 7,
    idlePower: 5,
    heatCapacity: 60,
    venting: 5,
    gains: 'damage',
    stats: FURNACE,
    process: (p, { temperature, bonus, stats }) => {
      const share = between(stats.cool, stats.hot, temperature);
      const velocity = stats.least + (stats.most - stats.least) * share;
      const work = p.cost * Math.min(FURNACE.most, velocity);
      // It makes no heat of its own. If it did, it would always run away or go cold.
      return { ticks: 8, nominalDamage: work, heat: -work * HEAT_PER_DAMAGE, outputs: [{ ...p, momentum: p.momentum + p.charge * velocity * bonus }] };
    },
  },
  {
    id: 'resonator',
    name: 'Resonator',
    description: 'Up to +0.5 velocity, above 3 packets/s',
    cells: shape('##'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 4,
    heatCapacity: 60,
    venting: 6,
    gains: 'damage',
    stats: RESONATOR,
    process: (p, { efficiency, sinceLast, bonus, stats }) => {
      const share = between(stats.slow, stats.fast, sinceLast);
      const added = p.charge * stats.velocity * share * efficiency * bonus;
      return { ticks: 4, nominalDamage: p.cost * RESONATOR.velocity * share, outputs: [{ ...p, momentum: p.momentum + added }] };
    },
  },
  {
    id: 'compressor',
    name: 'Compressor',
    description: 'Merges 3 packets into 1',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 4,
    heatCapacity: 100,
    venting: 8,
    stats: { dense: 0 },
    process: (p, { held, stats }) => {
      held.push(p);
      const full = held.length >= COMPRESSOR_PACKETS;
      return { ticks: 6, outputs: full ? [keeping(sum(held.splice(0)), 'dense', stats.dense)] : [] };
    },
  },
  {
    id: 'splitter',
    name: 'Splitter',
    description: 'Splits each packet between 2 outputs',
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
    stats: { spark: 0 },
    process: (p, { stats: { spark }, shield }) => {
      if (!shield) return { ticks: 4, outputs: [0, 1].map(() => charged(scaled(p, 0.5), spark)) };
      const absorbed = Math.min(p.charge, spark * 2);
      const half = absorbed < p.charge ? scaled(p, (1 - absorbed / p.charge) / 2) : null;
      return { ticks: 4, absorbed, outputs: [half, half && { ...half }] };
    },
  },
  {
    id: 'merger',
    name: 'Merger',
    description: '2 inputs, 1 output',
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
    stats: { velocity: 0 },
    process: (p, { stats }) => ({ ticks: 4, outputs: [{ ...p, momentum: p.momentum + p.charge * stats.velocity }] }),
  },
  {
    id: 'gate',
    name: 'Gate',
    description: 'Sends packets one way above a set charge, the other way below',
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
    stats: { surge: 0 },
    process: (p, { config, stats }) => {
      const released = p.charge >= (config.threshold ?? DEFAULT_GATE_THRESHOLD);
      const out = released ? keeping(p, 'surge', stats.surge) : p;
      return { ticks: 2, outputs: released !== (config.swapped ?? false) ? [out, null] : [null, out] };
    },
  },
  {
    id: 'crossover',
    name: 'Crossover',
    description: '2 lines cross. A jam in one blocks both',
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
    stats: { charged: 0 },
    process: (p, { input, stats }) => {
      const out = keeping(p, 'charged', stats.charged);
      return { ticks: 2, outputs: input === 0 ? [out, null] : [null, out] };
    },
  },
  {
    id: 'overflow-valve',
    name: 'Overflow valve',
    description: 'Diverts packets when the way ahead is busy',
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
    description: 'Turns heat from neighbours into burn, ×2',
    cells: shape('#.', '##'),
    inputs: [{ x: 1, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 4,
    heatCapacity: 75,
    venting: 4,
    gains: 'damage',
    stats: { burn: 0, burnPerHeat: BURN_PER_HEAT },
    process: (p, { bonus, stats }) => ({
      ticks: 8,
      outputs: [{ ...p, burn: p.burn + stats.burn * bonus }],
      drawHeat: IGNITER_HEAT * bonus,
      burnPerHeat: stats.burnPerHeat,
    }),
  },
  {
    id: 'warhead',
    name: 'Warhead',
    description: '50% of damage becomes a blast. Weak against armour',
    cells: shape('##'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 7,
    idlePower: 3,
    heatCapacity: 50,
    venting: 5,
    swells: 'wide',
    stats: { wide: 0, free: 0 },
    process: (p, { stats }) => {
      const turned = direct(p) * WARHEAD_SHARE;
      const out = { ...p, blast: p.blast + turned, momentum: p.momentum + turned * stats.free };
      return { ticks: 8, heat: turned * WARHEAD_HEAT * upkeep(p), outputs: [keeping(out, 'wide', stats.wide)] };
    },
  },
  {
    id: 'chiller',
    name: 'Chiller',
    description: 'Shots slow enemies. Heats neighbours',
    cells: shape('#'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 5,
    idlePower: 3,
    heatCapacity: 40,
    venting: 3,
    swells: 'chill',
    stats: { chill: CHILLER_CHILL, push: CHILLER_HEAT, shed: 0 },
    process: (p, { stats }) => ({ ticks: 6, outputs: [{ ...p, chill: p.chill + stats.chill }], pushHeat: stats.push, shedHeat: stats.shed }),
  },
  {
    id: 'arc-coil',
    name: 'Arc coil',
    description: `30% of damage becomes lightning. Ignores armour, jumps to ${EFFECT.jumps} enemies`,
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 4,
    heatCapacity: 50,
    venting: 5,
    gains: 'effect',
    stats: { forked: 0, free: 0 },
    process: (p, { bonus, stats }) => {
      const turned = direct(p) * Math.min(1, ARC_SHARE * bonus);
      const out = { ...p, arc: p.arc + turned, momentum: p.momentum + turned * stats.free };
      return { ticks: 8, heat: direct(p) * ARC_SHARE * ARC_HEAT * upkeep(p), outputs: [keeping(out, 'forked', stats.forked)] };
    },
  },
  trick('wildfire', 'wildfire', 'Wildfire', ['fire'], `Burning enemies ignite ${EFFECT.wildfireTargets} others on death`),
  trick('brittle', 'brittle', 'Brittle', ['cold'], `+${100 * EFFECT.brittle}% damage to slowed enemies`),
  trick('plasma', 'plasma', 'Plasma', ['fire', 'shock'], 'Lightning ignites'),
  trick('napalm', 'napalm', 'Napalm', ['fire', 'blast'], 'Explosions leave fire'),
  trick('storm', 'storm', 'Storm', ['shock', 'blast'], `Explosions arc to ${EFFECT.stormArcs} enemies`),
  trick('shatter', 'shatter', 'Shatter', ['cold', 'blast'], '×2 blast damage to slowed enemies'),
  trick('superconductor', 'superconductor', 'Superconductor', ['cold', 'shock'], 'Lightning slows, and chains between slowed enemies'),
  trick('thermal-shock', 'thermal', 'Thermal shock', ['fire', 'cold'], 'Hits on slowed enemies deal all their burn at once, ×1.5'),
  {
    id: 'long-barrel',
    name: 'Long barrel',
    description: 'Long range, accurate',
    cells: shape('#', '#', '#'),
    inputs: [{ x: 0, y: 2, dir: S }],
    outputs: [],
    weight: 8,
    idlePower: 0,
    heatCapacity: 75,
    venting: 8,
    gains: 'damage',
    stats: { pierce: 0, share: 1 },
    process: (p, { bonus, stats }) => ({ ticks: 6, shot: shot(p, bonus * stats.share, { pellets: 1, spread: 0.02, range: 1, pierce: stats.pierce }) }),
  },
  {
    id: 'scatter-muzzle',
    name: 'Scatter muzzle',
    description: 'Short range, wide spread',
    cells: shape('#'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [],
    weight: 2,
    idlePower: 0,
    heatCapacity: 25,
    venting: 3,
    gains: 'damage',
    stats: { range: 0.45, pierce: 0, share: 1 },
    process: (p, { bonus, stats }) => ({ ticks: 3, shot: shot(p, bonus * stats.share, { pellets: 5, spread: 0.7, range: stats.range, pierce: stats.pierce }) }),
  },
  {
    id: 'rail-barrel',
    name: 'Rail barrel',
    description: 'Pierces 1 more enemy per 0.25 velocity above 1',
    cells: shape('#', '#', '#', '#'),
    inputs: [{ x: 0, y: 3, dir: S }],
    outputs: [],
    weight: 14,
    idlePower: 3,
    heatCapacity: 90,
    venting: 8,
    gains: 'damage',
    stats: { step: RAIL_VELOCITY, most: RAIL_MOST, heavier: 0 },
    process: (p, { bonus, stats }) => {
      // Rounded first, as four boosts of 0.25 can add up to a hair under 1.
      const steps = Math.floor((p.momentum / p.charge - 1) / stats.step + 1e-6);
      const pierce = Math.max(0, Math.min(stats.most, steps));
      return { ticks: 8, shot: shot(p, bonus * (1 + stats.heavier * pierce), { pellets: 1, spread: 0, range: 0.8, pierce }) };
    },
  },
  {
    id: 'nova-ring',
    name: 'Nova ring',
    description: 'Hits everything nearby. 50% damage',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [],
    weight: 9,
    idlePower: 2,
    heatCapacity: 110,
    venting: 9,
    gains: 'damage',
    stats: { share: NOVA_SHARE, radius: NOVA_RADIUS },
    process: (p, { bonus, stats }) => ({
      ticks: 8,
      shot: shot(p, stats.share * bonus, { pellets: 1, spread: 0, range: 0, pulse: stats.radius }),
    }),
  },
  {
    id: 'mine-layer',
    name: 'Mine layer',
    description: 'Drops mines. 65% damage, 6 s fuse',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [],
    weight: 5,
    idlePower: 1,
    heatCapacity: 50,
    venting: 5,
    gains: 'damage',
    stats: { share: MINE_SHARE, wide: 0 },
    process: (p, { bonus, stats }) => ({
      ticks: 6,
      shot: shot(keeping(p, 'wide', stats.wide), stats.share * bonus, { pellets: 1, spread: 0, range: 0, mine: true }),
    }),
  },
  {
    id: 'radiator',
    name: 'Radiator',
    description: 'Cools neighbours',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [],
    weight: 4,
    idlePower: 0,
    heatCapacity: 50,
    venting: 40,
    gains: 'cooling',
  },
  {
    id: 'coolant-pump',
    name: 'Coolant pump',
    description: 'Cools neighbours fast',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [],
    weight: 8,
    idlePower: 4,
    heatCapacity: 50,
    venting: 4,
    gains: 'cooling',
    coolant: { heatPerSecond: 30, energyPerSecond: 8 },
  },
  {
    id: 'heat-pipe',
    name: 'Heat pipe',
    description: 'Moves heat between neighbours ×8 faster',
    cells: shape('#', '#', '#'),
    inputs: [],
    outputs: [],
    weight: 2,
    idlePower: 0,
    heatCapacity: 60,
    venting: 0,
    gains: 'cooling',
    conducts: 8,
  },
  {
    id: 'heat-sink',
    name: 'Heat sink',
    description: 'Stores a lot of heat. Cools slowly',
    cells: shape('##', '##'),
    inputs: [],
    outputs: [],
    weight: 7,
    idlePower: 0,
    heatCapacity: 800,
    venting: 12,
    gains: 'cooling',
    conducts: 2,
  },
  {
    id: 'heat-engine',
    name: 'Heat engine',
    description: 'Turns heat from neighbours above 50% into battery',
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
    description: 'Catches hits. Holds 6',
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
    description: '−4 damage per hit. Fast',
    cells: shape('##'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 5,
    idlePower: 2,
    heatCapacity: 60,
    venting: 8,
    gains: 'blocking',
    stopsHits: true,
    stats: { charge: DEFLECTOR_CHARGE, work: 1 },
    process: (p, { efficiency, bonus, stats }) => absorb(p, stats.charge * efficiency, bonus, 2, DEFLECTOR_HEAT * stats.work, stats.work),
  },
  {
    id: 'absorber',
    name: 'Absorber',
    description: '−15 damage per hit, turned into heat. 2 hits/s',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 5,
    idlePower: 3,
    heatCapacity: 60,
    venting: 6,
    gains: 'blocking',
    stopsHits: true,
    stats: { ticks: 30, heat: ABSORBER_HEAT, work: 1 },
    process: (p, { efficiency, bonus, stats }) => absorb(p, ABSORBER_CHARGE * efficiency, bonus, stats.ticks, stats.heat, stats.work),
  },
  {
    id: 'delay-coil',
    name: 'Delay coil',
    description: 'Holds up to 6 packets for 1.5 s',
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
    description: 'Fires leftover damage at the nearest enemy. Hot',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [],
    weight: 7,
    idlePower: 4,
    heatCapacity: 60,
    venting: 5,
    gains: 'damage',
    stopsHits: true,
    stats: { heat: REFLECTOR_HEAT, work: 1, share: 1 },
    process: (p, { bonus, stats }) => ({
      ticks: 15,
      nominalDamage: p.charge * stats.work,
      heat: p.charge * stats.heat,
      shot: shot(p, bonus * stats.share, { pellets: 1, spread: 0, range: 1 }),
    }),
  },
  {
    id: 'pulse-emitter',
    name: 'Pulse emitter',
    description: 'Stores damage absorbed by neighbours. Pushes enemies away at 40',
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
    id: 'overclocker',
    name: 'Overclocker',
    description: 'Neighbours work 25% faster, and get hotter',
    cells: shape('#'),
    inputs: [],
    outputs: [],
    weight: 3,
    idlePower: 1,
    heatCapacity: 50,
    venting: 4,
    haste: 0.25,
  },
  {
    id: 'amplifier',
    name: 'Amplifier',
    description: 'Neighbours are 15% stronger. Only one counts',
    cells: shape('#'),
    inputs: [],
    outputs: [],
    weight: 5,
    idlePower: 4,
    heatCapacity: 50,
    venting: 4,
    gains: 'effect',
    amplifies: 0.15,
  },
  {
    id: 'twin-mount',
    name: 'Twin mount',
    description: 'Barrels next to it fire a 2nd shot at 20% damage',
    cells: shape('#'),
    inputs: [],
    outputs: [],
    weight: 5,
    idlePower: 3,
    heatCapacity: 50,
    venting: 4,
    gains: 'effect',
    twins: 0.2,
  },
  {
    id: 'drill',
    name: 'Drill',
    description: 'Shots from barrels next to it pierce +1',
    cells: shape('#'),
    inputs: [],
    outputs: [],
    weight: 4,
    idlePower: 2,
    heatCapacity: 50,
    venting: 4,
    drills: 1,
  },
  {
    id: 'servo-legs',
    name: 'Servo legs',
    description: '+15% move speed',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [],
    weight: 3,
    idlePower: 2,
    heatCapacity: 50,
    venting: 4,
    gains: 'effect',
    stride: 0.15,
  },
  {
    id: 'plating',
    name: 'Plating',
    description: '−15% damage taken',
    cells: shape('##'),
    inputs: [],
    outputs: [],
    weight: 6,
    idlePower: 0,
    heatCapacity: 50,
    venting: 4,
    gains: 'effect',
    guard: 0.15,
  },
  {
    id: 'medkit',
    name: 'Medkit',
    description: '+12 health at each crate',
    cells: shape('##', '##'),
    inputs: [],
    outputs: [],
    weight: 2,
    idlePower: 0,
    heatCapacity: 50,
    venting: 4,
    gains: 'effect',
    mends: 12,
  },
  {
    id: 'siphon',
    name: 'Siphon',
    description: 'Hits absorbed by neighbours charge the battery',
    cells: shape('#', '#'),
    inputs: [],
    outputs: [],
    weight: 6,
    idlePower: 0,
    heatCapacity: 60,
    venting: 8,
    most: 1,
    siphon: { energyPerDamage: 1.5 },
    empowers: { by: 0.2, does: (times) => `+${20 * times}% battery charge` },
  },
  {
    id: 'echo-chamber',
    name: 'Echo chamber',
    description: 'Every 4th packet comes out twice',
    cells: shape('#', '#'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 6,
    idlePower: 3,
    heatCapacity: 80,
    venting: 8,
    most: 1,
    echo: { every: 4 },
    empowers: { by: 0.3, does: (times) => `+${30 * times}% echo strength and heat` },
    process: (p) => ({ ticks: 4, outputs: [p] }),
  },
  {
    id: 'sunheart',
    name: 'Sunheart',
    description: '+40 charge. Never overheats, but heats neighbours',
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
    empowers: { by: 0.1, does: (times) => `+${10 * times}% charge` },
    process: (p, { efficiency, bonus }) => {
      return { ticks: 12, nominalDamage: SUNHEART_CHARGE, outputs: [charged(p, SUNHEART_CHARGE * efficiency * bonus, SUNHEART_CHARGE * efficiency)] };
    },
  },
  {
    id: 'singularity-barrel',
    name: 'Singularity barrel',
    description: 'Shots pull enemies together',
    cells: shape('##', '##'),
    inputs: [{ x: 0, y: 1, dir: S }],
    outputs: [],
    weight: 10,
    idlePower: 4,
    heatCapacity: 100,
    venting: 9,
    most: 1,
    empowers: { by: 0.15, does: (times) => `+${15 * times}% pull` },
    process: (p, { bonus }) => ({ ticks: 6, shot: shot(p, 1, { pellets: 1, spread: 0.02, range: 0.9, pull: SINGULARITY_PULL * bonus }) }),
  },
  {
    id: 'phase-link',
    name: 'Phase link',
    description: '2 ends. In one, out the other',
    cells: shape('#'),
    inputs: [{ x: 0, y: 0, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 1,
    idlePower: 1,
    heatCapacity: 40,
    venting: 4,
    most: 2,
    linked: true,
    empowers: { by: 0.1, does: (times) => `+${LINK_DAMAGE * 0.1 * times} damage. Uses heat and power` },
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
    description: 'Carries packets',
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

/** Adds charge at velocity 1. `cost` is what it counts as for the heat and power of whatever comes next. */
const charged = (p: Packet, charge: number, cost = 0): Packet => ({ ...p, charge: p.charge + charge, momentum: p.momentum + charge, cost: p.cost + cost });

/** Heat per point of damage, compared with a gun that has nothing upgraded. */
const upkeep = (p: Packet): number => p.cost / p.charge;

/** Something a packet keeps until it hits. Like mixes, the strongest counts, so going round a loop gains nothing. */
const keeping = (p: Packet, trick: Trick, strength: number): Packet => (strength > 0 ? { ...p, tricks: combined(p.tricks, { [trick]: strength }) } : p);

/** Does something with what a packet already carries. One is enough, as several on a line are as good as the best of them. */
function trick<Id extends string>(id: Id, does: Mix, name: string, needs: readonly Element[], effect: string) {
  // Those that need two elements are bigger.
  const size = needs.length;
  return {
    id,
    name,
    description: `Needs ${needs.map((n) => ELEMENT_NAMES[n]).join(' + ')}. ${effect}`,
    cells: size === 1 ? shape('#') : shape('#', '#'),
    inputs: [{ x: 0, y: size - 1, dir: S }],
    outputs: [{ x: 0, y: 0, dir: N }],
    weight: 2 + 2 * size,
    idlePower: 2 + size,
    heatCapacity: 40 + 10 * size,
    venting: 7,
    gains: 'effect',
    needs,
    stats: { strength: 1, burn: 0, chill: 0, arc: 0 },
    process: (p: Packet, { bonus, stats }: WorkContext): Work => {
      const mixed = { ...p, burn: p.burn + stats.burn * bonus, chill: p.chill + stats.chill, arc: p.arc + direct(p) * stats.arc };
      return { ticks: 4, heat: TRICK_HEAT, outputs: [keeping(mixed, does, bonus * stats.strength)] };
    },
  } satisfies ModuleDef;
}

/** Takes up to `most` charge out of a packet for good. */
function absorb(p: Packet, most: number, bonus: number, ticks: number, heatPerDamage: number, work: number): Work {
  const absorbed = Math.min(p.charge, most * bonus);
  // An upgraded one blocks more for the same heat and power.
  const cost = absorbed / bonus;
  const left = scaled(p, 1 - absorbed / p.charge);
  return { ticks, nominalDamage: cost * work, heat: cost * heatPerDamage, absorbed, outputs: [left.charge > 0 ? left : null] };
}

type Barrel = Pick<Shot, 'pellets' | 'spread' | 'range'> & Partial<Pick<Shot, 'pierce' | 'mine' | 'pulse' | 'pull'>>;

/** `share` is how much of the packet's damage the barrel gets out of it. What routed the packet may add to that. */
function shot(packet: Packet, share: number, barrel: Barrel): Shot {
  const { charge, momentum, burn, blast, chill, arc, tricks } = scaled(packet, share * edge(packet.tricks));
  const velocity = momentum / charge;
  return { damage: momentum, charge, velocity, burn, blast, chill, arc, tricks, pierce: 0, mine: false, pulse: 0, pull: 0, ...barrel };
}

export type ModuleId = (typeof defs)[number]['id'];

export const MODULES = Object.fromEntries<ModuleDef>(defs.map((d) => [d.id, { ...d, breakthroughs: BREAKTHROUGHS[d.id] }])) as Record<ModuleId, ModuleDef>;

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
  'twin-mount',
  'drill',
  // Absorbers make more heat than the power they use, so in a shield hits would charge the battery.
  'heat-engine',
]);
const SHIELD_ONLY: ReadonlySet<string> = new Set<ModuleId>(['collector', 'deflector', 'absorber', 'reflector', 'pulse-emitter', 'siphon', 'servo-legs', 'plating', 'medkit']);

/** One of a kind, and only ever found on bosses. */
export const LEGENDARIES: readonly ModuleId[] = (Object.keys(MODULES) as ModuleId[]).filter((id) => MODULES[id].most);

export const isLegendary = (module: ModuleId): boolean => LEGENDARIES.includes(module);

/** Whether a module can go in this kind of grid. Routing, cooling and whatever speeds up or boosts neighbours work in both. */
export function worksIn(module: string, kind: GridKind): boolean {
  return !(kind === 'gun' ? SHIELD_ONLY : GUN_ONLY).has(module);
}
