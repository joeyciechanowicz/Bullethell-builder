import type { Breakthrough, ModuleDef } from '../pipeline/types.ts';
import type { ModuleId } from './modules.ts';

type Pair = readonly [rare: Breakthrough, epic: Breakthrough];

const learn = (name: string, text: string, change: Breakthrough['change']): Breakthrough => ({ name, text, change });

/** A mix that no longer needs one of its effects, as it brings it along, and then does far more. */
function selfMade(brings: string, needs: ModuleDef['needs'], stats: ModuleDef['stats']): Pair {
  const left = needs?.length ? 'so it only needs the other' : 'so it needs nothing else';
  return [
    learn('Self-made', `Brings its own ${brings}, ${left}`, { needs, stats }),
    learn('Overcharged', 'Twice as strong', { stats: { strength: 2 } }),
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
    learn('Heavy slugs', 'Slugs start with 3 times the charge, enough for a gun without a generator', { feeder: { charge: 12, cost: 4 } }),
    learn('Cannon slugs', 'Slugs start with 6 times the charge', { feeder: { charge: 24, cost: 4 } }),
  ],
  'scatter-muzzle': [
    learn('Buckshot', 'Every pellet goes through one more enemy', { stats: { pierce: 1 } }),
    learn('Full choke', 'Reaches almost twice as far, and hits 25% harder', { stats: { range: 0.8, share: 1.25 } }),
  ],
  splitter: [
    learn('Spark split', 'Each half gains 8 charge, and hits lose as much', { stats: { spark: 8 } }),
    learn('Live split', 'Each half gains or loses 18 charge instead', { stats: { spark: 18 } }),
  ],
  'long-barrel': [
    learn('Rifled', 'Shots go through 2 more enemies', { stats: { pierce: 2 } }),
    learn('Marksman', 'Shots hit 50% harder', { stats: { share: 1.5 } }),
  ],
  generator: [
    learn('Safety valve', 'Blows off heat at 74%, so it never overheats', { valve: 0.74 }),
    learn('Twin core', 'Twice the charge, no more heat', { stats: { charge: 40 } }),
  ],
  igniter: [
    learn('Hot fuel', 'Turns the same heat into twice the burn', { stats: { burnPerHeat: 4 } }),
    learn('Pilot light', 'Adds 30 burn by itself, however cold it is', { stats: { burn: 30 } }),
  ],
  'mine-layer': [
    learn('Big charges', 'Mines reach 50% further', { stats: { wide: 0.5 } }),
    learn('Minefield', 'Mines do twice the damage', { stats: { share: 1.3 } }),
  ],
  'arc-coil': [
    learn('Forked', 'Its lightning jumps to 3 more enemies', { stats: { forked: 3 } }),
    learn('Live wire', 'The lightning comes on top of the direct damage, not out of it', { stats: { free: 1 } }),
  ],
  collector: [
    learn('Deep queue', '14 hits can wait instead of 6', { collector: { queue: 14 } }),
    learn('Cushion', 'Takes 2 off every hit it catches', { collector: { cushion: 2 } }),
  ],
  absorber: [
    learn('Cold plates', 'Makes a third of the heat', { stats: { heat: 0.33, work: 0.33 } }),
    learn('Quick hands', 'Handles 3 hits a second instead of 2', { stats: { ticks: 20 } }),
  ],
  deflector: [
    learn('Thick plate', 'Takes 6 off every hit, for no more heat', { stats: { charge: 6, work: 0.67 } }),
    learn('Bulwark', 'Takes 9 off every hit, for no more heat', { stats: { charge: 9, work: 0.44 } }),
  ],
  reflector: [
    learn('Polished', 'Makes a third of the heat', { stats: { heat: 0.25, work: 0.33 } }),
    learn('Amplifier', 'Sends hits back 4 times as hard', { stats: { share: 4 } }),
  ],

  // The Furnaces
  radiator: [
    learn('Fins', 'Draws heat out 4 times as fast', { conducts: 4 }),
    learn('Open vents', 'Sheds 3 times as much heat', { venting: 120 }),
  ],
  'coolant-pump': [
    learn('Free flow', 'Needs no battery power', { coolant: { energyPerSecond: 0 } }),
    learn('Cryo', 'Cools 3 times as strongly', { coolant: { heatPerSecond: 90 } }),
  ],
  'heat-pipe': [
    learn('Finned pipe', 'Gets rid of heat as well, like a radiator', { venting: 40 }),
    learn('Lifeline', 'Whatever it touches never shuts down, however hot', { shelters: true }),
  ],
  'heat-sink': [
    learn('Deep well', 'Holds 3 times as much heat', { heatCapacity: 2400 }),
    learn('Boiler', 'Sheds heat 8 times as fast', { venting: 96 }),
  ],
  accelerator: [
    learn('Cold rails', 'Makes no heat', { stats: { heat: 0 } }),
    learn('Overdrive', 'Adds twice the velocity', { stats: { velocity: 0.5 } }),
  ],
  merger: [
    learn('Slipstream', 'Adds 0.15 velocity, for no heat', { stats: { velocity: 0.15 } }),
    learn('Jetstream', 'Adds 0.4 velocity, for no heat', { stats: { velocity: 0.4 } }),
  ],
  gate: [
    learn('Surge', 'Released packets hit 30% harder', { stats: { surge: 0.3 } }),
    learn('Floodgate', 'Released packets hit 70% harder', { stats: { surge: 0.7 } }),
  ],
  plasma: selfMade('fire', ['shock'], { burn: 14 }),
  'heat-feeder': [
    learn('Quick fuse', 'Slugs are at their fastest from half the heat', { feeder: { velocity: (t) => 0.5 + 3.5 * Math.min(1, 2 * t) } }),
    learn('White hot', 'Slugs get twice as fast', { feeder: { velocity: (t) => 0.5 + 7.5 * Math.min(1, 2 * t) } }),
  ],
  'furnace-accelerator': [
    learn('Low flame', 'Works at its best from half the heat', { stats: { cool: 0.1, hot: 0.5 } }),
    learn('Blast furnace', 'Adds up to 2 velocity', { stats: { most: 2 } }),
  ],
  wildfire: selfMade('fire', [], { burn: 6 }),

  // The Ironworks
  'heavy-feeder': [
    learn('Autoloader', '2 slugs a second, for no more heat', { feeder: { intervalTicks: 30, cost: 30 } }),
    learn('Siege slugs', 'Slugs have twice the charge, for no more heat', { feeder: { charge: 120 } }),
  ],
  compressor: [
    learn('Dense', 'Fused packets hit 35% harder', { stats: { dense: 0.35 } }),
    learn('Critical mass', 'Fused packets hit 80% harder', { stats: { dense: 0.8 } }),
  ],
  crossover: [
    learn('Cool junction', 'Sheds heat like a radiator', { venting: 40, conducts: 2 }),
    learn('Charged crossing', 'Packets that cross hit 40% harder', { stats: { charged: 0.4 } }),
  ],
  'overflow-valve': [
    learn('Second wind', 'Packets it turns aside hit 50% harder', { bypass: 0.5 }),
    learn('Spillway', 'Packets it turns aside hit 120% harder', { bypass: 1.2 }),
  ],
  warhead: [
    learn('Heavy charge', 'Explosions reach 50% further', { stats: { wide: 0.5 } }),
    learn('Payload', 'The blast comes on top of the direct damage, not out of it', { stats: { free: 1 } }),
  ],
  'rail-barrel': [
    learn('Smooth bore', 'Every 0.1 velocity takes the shot through one more enemy, up to 12', { stats: { step: 0.1, most: 12 } }),
    learn('Momentum', 'Hits 8% harder for every enemy it can go through', { stats: { heavier: 0.08 } }),
  ],
  napalm: selfMade('fire', ['blast'], { burn: 12 }),
  storm: selfMade('lightning', ['blast'], { arc: 0.2 }),

  // The Deep
  chiller: [
    learn('Heat pump', 'Takes heat from what it touches, instead of adding any', { stats: { push: 0, shed: 8 } }),
    learn('Deep cold', 'Three times as cold, which slows even big ones', { stats: { chill: 18 } }),
  ],
  'nova-ring': [
    learn('Wide ring', 'Reaches 50% further', { stats: { radius: 180 } }),
    learn('Full force', 'Does twice the damage', { stats: { share: 1 } }),
  ],
  brittle: selfMade('cold', [], { chill: 5 }),
  'thermal-shock': selfMade('cold', ['fire'], { chill: 5 }),
  'delay-coil': [
    learn('Soak', 'Packets gain 10 charge while they wait, and hits lose as much', { stopsHits: true, delay: { soak: 10 } }),
    learn('Deep soak', 'They gain or lose 30 charge instead', { delay: { soak: 30 } }),
  ],
  'pulse-emitter': [
    learn('Hair trigger', 'Goes off at 20 stored damage instead of 40', { pulse: { capacity: 20, heat: 6, energy: 4 } }),
    learn('Shockwave', 'Also takes a third of the health of whoever it throws', { pulse: { share: 0.33 } }),
  ],
  superconductor: selfMade('cold', ['shock'], { chill: 5 }),
  resonator: [
    learn('Slow song', 'Works on packets up to 3 times as far apart', { stats: { fast: 24, slow: 60 } }),
    learn('Crescendo', 'Adds up to 1 velocity', { stats: { velocity: 1 } }),
  ],
  'heat-engine': [
    learn('Low fire', 'Makes power from 25% heat instead of 50%', { heatEngine: { above: 0.25 } }),
    learn('Turbine', 'Takes 3 times as much heat, and makes as much more power', { heatEngine: { heatPerSecond: 72 } }),
  ],
  shatter: selfMade('cold', ['blast'], { chill: 5 }),
};
