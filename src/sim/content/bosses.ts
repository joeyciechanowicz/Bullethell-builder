import { ENEMIES, type EnemyDef, type EnemyKind } from './enemies.ts';

/** What a boss does on each beat of an attack. */
export type BossStrike =
  /** Shots in every direction. Each beat is turned from the last, by `turn` or else into the gaps. */
  | { kind: 'ring'; shots: number; speed: number; damage: number; turn?: number }
  /** Shots spread out around the player. */
  | { kind: 'fan'; shots: number; spread: number; speed: number; damage: number }
  /** Marks that blow up after `fuse` seconds: one under the player, the others up to `spread` away. */
  | { kind: 'marks'; count: number; spread: number; radius: number; fuse: number; damage: number }
  /** Lines of marks running outwards, one of them at the player, one step further each beat. */
  | { kind: 'lines'; arms: number; step: number; radius: number; fuse: number; damage: number }
  /** More enemies, beside the boss. Never more than `most` of them at once, if it says so. */
  | { kind: 'call'; enemy: EnemyKind; count: number; most?: number }
  /** A wall of shots, moving towards the player with one gap in it. */
  | { kind: 'wall'; shots: number; spacing: number; gap: number; speed: number; damage: number }
  /** Drags the player towards it at `pull` units per second, or pushes them away if that is below 0. */
  | { kind: 'breath'; pull: number; seconds: number }
  /** Marks that leave a wreck of this size where they land. */
  | { kind: 'drop'; count: number; spread: number; radius: number; fuse: number; damage: number; wreck: number }
  /** Every other square around the player, and then the ones in between, by turns. */
  | { kind: 'stamp'; spacing: number; reach: number; radius: number; fuse: number; damage: number }
  /** Makes the floor of the lair move sideways, one way and then the other. */
  | { kind: 'haul'; speed: number; seconds: number }
  /** A mark on the player and a ring of them all around, `out` away, with safe ground in between. */
  | { kind: 'cage'; count: number; out: number; radius: number; fuse: number; damage: number }
  /** Puts out its light and moves to another side of the player. */
  | { kind: 'veil'; seconds: number; speed: number }
  /** Beams that show for `aim` seconds, then turn around it, one way and then the other. */
  | { kind: 'sweep'; arms: number; turn: number; aim: number; seconds: number; width: number; damage: number }
  /** Shows where it will go for `aim` seconds, then rushes there and throws out shots where it stops. */
  | { kind: 'charge'; aim: number; speed: number; seconds: number; shots: number; shotSpeed: number; damage: number };

export interface BossAttack {
  /** Seconds of warning before the first beat. */
  wind: number;
  beats: number;
  /** Seconds from one beat to the next. */
  every: number;
  /** Seconds of peace afterwards. */
  rest: number;
  /** Only once the boss is furious. */
  furious?: boolean;
  strike: BossStrike;
}

/** What a fight needs to know about anyone. */
export type FoeDef = Omit<EnemyDef, 'name'>;

/** Their names are part of the story. */
export interface BossDef extends FoeDef {
  /**
   * Seconds until it overloads, and hits harder and harder. Only the last boss of each cluster does. It is a barrier,
   * which takes better gear than the rest of its level, and danger makes it no tougher.
   */
  overload?: number;
  /** Comes round in this order, so it can be learned. */
  attacks: readonly BossAttack[];
}

export type BossKind = 'sentry' | 'brood' | 'hive' | 'bellows' | 'governor' | 'kiln' | 'crane' | 'foreman' | 'ram' | 'glacier' | 'lantern' | 'heart';

export const BOSSES: Readonly<Record<BossKind, BossDef>> = {
  sentry: {
    hint: 'It hardly moves, and fires slow rings and fans. Slip through the gaps',
    radius: 42,
    speed: 30,
    health: 2000,
    armour: 0,
    touchDamage: 15,
    attacks: [
      { wind: 1, beats: 2, every: 1, rest: 2, strike: { kind: 'ring', shots: 12, speed: 125, damage: 5 } },
      { wind: 0.9, beats: 3, every: 0.7, rest: 2.2, strike: { kind: 'fan', shots: 3, spread: 0.7, speed: 170, damage: 5 } },
      { wind: 1, beats: 18, every: 0.18, rest: 2.2, furious: true, strike: { kind: 'ring', shots: 2, speed: 140, damage: 5, turn: 0.35 } },
    ],
  },
  brood: {
    hint: 'It lays new nests as you fight. Clear them, or be swamped',
    radius: 50,
    speed: 50,
    health: 2100,
    armour: 0,
    touchDamage: 18,
    attacks: [
      { wind: 1, beats: 1, every: 0.5, rest: 1.8, strike: { kind: 'call', enemy: 'nest', count: 1, most: 3 } },
      { wind: 0.8, beats: 3, every: 0.6, rest: 1.8, strike: { kind: 'fan', shots: 5, spread: 1.1, speed: 185, damage: 6 } },
      { wind: 0.9, beats: 4, every: 0.7, rest: 2, strike: { kind: 'marks', count: 2, spread: 160, radius: 70, fuse: 1.2, damage: 15 } },
      { wind: 0.8, beats: 2, every: 0.8, rest: 2, furious: true, strike: { kind: 'call', enemy: 'swarmer', count: 6 } },
    ],
  },
  hive: {
    hint: 'It calls swarms to its side. Bring something that hits many at once',
    radius: 54,
    speed: 45,
    health: 20000,
    overload: 90,
    armour: 0,
    touchDamage: 20,
    attacks: [
      { wind: 0.8, beats: 3, every: 0.7, rest: 1.6, strike: { kind: 'ring', shots: 16, speed: 150, damage: 7 } },
      { wind: 0.8, beats: 2, every: 1, rest: 2.4, strike: { kind: 'call', enemy: 'swarmer', count: 7 } },
      { wind: 0.7, beats: 4, every: 0.45, rest: 1.8, strike: { kind: 'fan', shots: 5, spread: 0.9, speed: 210, damage: 7 } },
      { wind: 0.8, beats: 1, every: 0.6, rest: 2, furious: true, strike: { kind: 'call', enemy: 'shooter', count: 4 } },
      { wind: 0.9, beats: 26, every: 0.13, rest: 2, furious: true, strike: { kind: 'ring', shots: 3, speed: 165, damage: 7, turn: 0.31 } },
    ],
  },
  bellows: {
    hint: 'It breathes in and drags you close, then sets off the ground around it. Run before it does',
    radius: 50,
    speed: 40,
    health: 2700,
    armour: 0,
    touchDamage: 20,
    attacks: [
      { wind: 0.8, beats: 1, every: 1.7, rest: 0.1, strike: { kind: 'breath', pull: 120, seconds: 1.7 } },
      { wind: 0.3, beats: 3, every: 0.28, rest: 1.8, strike: { kind: 'lines', arms: 11, step: 70, radius: 52, fuse: 1.15, damage: 19 } },
      { wind: 0.8, beats: 4, every: 0.55, rest: 1.8, strike: { kind: 'fan', shots: 6, spread: 1.2, speed: 190, damage: 7 } },
      { wind: 0.8, beats: 1, every: 0.1, rest: 0.1, furious: true, strike: { kind: 'breath', pull: -110, seconds: 3.2 } },
      { wind: 0.2, beats: 20, every: 0.15, rest: 2, furious: true, strike: { kind: 'ring', shots: 4, speed: 160, damage: 7, turn: 0.27 } },
    ],
  },
  governor: {
    hint: 'It sends walls of shots at you. Each has one gap, and you have to be in it',
    radius: 48,
    speed: 35,
    health: 2800,
    armour: 1,
    touchDamage: 20,
    attacks: [
      { wind: 0.9, beats: 4, every: 1.25, rest: 1.8, strike: { kind: 'wall', shots: 23, spacing: 40, gap: 4, speed: 165, damage: 9 } },
      { wind: 0.8, beats: 3, every: 0.9, rest: 1.8, strike: { kind: 'marks', count: 4, spread: 220, radius: 72, fuse: 1.2, damage: 19 } },
      { wind: 0.8, beats: 1, every: 0.6, rest: 2, strike: { kind: 'call', enemy: 'cinder', count: 5, most: 8 } },
      { wind: 0.9, beats: 7, every: 0.8, rest: 2, furious: true, strike: { kind: 'wall', shots: 23, spacing: 40, gap: 4, speed: 185, damage: 9 } },
    ],
  },
  kiln: {
    hint: 'It sets the ground off under you. Travel light, or bring a strong shield',
    radius: 50,
    speed: 40,
    health: 31000,
    overload: 90,
    armour: 0,
    touchDamage: 20,
    attacks: [
      { wind: 0.7, beats: 6, every: 0.5, rest: 1.6, strike: { kind: 'marks', count: 1, spread: 0, radius: 78, fuse: 1.05, damage: 20 } },
      { wind: 0.8, beats: 22, every: 0.15, rest: 1.8, strike: { kind: 'ring', shots: 4, speed: 150, damage: 7, turn: 0.2 } },
      { wind: 0.8, beats: 3, every: 1.1, rest: 1.8, strike: { kind: 'marks', count: 7, spread: 300, radius: 70, fuse: 1.3, damage: 20 } },
      { wind: 0.9, beats: 9, every: 0.16, rest: 2, furious: true, strike: { kind: 'lines', arms: 5, step: 85, radius: 55, fuse: 1.1, damage: 24 } },
    ],
  },
  crane: {
    hint: 'It drops wrecks on you, and fires more than you can dodge. Hide behind what it dropped',
    radius: 52,
    speed: 38,
    health: 1900,
    armour: 3,
    touchDamage: 22,
    attacks: [
      { wind: 0.7, beats: 2, every: 0.8, rest: 1.2, strike: { kind: 'drop', count: 3, spread: 190, radius: 62, fuse: 1.2, damage: 18, wreck: 38 } },
      { wind: 0.9, beats: 6, every: 0.42, rest: 1.8, strike: { kind: 'ring', shots: 24, speed: 175, damage: 7 } },
      { wind: 0.7, beats: 4, every: 0.5, rest: 1.8, strike: { kind: 'fan', shots: 7, spread: 1.1, speed: 200, damage: 7 } },
      { wind: 0.7, beats: 1, every: 0.6, rest: 0.8, furious: true, strike: { kind: 'drop', count: 5, spread: 240, radius: 62, fuse: 1.2, damage: 18, wreck: 38 } },
      { wind: 0.7, beats: 30, every: 0.12, rest: 2, furious: true, strike: { kind: 'ring', shots: 5, speed: 180, damage: 7, turn: 0.17 } },
    ],
  },
  foreman: {
    hint: 'It moves the floor under you while it stamps every other square. Bulwarks come to armour it',
    radius: 48,
    speed: 40,
    health: 1450,
    armour: 2,
    touchDamage: 22,
    attacks: [
      { wind: 0.8, beats: 1, every: 0.1, rest: 0.1, strike: { kind: 'haul', speed: 45, seconds: 6 } },
      { wind: 0.3, beats: 4, every: 1.3, rest: 2, strike: { kind: 'stamp', spacing: 125, reach: 3, radius: 60, fuse: 1.15, damage: 19 } },
      { wind: 0.8, beats: 1, every: 0.6, rest: 1.6, strike: { kind: 'call', enemy: 'bulwark', count: 1, most: 2 } },
      { wind: 0.7, beats: 4, every: 0.5, rest: 1.8, strike: { kind: 'fan', shots: 6, spread: 1.2, speed: 200, damage: 7 } },
      { wind: 0.6, beats: 1, every: 0.1, rest: 0.1, furious: true, strike: { kind: 'haul', speed: 45, seconds: 6 } },
      { wind: 0.6, beats: 18, every: 0.22, rest: 2, furious: true, strike: { kind: 'ring', shots: 5, speed: 165, damage: 7, turn: 0.3 } },
    ],
  },
  ram: {
    hint: 'It is armoured, and charges at you. Bring heavy hits or burn',
    radius: 46,
    speed: 60,
    health: 15500,
    overload: 90,
    armour: 5,
    touchDamage: 26,
    attacks: [
      { wind: 0.4, beats: 2, every: 0.5, rest: 1.8, strike: { kind: 'charge', aim: 0.75, speed: 680, seconds: 0.65, shots: 12, shotSpeed: 160, damage: 7 } },
      { wind: 0.7, beats: 3, every: 0.65, rest: 1.6, strike: { kind: 'fan', shots: 9, spread: 1.7, speed: 185, damage: 7 } },
      { wind: 0.8, beats: 5, every: 0.22, rest: 1.8, strike: { kind: 'lines', arms: 8, step: 95, radius: 48, fuse: 0.9, damage: 20 } },
      { wind: 0.4, beats: 4, every: 0.2, rest: 2.4, furious: true, strike: { kind: 'charge', aim: 0.55, speed: 760, seconds: 0.55, shots: 14, shotSpeed: 170, damage: 7 } },
    ],
  },
  glacier: {
    hint: 'It rings you in. Get off the middle, but stop before the edge',
    radius: 54,
    speed: 36,
    health: 2100,
    armour: 1,
    touchDamage: 24,
    attacks: [
      { wind: 0.7, beats: 3, every: 1.75, rest: 1.8, strike: { kind: 'cage', count: 10, out: 175, radius: 56, fuse: 1.5, damage: 20 } },
      { wind: 0.8, beats: 4, every: 0.7, rest: 1.8, strike: { kind: 'ring', shots: 18, speed: 135, damage: 8 } },
      { wind: 0.7, beats: 4, every: 0.5, rest: 1.8, strike: { kind: 'fan', shots: 5, spread: 1.1, speed: 190, damage: 8 } },
      { wind: 0.7, beats: 1, every: 0.6, rest: 1.4, furious: true, strike: { kind: 'call', enemy: 'stalker', count: 3, most: 4 } },
      { wind: 0.7, beats: 24, every: 0.17, rest: 2, furious: true, strike: { kind: 'ring', shots: 4, speed: 150, damage: 8, turn: 0.23 } },
    ],
  },
  lantern: {
    hint: 'It puts out its light and moves around you. Hits and fire give it away',
    radius: 44,
    speed: 50,
    health: 1900,
    armour: 0,
    touchDamage: 24,
    attacks: [
      { wind: 0.7, beats: 3, every: 0.55, rest: 1.4, strike: { kind: 'fan', shots: 7, spread: 1.3, speed: 190, damage: 8 } },
      { wind: 0.4, beats: 1, every: 1.5, rest: 0.1, strike: { kind: 'veil', seconds: 1.5, speed: 330 } },
      { wind: 0.7, beats: 3, every: 0.6, rest: 1.6, strike: { kind: 'ring', shots: 20, speed: 165, damage: 8 } },
      { wind: 0.7, beats: 3, every: 1, rest: 1.6, strike: { kind: 'marks', count: 5, spread: 230, radius: 68, fuse: 1.15, damage: 20 } },
      { wind: 0.3, beats: 1, every: 1.3, rest: 0.1, furious: true, strike: { kind: 'veil', seconds: 1.3, speed: 380 } },
      { wind: 0.5, beats: 3, every: 0.4, rest: 1.6, furious: true, strike: { kind: 'fan', shots: 9, spread: 1.6, speed: 205, damage: 8 } },
    ],
  },
  heart: {
    hint: 'It knows what the other wardens knew, and never moves. Keep ahead of its beams',
    radius: 66,
    speed: 0,
    health: 19000,
    overload: 90,
    armour: 2,
    touchDamage: 26,
    attacks: [
      { wind: 0.6, beats: 1, every: 6.2, rest: 1.2, strike: { kind: 'sweep', arms: 3, turn: 0.32, aim: 1.2, seconds: 5, width: 30, damage: 15 } },
      { wind: 0.8, beats: 4, every: 1.2, rest: 1.6, strike: { kind: 'wall', shots: 23, spacing: 40, gap: 4, speed: 175, damage: 10 } },
      { wind: 0.7, beats: 1, every: 0.6, rest: 1.2, strike: { kind: 'call', enemy: 'stalker', count: 3, most: 4 } },
      { wind: 0.6, beats: 4, every: 1.3, rest: 1.6, strike: { kind: 'stamp', spacing: 125, reach: 3, radius: 60, fuse: 1.15, damage: 21 } },
      { wind: 0.7, beats: 8, every: 0.18, rest: 1.4, furious: true, strike: { kind: 'lines', arms: 6, step: 88, radius: 52, fuse: 1.1, damage: 23 } },
      { wind: 0.6, beats: 14, every: 0.45, rest: 1.8, furious: true, strike: { kind: 'ring', shots: 8, speed: 140, damage: 8, turn: 0.21 } },
    ],
  },
};

export const BOSS_KINDS = Object.keys(BOSSES) as BossKind[];

export type FoeKind = EnemyKind | BossKind;
/** Everyone there is to fight. */
export const FOES: Readonly<Record<FoeKind, FoeDef>> = { ...ENEMIES, ...BOSSES };
export const isBoss = (kind: FoeKind): kind is BossKind => kind in BOSSES;

/** How far to the side the middle of a gap can be, as a multiple of its width. */
export const GAP_STRAY = 1;

/** Below this share of its health a boss is furious: it has another attack, and rests less. */
export const FURY = 0.5;
export const FURIOUS_REST = 0.6;
/** Every so many seconds after a boss has overloaded, it hits twice as hard again. */
export const OVERLOAD_DOUBLES = 8;
/** From waking up to its first attack. */
export const FIRST_REST = 1.2;
/** Share of its health it gets back each second while you are out of its lair. */
export const MENDING = 0.05;
/** How near it wants to be. */
export const BOSS_DISTANCE = 230;
