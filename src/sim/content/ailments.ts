/** What a heavy blow leaves you with for a while. */
export type Ailment = 'stun' | 'strip' | 'dizzy' | 'burn' | 'slow' | 'jam' | 'blind';

/**
 * A hit that no shield stops, so it has to be dodged however good your gear is. As your health is always the same, so is
 * its damage, on every level and at any Threat. Shots and touches are the other kind, and those are what shields are for.
 */
export interface Blow {
  damage: number;
  ailment?: Ailment;
  /** Flings you away from where it came from. */
  throws?: boolean;
}

/** How each is called, in a word or two, and for how many seconds it lasts. */
export const AILMENTS: Readonly<Record<Ailment, { name: string; seconds: number }>> = {
  /** You can neither move nor shoot. */
  stun: { name: 'Stunned', seconds: 0.9 },
  /** The shield catches nothing. */
  strip: { name: 'Shield down', seconds: 3 },
  /** You walk another way than you steer. */
  dizzy: { name: 'Dizzy', seconds: 2.4 },
  /** You keep losing health. */
  burn: { name: 'On fire', seconds: 3 },
  slow: { name: 'Frozen', seconds: 2 },
  /** The gun won't fire. */
  jam: { name: 'Gun jammed', seconds: 3 },
  /** You, and so the gun, hardly see anything. Only for where it is dark. */
  blind: { name: 'Blinded', seconds: 4 },
};
export const AILMENT_KINDS = Object.keys(AILMENTS) as Ailment[];

/** Seconds after a stun in which nothing can stun you again. */
export const STUN_PROOF = 3;
/** Seconds after a blow, or after the stun it came with, until another one counts. So two at once are no worse than one. */
export const BREATHER = 0.5;
/** Health lost each second while on fire. */
export const ON_FIRE = 5;
/** Share of your speed that is left. */
export const SLOWED = 0.6;
/** How far off your steering is at first, in radians. It swings back as it wears off. */
export const DIZZY_TURN = 2.5;
export const BLIND_SIGHT = 110;
/** How far a blow flings you, and roughly how long that takes. */
export const FLING = { distance: 85, seconds: 0.15 };
