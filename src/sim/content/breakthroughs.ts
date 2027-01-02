import type { Breakthrough, ModuleDef } from '../pipeline/types.ts';
import type { ModuleId } from './modules.ts';

type Pair = readonly [rare: Breakthrough, epic: Breakthrough];

const learn = (name: string, text: string, change: Breakthrough['change']): Breakthrough => ({ name, text, change });

/** A mix that no longer needs one of its effects, as it brings it along, and then does far more. */
function selfMade(brings: string, needs: ModuleDef['needs'], stats: ModuleDef['stats']): Pair {
  return [
    learn('Self-made', `Makes its own ${brings}`, { needs, stats }),
    learn('Overcharged', '×2 strength', { stats: { strength: 2 } }),
  ];
}

/**
 * What every module you can find learns on reaching rare, and then epic. Stars add a little each time, but these
 * change what a module is for, so that guns work that didn't before. None of them may make an existing gun worse:
 * `tests/breakthroughs.test.ts` tries each of them in every ready-made gun.
 */
export const BREAKTHROUGHS: Readonly<Partial<Record<ModuleId, Pair>>> = {
  // The Rim
  feeder: [
    learn('Heavy slugs', '×3 slug charge', { feeder: { charge: 12, cost: 4 } }),
    learn('Cannon slugs', '×6 slug charge', { feeder: { charge: 24, cost: 4 } }),
  ],
  'scatter-muzzle': [
    learn('Buckshot', 'Pierces +1', { stats: { pierce: 1 } }),
    learn('Full choke', '×1.8 range, +25% damage', { stats: { range: 0.8, share: 1.25 } }),
  ],
  splitter: [
    learn('Spark split', 'Each half: +8 charge, −8 damage taken', { stats: { spark: 8 } }),
    learn('Live split', 'Each half: +18 charge, −18 damage taken', { stats: { spark: 18 } }),
  ],
  overclocker: [
    learn('Heat spreader', 'Cools like a radiator', { venting: 40, conducts: 2 }),
    learn('Redline', '+50% speed', { haste: 0.5 }),
  ],
  'long-barrel': [
    learn('Rifled', 'Pierces +2', { stats: { pierce: 2 } }),
    learn('Marksman', '+50% damage', { stats: { share: 1.5 } }),
  ],
  generator: [
    learn('Safety valve', 'Never overheats', { valve: 0.74 }),
    learn('Twin core', '×2 charge, same heat', { stats: { charge: 40 } }),
  ],
  igniter: [
    learn('Hot fuel', '×2 burn from the same heat', { stats: { burnPerHeat: 4 } }),
    learn('Pilot light', '+30 burn, even when cold', { stats: { burn: 30 } }),
  ],
  'mine-layer': [
    learn('Big charges', '+50% blast radius', { stats: { wide: 0.5 } }),
    learn('Minefield', '×2 damage', { stats: { share: 1.3 } }),
  ],
  medkit: [
    learn('Field kit', '+20 health at each crate', { mends: 20 }),
    learn('Surgery', '+32 health at each crate', { mends: 32 }),
  ],
  'arc-coil': [
    learn('Forked', '+3 lightning jumps', { stats: { forked: 3 } }),
    learn('Live wire', 'Lightning adds to direct damage', { stats: { free: 1 } }),
  ],
  collector: [
    learn('Deep queue', 'Holds 14', { collector: { queue: 14 } }),
    learn('Cushion', '−2 damage per hit', { collector: { cushion: 2 } }),
  ],
  absorber: [
    learn('Cold plates', '−67% heat', { stats: { heat: 0.33, work: 0.33 } }),
    learn('Quick hands', '3 hits/s', { stats: { ticks: 20 } }),
  ],
  deflector: [
    learn('Thick plate', '−6 damage per hit, same heat', { stats: { charge: 6, work: 0.67 } }),
    learn('Bulwark', '−9 damage per hit, same heat', { stats: { charge: 9, work: 0.44 } }),
  ],
  'servo-legs': [
    learn('Long stride', '+18% move speed', { stride: 0.18 }),
    learn('Sprint', '+22% move speed', { stride: 0.22 }),
  ],
  reflector: [
    learn('Polished', '−67% heat', { stats: { heat: 0.25, work: 0.33 } }),
    learn('Amplifier', '×4 reflected damage', { stats: { share: 4 } }),
  ],

  // The Furnaces
  radiator: [
    learn('Fins', 'Draws heat ×4 faster', { conducts: 4 }),
    learn('Open vents', '×3 cooling', { venting: 120 }),
  ],
  'coolant-pump': [
    learn('Free flow', 'Uses no battery', { coolant: { energyPerSecond: 0 } }),
    learn('Cryo', '×3 cooling', { coolant: { heatPerSecond: 90 } }),
  ],
  'heat-pipe': [
    learn('Finned pipe', 'Cools like a radiator', { venting: 40 }),
    learn('Lifeline', 'Neighbours never shut down', { shelters: true }),
  ],
  'heat-sink': [
    learn('Deep well', '×3 heat storage', { heatCapacity: 2400 }),
    learn('Boiler', '×8 cooling', { venting: 96 }),
  ],
  accelerator: [
    learn('Cold rails', 'No heat', { stats: { heat: 0 } }),
    learn('Overdrive', '+0.5 velocity', { stats: { velocity: 0.5 } }),
  ],
  merger: [
    learn('Slipstream', '+0.15 velocity', { stats: { velocity: 0.15 } }),
    learn('Jetstream', '+0.4 velocity', { stats: { velocity: 0.4 } }),
  ],
  gate: [
    learn('Surge', 'Released packets: +30% damage', { stats: { surge: 0.3 } }),
    learn('Floodgate', 'Released packets: +70% damage', { stats: { surge: 0.7 } }),
  ],
  plasma: selfMade('fire', ['shock'], { burn: 14 }),
  'heat-feeder': [
    learn('Quick fuse', 'Top speed from 50% heat', { feeder: { velocity: (t) => 0.5 + 3.5 * Math.min(1, 2 * t) } }),
    learn('White hot', 'Up to ×8 when hot', { feeder: { velocity: (t) => 0.5 + 7.5 * Math.min(1, 2 * t) } }),
  ],
  'furnace-accelerator': [
    learn('Low flame', 'Top velocity from 50% heat', { stats: { cool: 0.1, hot: 0.5 } }),
    learn('Blast furnace', 'Up to +2 velocity', { stats: { most: 2 } }),
  ],
  amplifier: [
    learn('High gain', '+22% strength', { amplifies: 0.22 }),
    learn('Feedback', '+35% strength', { amplifies: 0.35 }),
  ],
  wildfire: selfMade('fire', [], { burn: 6 }),

  // The Ironworks
  'heavy-feeder': [
    learn('Autoloader', '2 slugs/s, same heat', { feeder: { intervalTicks: 30, cost: 30 } }),
    learn('Siege slugs', '×2 charge, same heat', { feeder: { charge: 120 } }),
  ],
  compressor: [
    learn('Dense', 'Merged packets: +35% damage', { stats: { dense: 0.35 } }),
    learn('Critical mass', 'Merged packets: +80% damage', { stats: { dense: 0.8 } }),
  ],
  plating: [
    learn('Hardened', '−18% damage taken', { guard: 0.18 }),
    learn('Composite', '−22% damage taken', { guard: 0.22 }),
  ],
  drill: [
    learn('Diamond tip', 'Pierces +2', { drills: 2 }),
    learn('Core drill', 'Pierces +4', { drills: 4 }),
  ],
  crossover: [
    learn('Cool junction', 'Cools like a radiator', { venting: 40, conducts: 2 }),
    learn('Charged crossing', 'Crossing packets: +40% damage', { stats: { charged: 0.4 } }),
  ],
  'overflow-valve': [
    learn('Second wind', 'Diverted packets: +50% damage', { bypass: 0.5 }),
    learn('Spillway', 'Diverted packets: +120% damage', { bypass: 1.2 }),
  ],
  'twin-mount': [
    learn('Matched pair', '2nd shot at 35% damage', { twins: 0.35 }),
    learn('Double barrel', '2nd shot at 55% damage', { twins: 0.55 }),
  ],
  warhead: [
    learn('Heavy charge', '+50% blast radius', { stats: { wide: 0.5 } }),
    learn('Payload', 'Blast adds to direct damage', { stats: { free: 1 } }),
  ],
  'rail-barrel': [
    learn('Smooth bore', 'Pierces 1 more per 0.1 velocity, up to 12', { stats: { step: 0.1, most: 12 } }),
    learn('Momentum', '+8% damage per enemy it can pierce', { stats: { heavier: 0.08 } }),
  ],
  napalm: selfMade('fire', ['blast'], { burn: 12 }),
  storm: selfMade('lightning', ['blast'], { arc: 0.2 }),

  // The Deep
  chiller: [
    learn('Heat pump', 'Cools neighbours instead', { stats: { push: 0, shed: 8 } }),
    learn('Deep cold', '×3 chill', { stats: { chill: 18 } }),
  ],
  'nova-ring': [
    learn('Wide ring', '+50% range', { stats: { radius: 180 } }),
    learn('Full force', '×2 damage', { stats: { share: 1 } }),
  ],
  brittle: selfMade('cold', [], { chill: 5 }),
  'thermal-shock': selfMade('cold', ['fire'], { chill: 5 }),
  'delay-coil': [
    learn('Soak', '+10 charge, −10 damage taken', { stopsHits: true, delay: { soak: 10 } }),
    learn('Deep soak', '+30 charge, −30 damage taken', { delay: { soak: 30 } }),
  ],
  'pulse-emitter': [
    learn('Hair trigger', 'Pushes at 20', { pulse: { capacity: 20, heat: 6, energy: 4 } }),
    learn('Shockwave', 'Pushed enemies lose 33% health', { pulse: { share: 0.33 } }),
  ],
  superconductor: selfMade('cold', ['shock'], { chill: 5 }),
  resonator: [
    learn('Slow song', 'Works from 1 packet/s', { stats: { fast: 24, slow: 60 } }),
    learn('Crescendo', 'Up to +1 velocity', { stats: { velocity: 1 } }),
  ],
  'heat-engine': [
    learn('Low fire', 'Works above 25% heat', { heatEngine: { above: 0.25 } }),
    learn('Turbine', '×3 power and cooling', { heatEngine: { heatPerSecond: 72 } }),
  ],
  shatter: selfMade('cold', ['blast'], { chill: 5 }),
};
