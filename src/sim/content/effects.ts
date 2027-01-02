/** What a packet can pick up on its way to the barrel. */
export type Element = 'fire' | 'cold' | 'blast' | 'shock';

/** What modules that need an element or two make of it. */
export type Mix = 'plasma' | 'shatter' | 'napalm' | 'storm' | 'superconductor' | 'thermal' | 'wildfire' | 'brittle';

/** What breakthroughs of modules that only route packets make shots hit harder by. Different ones add up. */
export const EDGES = ['surge', 'dense', 'charged', 'bypass'] as const;

/** Anything a packet keeps until it hits. `forked` is more enemies for lightning, and `wide` is how much further explosions reach. */
export type Trick = Mix | (typeof EDGES)[number] | 'forked' | 'wide';

export const ELEMENT_NAMES: Readonly<Record<Element, string>> = { fire: 'fire', cold: 'cold', blast: 'blast', shock: 'lightning' };

/** Enemies with more chill than this count as slowed. */
export const SLOWED = 0.5;

export const EFFECT = {
  /** Enemies lightning jumps to from whoever is hit. */
  jumps: 2,
  jumpReach: 120,
  /** Burn from each arc, as a share of its damage. */
  plasma: 2.5,
  /** More damage from explosions, for slowed enemies. */
  shatter: 1,
  /** Fire left on the ground, as a share of the burn of the shot. */
  napalm: 0.8,
  napalmSeconds: 2,
  /** Each arc out of an explosion, as a share of its damage. */
  storm: 0.5,
  stormArcs: 3,
  stormReach: 170,
  /** Slowed enemies that lightning can jump on to after its first jumps. */
  superJumps: 5,
  superChill: 3,
  /** On top of all the burn, which comes at once. */
  thermal: 0.5,
  /** Burn passed on, as a share of the health of whoever died. */
  wildfire: 0.35,
  /** However strong it gets, or one death would be the end of any crowd. */
  wildfireMost: 0.6,
  wildfireReach: 130,
  wildfireTargets: 3,
  brittle: 0.35,
} as const;
