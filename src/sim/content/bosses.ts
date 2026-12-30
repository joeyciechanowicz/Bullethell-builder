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
  /** More enemies, beside the boss. */
  | { kind: 'call'; enemy: EnemyKind; count: number }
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

export interface BossDef extends EnemyDef {
  /** Comes round in this order, so it can be learned. */
  attacks: readonly BossAttack[];
}

export type BossKind = 'hive' | 'kiln' | 'ram';

export const BOSSES: Readonly<Record<BossKind, BossDef>> = {
  hive: {
    name: 'The Hive',
    hint: 'It calls swarms to its side. Bring something that hits many at once',
    radius: 54,
    speed: 45,
    health: 2900,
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
  kiln: {
    name: 'The Kiln',
    hint: 'It sets the ground off under you. Travel light, or bring a strong shield',
    radius: 50,
    speed: 40,
    health: 3000,
    armour: 0,
    touchDamage: 20,
    attacks: [
      { wind: 0.7, beats: 6, every: 0.5, rest: 1.6, strike: { kind: 'marks', count: 1, spread: 0, radius: 78, fuse: 1.05, damage: 20 } },
      { wind: 0.8, beats: 22, every: 0.15, rest: 1.8, strike: { kind: 'ring', shots: 4, speed: 150, damage: 7, turn: 0.2 } },
      { wind: 0.8, beats: 3, every: 1.1, rest: 1.8, strike: { kind: 'marks', count: 7, spread: 300, radius: 70, fuse: 1.3, damage: 20 } },
      { wind: 0.9, beats: 9, every: 0.16, rest: 2, furious: true, strike: { kind: 'lines', arms: 5, step: 85, radius: 55, fuse: 1.1, damage: 24 } },
    ],
  },
  ram: {
    name: 'The Ram',
    hint: 'It is armoured, and charges at you. Bring heavy hits or burn',
    radius: 46,
    speed: 60,
    health: 2100,
    armour: 5,
    touchDamage: 26,
    attacks: [
      { wind: 0.4, beats: 2, every: 0.5, rest: 1.8, strike: { kind: 'charge', aim: 0.75, speed: 680, seconds: 0.65, shots: 12, shotSpeed: 160, damage: 7 } },
      { wind: 0.7, beats: 3, every: 0.65, rest: 1.6, strike: { kind: 'fan', shots: 9, spread: 1.7, speed: 185, damage: 7 } },
      { wind: 0.8, beats: 5, every: 0.22, rest: 1.8, strike: { kind: 'lines', arms: 8, step: 95, radius: 48, fuse: 0.9, damage: 20 } },
      { wind: 0.4, beats: 4, every: 0.2, rest: 2.4, furious: true, strike: { kind: 'charge', aim: 0.55, speed: 760, seconds: 0.55, shots: 14, shotSpeed: 170, damage: 7 } },
    ],
  },
};

export const BOSS_KINDS = Object.keys(BOSSES) as BossKind[];
export const nextBoss = (kind: BossKind): BossKind => BOSS_KINDS[(BOSS_KINDS.indexOf(kind) + 1) % BOSS_KINDS.length];

export type FoeKind = EnemyKind | BossKind;
/** Everyone there is to fight. */
export const FOES: Readonly<Record<FoeKind, EnemyDef>> = { ...ENEMIES, ...BOSSES };
export const isBoss = (kind: FoeKind): kind is BossKind => kind in BOSSES;

/** Below this share of its health a boss is furious: it has another attack, and rests less. */
export const FURY = 0.5;
export const FURIOUS_REST = 0.6;
/** From waking up to its first attack. */
export const FIRST_REST = 1.2;
/** Share of its health it gets back each second while you are out of its lair. */
export const MENDING = 0.05;
/** How near it wants to be. */
export const BOSS_DISTANCE = 230;
