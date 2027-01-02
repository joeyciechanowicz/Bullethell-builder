import type { Element, Trick } from '../content/effects.ts';

/** Directions in clockwise order, so rotating a module adds to the direction. */
export const N = 0;
export const E = 1;
export const S = 2;
export const W = 3;
export type Dir = 0 | 1 | 2 | 3;
export type Rotation = Dir;

export interface Cell {
  x: number;
  y: number;
}

/** A port sits on one edge of one cell. It connects to an opposite port on the touching edge. */
export interface Port extends Cell {
  dir: Dir;
}

/** What a packet does with its elements, and how strongly. 1 is what a new module gives. */
export type Tricks = Readonly<Partial<Record<Trick, number>>>;

/** What travels through the pipeline. Velocity is momentum / charge; damage is momentum. */
export interface Packet {
  charge: number;
  momentum: number;
  /** What its charge would be with nothing upgraded. Heat and power go by this, so upgrades never make a gun hotter. */
  cost: number;
  /** Damage dealt over time after the hit. */
  burn: number;
  /** How much of its damage goes off around the first enemy it hits. */
  blast: number;
  /** Slows whatever it hits. */
  chill: number;
  /** How much of its damage is lightning, which jumps from whoever it hits. */
  arc: number;
  /** Never changed once made, as packets share them. */
  tricks?: Tricks;
  /** Set once an echo chamber has copied it, as that only works once. */
  echoed?: boolean;
}

export interface ModuleConfig {
  /** Gate: packets with at least this much charge are released. */
  threshold?: number;
  /** Gate: swap the "released" and "held back" outputs. */
  swapped?: boolean;
}

export interface Shot {
  damage: number;
  charge: number;
  velocity: number;
  burn: number;
  /** Part of the damage, not on top of it. */
  blast: number;
  chill: number;
  /** Also part of the damage. */
  arc: number;
  tricks?: Tricks;
  pellets: number;
  /** Total spread in radians. */
  spread: number;
  /** Range multiplier for the barrel, before velocity. */
  range: number;
  /** How many enemies each projectile goes through before it stops at one. */
  pierce: number;
  /** Stays where it was dropped until an enemy comes near, then goes off as one blast. */
  mine: boolean;
  /** Hits everything this near to the player at once, instead of flying. 0 for other shots. */
  pulse: number;
  /** Drags together everything this near to where it hits. 0 for other shots. */
  pull: number;
  /** How far to the side of the target it goes, in radians. Straight at it if left out. */
  turn?: number;
}

/** What a module decided to do with a packet, fixed at the moment the packet arrives. */
export interface Work {
  ticks: number;
  /** Damage added at normal efficiency. Heat and power costs scale with this. */
  nominalDamage?: number;
  /** Packets to send on, indexed by output port. */
  outputs?: (Packet | null)[];
  shot?: Shot;
  /** Heat made on top of the usual cost of damage. */
  heat?: number;
  /** Shield: charge taken out of the packet for good. */
  absorbed?: number;
  /** Heat to pull from neighbouring modules into the outgoing packet as burn. */
  drawHeat?: number;
  /** Burn for each point of that heat, if not the usual. */
  burnPerHeat?: number;
  /** Heat to force into neighbouring modules, shared equally. */
  pushHeat?: number;
  /** Heat to take from neighbouring modules, and get rid of. */
  shedHeat?: number;
}

/** The numbers a module works with. Breakthroughs change them. */
export type Stats = Readonly<Record<string, number>>;

/** What reaching a tier does for a module, on top of its stars. */
export interface Breakthrough {
  name: string;
  /** What changes, in a few words. */
  text: string;
  /** Replaces these parts of the module. Groups of settings only change where they are named. */
  change: { [K in keyof ModuleDef]?: ModuleDef[K] extends readonly unknown[] | undefined ? ModuleDef[K] : Partial<ModuleDef[K]> };
}

export interface WorkContext {
  /** 1 at working temperature, higher when cool, lower when hot. */
  efficiency: number;
  /** 0 is cold, 1 is overheated. */
  temperature: number;
  /** Steps since the last packet arrived. */
  sinceLast: number;
  /** The port the packet came in by. */
  input: number;
  config: ModuleConfig;
  /** What upgrades multiply its effect by. 1 for a new module. */
  bonus: number;
  stats: Stats;
  /** Whether packets are hits on their way to the player, so that charge is bad. */
  shield: boolean;
  /** Packets a module is holding on to between arrivals. */
  held: Packet[];
}

export interface ModuleDef {
  id: string;
  name: string;
  description: string;
  cells: Cell[];
  inputs: Port[];
  outputs: Port[];
  weight: number;
  /** Constant draw. Counts against the suit's power cap when placed. */
  idlePower: number;
  /** Heat needed to reach 100%. */
  heatCapacity: number;
  /** Heat lost per second at 100% temperature. */
  venting: number;
  /** Emits raw slugs while the trigger is held. */
  feeder?: {
    intervalTicks: number;
    charge: number;
    /** What the charge counts as for heat and power. The same as the charge if left out. */
    cost?: number;
    /** Velocity of new slugs at a given temperature. 1 if left out. */
    velocity?(temperature: number): number;
  };
  /** Shield: turns hits into packets, keeping some waiting while it is busy. */
  collector?: { queue: number; intervalTicks: number; /** Taken off every hit it catches. */ cushion?: number };
  /** Holds several packets at once, each for a fixed time. They gain charge meanwhile, and hits lose as much. */
  delay?: { ticks: number; capacity: number; soak?: number };
  /** Shield: can keep damage from reaching the player. */
  stopsHits?: boolean;
  /** Shield: stores the damage its neighbours absorb, and shoves enemies away each time it fills up. */
  pulse?: { capacity: number; radius: number; heat: number; energy: number; /** How much of their health enemies it throws lose. */ share?: number };
  /** Actively removes heat from neighbours. */
  coolant?: { heatPerSecond: number; energyPerSecond: number };
  /** Turns heat from neighbours at or above a temperature into battery power. */
  heatEngine?: { heatPerSecond: number; energyPerHeat: number; above: number };
  /** A legendary: only this many can be placed. */
  most?: number;
  /** A legendary: how much each power upgrade adds to its bonus, and what that does. */
  empowers?: { by: number; does(times: number): string };
  /** How much faster it and its neighbours work, as a share. Several add up. */
  haste?: number;
  /** How much stronger its neighbours are, as a share. Only the best one next to a module counts. */
  amplifies?: number;
  /** Barrels next to it fire a second shot with this share of the damage. Only the best one counts. */
  twins?: number;
  /** Shots from barrels next to it go through this many more enemies. Several add up. */
  drills?: number;
  /** Suit: how much faster you walk, as a share. */
  stride?: number;
  /** Suit: the share of whatever gets past the shield that it keeps off you. */
  guard?: number;
  /** Suit: health you get back at each crate. */
  mends?: number;
  /** Shield: charges the battery with the damage its neighbours absorb. */
  siphon?: { energyPerDamage: number };
  /** Sends out a copy of every so many packets. */
  echo?: { every: number };
  /** Never overheats, and works no worse when it is hot. */
  fireproof?: boolean;
  /** Blows off everything above this temperature. */
  valve?: number;
  /** Whatever touches it never shuts down from heat. */
  shelters?: boolean;
  /** Whatever goes into one of these comes out of the other. */
  linked?: boolean;
  /** How many times faster than usual heat passes between this and its neighbours. */
  conducts?: number;
  /** Tries its other output each time a packet has waited this many steps. */
  overflowTicks?: number;
  /** How much harder packets that it turned aside hit. */
  bypass?: number;
  stats?: Stats;
  /** What stars improve. Without one, they make it lighter and use less power. */
  gains?: 'damage' | 'blocking' | 'effect' | 'cooling';
  /** The setting that being boosted improves, for modules whose stars don't improve anything. */
  swells?: 'chill' | 'wide';
  /** What it learns on reaching rare, and then epic. */
  breakthroughs?: readonly [rare: Breakthrough, epic: Breakthrough];
  /** How much better than new it is at that. Only upgraded modules have one. */
  bonus?: number;
  /** Passes packets on unchanged unless they already carry all of these. */
  needs?: readonly Element[];
  /** Handles one arriving packet. */
  process?(packet: Packet, ctx: WorkContext): Work;
}

/** What an upgrade of a legendary improves. */
export type Trait = 'power' | 'cooling' | 'lightness' | 'speed' | 'thrift';

export interface Placement extends Cell {
  /** Unique within a build. */
  id: string;
  module: string;
  rotation: Rotation;
  config?: ModuleConfig;
  /** How many times this module has been upgraded. Set when a build is put on, and never saved with it. */
  grade?: number;
  /** The upgrades chosen for a legendary, in order. Set when a build is put on, like the grade. */
  traits?: readonly Trait[];
}

/** You wear one grid of each kind. Players know `shield` as the suit, but saves and codes have always called it this. */
export type GridKind = 'gun' | 'shield';

export interface GridSize {
  width: number;
  height: number;
}

export interface Build extends GridSize {
  placements: Placement[];
}

export interface Suit {
  weightCap: number;
  idlePowerCap: number;
  batteryCapacity: number;
  /** Battery energy regained per second. */
  recharge: number;
}

export type ModuleCatalog = Readonly<Record<string, ModuleDef>>;
