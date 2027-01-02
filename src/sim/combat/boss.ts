import {
  BOSS_DISTANCE, BOSSES, type BossAttack, type BossDef, type BossKind, type BossStrike, FIRST_REST, FURIOUS_REST, FURY, GAP_STRAY, MENDING, OVERLOAD_DOUBLES,
} from '../content/bosses.ts';
import type { Ailment, Blow } from '../content/ailments.ts';
import type { EnemyKind } from '../content/enemies.ts';
import { PLAYER_RADIUS, TICKS_PER_SECOND } from '../content/tuning.ts';
import type { Enemy } from './battle.ts';

const DT = 1 / TICKS_PER_SECOND;
const FULL_TURN = Math.PI * 2;

type Spot = { x: number; y: number };
/** Seconds until a beam can hurt again. */
const BEAM_EVERY = 0.5;
type Charge = Extract<BossStrike, { kind: 'charge' }>;

/** Ground that is about to blow up. */
export interface Mark extends Spot {
  radius: number;
  damage: number;
  ailment?: Ailment;
  /** Seconds from when it showed up until it goes off. */
  fuse: number;
  left: number;
}

/** What a boss can do to the battle around it. */
export interface BossActs {
  shoot(from: Spot, angle: number, speed: number, damage: number): void;
  /** `wreck` is the size of what it leaves behind, if anything. */
  mark(at: Spot, radius: number, fuse: number, blow: Blow, wreck?: number): void;
  call(kind: EnemyKind, at: Spot, most?: number): void;
  /** Moves the player towards this spot, or away from it if the distance is below 0. */
  drag(to: Spot, distance: number): void;
  /** Hits the player, whatever shield they have. */
  strike(blow: Blow): void;
  /** Where the player is going to be by then. */
  ahead(seconds: number): Spot;
  /** Moves everyone but the boss sideways. */
  carry(distance: number): void;
  random(): number;
}

/** Decides what a boss does next. Its body is an enemy like any other. */
export class Boss {
  /** Only fights while the player is in its lair. */
  awake = false;
  /** A charge under way, or about to be. */
  rush: { angle: number; aim: number; left: number; charge: Charge } | null = null;
  /** Drawing the player in, or pushing them away. */
  breath: { pull: number; left: number; seconds: number } | null = null;
  /** Moving the floor, in units per second to the right. */
  haul: { speed: number; left: number } | null = null;
  private hauls = 0;
  /** Its light is out, and it is going around the player, one way or the other. */
  veil: { speed: number; left: number } | null = null;
  /** They don't turn, or hurt, until `aim` has run out. */
  beams: { angle: number; arms: number; turn: number; aim: number; left: number; width: number; blow: Blow } | null = null;
  private sweeps = 0;
  private seared = 0;
  readonly kind: BossKind;
  readonly body: Enemy;
  private readonly def: BossDef;
  private readonly home: Spot;
  private attack: BossAttack | null = null;
  private attacks = 0;
  private beat = 0;
  private left = FIRST_REST;
  /** Seconds it has been fighting. */
  private clock = 0;
  /** Where rings and lines point. */
  private angle = 0;
  /** The middle of the squares being stamped. */
  private middle: Spot = { x: 0, y: 0 };

  constructor(kind: BossKind, body: Enemy) {
    this.kind = kind;
    this.def = BOSSES[kind];
    this.body = body;
    this.home = { x: body.x, y: body.y };
  }

  get furious(): boolean {
    return this.body.health <= this.body.maxHealth * FURY;
  }

  /** Seconds until it overloads, below 0 once it has, or null if it never does. */
  get untilOverload(): number | null {
    return this.def.overload === undefined ? null : this.def.overload - this.clock;
  }

  /** Multiplies the damage it does. */
  get rage(): number {
    return 2 ** (Math.max(0, -(this.untilOverload ?? 0)) / OVERLOAD_DOUBLES);
  }

  /** How far it is into the warning before an attack, from 0 to 1. */
  get winding(): number {
    return this.attack && this.beat === 0 ? 1 - this.left / this.attack.wind : 0;
  }

  step(player: Spot, acts: BossActs): void {
    const { body } = this;
    if (!this.awake) {
      body.health = Math.min(body.maxHealth, body.health + body.maxHealth * MENDING * DT);
      this.attack = this.rush = this.breath = this.haul = this.veil = this.beams = null;
      this.left = FIRST_REST;
      // It calms down as it mends.
      this.clock = this.def.overload === undefined ? 0 : Math.max(0, Math.min(this.clock, this.def.overload) - this.def.overload * MENDING * DT);
      return;
    }
    this.clock += DT;
    if (this.breath) {
      acts.drag(body, this.breath.pull * DT);
      this.breath.left -= DT;
      if (this.breath.left <= 0) this.breath = null;
    }
    if (this.haul) {
      acts.carry(this.haul.speed * DT);
      this.haul.left -= DT;
      if (this.haul.left <= 0) this.haul = null;
    }
    if (this.veil && (this.veil.left -= DT) <= 0) this.veil = null;
    if (this.beams) this.sweep(this.beams, player, acts);
    if (this.rush) return this.charge(acts);
    this.left -= DT;
    if (this.left > 0) return;
    const { attack } = this;
    if (!attack) {
      const { attacks } = this.def;
      // Those it can't do yet are passed over.
      do this.attack = attacks[this.attacks++ % attacks.length];
      while (this.attack.furious && !this.furious);
      this.beat = 0;
      this.left = this.attack.wind;
    } else if (this.beat === attack.beats) {
      this.attack = null;
      this.left = attack.rest * (this.furious ? FURIOUS_REST : 1);
    } else {
      this.strike(attack.strike, player, acts);
      this.beat++;
      this.left += attack.every;
    }
  }

  /** Units per second it wants to go, before anything slows it. */
  heading(player: Spot): { vx: number; vy: number; steady: boolean } {
    const { body, rush, home } = this;
    if (rush) {
      const speed = rush.aim > 0 ? 0 : rush.charge.speed;
      return { vx: Math.cos(rush.angle) * speed, vy: Math.sin(rush.angle) * speed, steady: true };
    }
    if (this.veil) {
      const [toX, toY] = [player.x - body.x, player.y - body.y];
      const away = Math.hypot(toX, toY) || 1;
      const around = this.veil.speed;
      // Never through the player.
      const nearer = Math.max(-1, Math.min(1, (away - BOSS_DISTANCE) / 60)) * Math.abs(around) * 0.6;
      return { vx: (toX * nearer - toY * around) / away, vy: (toY * nearer + toX * around) / away, steady: true };
    }
    const goal = this.awake ? player : home;
    const dx = goal.x - body.x;
    const dy = goal.y - body.y;
    const distance = Math.hypot(dx, dy) || 1;
    const { speed } = this.def;
    if (!this.awake) return distance < 5 ? { vx: 0, vy: 0, steady: true } : { vx: (dx / distance) * speed, vy: (dy / distance) * speed, steady: true };
    if (distance > BOSS_DISTANCE) return { vx: (dx / distance) * speed, vy: (dy / distance) * speed, steady: false };
    return { vx: (-dy / distance) * speed * 0.5 * body.turn, vy: (dx / distance) * speed * 0.5 * body.turn, steady: false };
  }

  private strike(strike: BossStrike, player: Spot, acts: BossActs): void {
    const { body } = this;
    const toPlayer = Math.atan2(player.y - body.y, player.x - body.x);
    switch (strike.kind) {
      case 'ring':
        this.ring(strike.shots, strike.speed, strike.damage, acts);
        this.angle += strike.turn ?? FULL_TURN / strike.shots / 2;
        return;
      case 'fan':
        for (let i = 0; i < strike.shots; i++) {
          const aside = (i / (strike.shots - 1) - 0.5) * strike.spread;
          acts.shoot(body, toPlayer + aside, strike.speed, strike.damage);
        }
        return;
      case 'marks':
      case 'drop':
        for (let i = 0; i < strike.count; i++) {
          const out = strike.spread * Math.sqrt(acts.random());
          const angle = acts.random() * FULL_TURN;
          const at = i === 0 ? { x: player.x, y: player.y } : i === 1 ? acts.ahead(strike.fuse) : { x: player.x + Math.cos(angle) * out, y: player.y + Math.sin(angle) * out };
          acts.mark(at, strike.radius, strike.fuse, strike, strike.kind === 'drop' ? strike.wreck : undefined);
        }
        return;
      case 'stamp': {
        if (this.beat === 0) this.middle = { ...player };
        const { spacing, reach } = strike;
        for (let i = -reach; i <= reach; i++) {
          for (let j = -reach; j <= reach; j++) {
            if ((i + j + this.beat) % 2) continue;
            acts.mark({ x: this.middle.x + i * spacing, y: this.middle.y + j * spacing }, strike.radius, strike.fuse, strike);
          }
        }
        return;
      }
      case 'cage':
        acts.mark({ x: player.x, y: player.y }, strike.radius, strike.fuse, strike);
        for (let i = 0; i < strike.count; i++) {
          const angle = (i / strike.count) * FULL_TURN;
          acts.mark({ x: player.x + Math.cos(angle) * strike.out, y: player.y + Math.sin(angle) * strike.out }, strike.radius, strike.fuse, strike);
        }
        return;
      case 'veil':
        this.veil = { speed: strike.speed * (acts.random() < 0.5 ? 1 : -1), left: strike.seconds };
        return;
      case 'sweep': {
        const { arms, turn, aim, seconds, width, damage, ailment } = strike;
        // The player starts right between two of them.
        this.beams = { angle: toPlayer + Math.PI / arms, arms, turn: this.sweeps++ % 2 ? -turn : turn, aim, left: seconds, width, blow: { damage, ailment } };
        return;
      }
      case 'haul':
        this.haul = { speed: this.hauls++ % 2 ? -strike.speed : strike.speed, left: strike.seconds };
        return;
      case 'lines': {
        if (this.beat === 0) this.angle = toPlayer;
        const out = body.radius + strike.step * (this.beat + 0.5);
        for (let i = 0; i < strike.arms; i++) {
          const angle = this.angle + (i / strike.arms) * FULL_TURN;
          acts.mark({ x: body.x + Math.cos(angle) * out, y: body.y + Math.sin(angle) * out }, strike.radius, strike.fuse, strike);
        }
        return;
      }
      case 'call':
        for (let i = 0; i < strike.count; i++) {
          const angle = ((i + acts.random()) / strike.count) * FULL_TURN;
          const out = body.radius + 40;
          acts.call(strike.enemy, { x: body.x + Math.cos(angle) * out, y: body.y + Math.sin(angle) * out }, strike.most);
        }
        return;
      case 'wall': {
        // Somewhere near the middle, so there is always time to reach it.
        const middle = (strike.shots - strike.gap) / 2;
        const from = Math.round(middle + (acts.random() * 2 - 1) * strike.gap * GAP_STRAY);
        for (let i = 0; i < strike.shots; i++) {
          if (i >= from && i < from + strike.gap) continue;
          const aside = (i - (strike.shots - 1) / 2) * strike.spacing;
          acts.shoot({ x: body.x - Math.sin(toPlayer) * aside, y: body.y + Math.cos(toPlayer) * aside }, toPlayer, strike.speed, strike.damage);
        }
        return;
      }
      case 'breath':
        this.breath = { pull: strike.pull, left: strike.seconds, seconds: strike.seconds };
        return;
      case 'charge':
        this.rush = { angle: toPlayer, aim: strike.aim, left: strike.seconds, charge: strike };
    }
  }

  private sweep(beams: NonNullable<Boss['beams']>, player: Spot, acts: BossActs): void {
    if (beams.aim > 0) {
      beams.aim -= DT;
      return;
    }
    beams.angle += beams.turn * DT;
    beams.left -= DT;
    if (beams.left <= 0) this.beams = null;
    this.seared = Math.max(0, this.seared - DT);
    if (this.seared > 0) return;
    const [toX, toY] = [player.x - this.body.x, player.y - this.body.y];
    for (let i = 0; i < beams.arms; i++) {
      const angle = beams.angle + (i / beams.arms) * FULL_TURN;
      const ahead = toX * Math.cos(angle) + toY * Math.sin(angle);
      const aside = Math.abs(toY * Math.cos(angle) - toX * Math.sin(angle));
      if (ahead < 0 || aside > beams.width / 2 + PLAYER_RADIUS) continue;
      this.seared = BEAM_EVERY;
      acts.strike(beams.blow);
      return;
    }
  }

  private charge(acts: BossActs): void {
    const rush = this.rush!;
    if (rush.aim > 0) {
      rush.aim -= DT;
      return;
    }
    rush.left -= DT;
    if (rush.left > 0) return;
    this.rush = null;
    this.ring(rush.charge.shots, rush.charge.shotSpeed, rush.charge.damage, acts);
  }

  private ring(shots: number, speed: number, damage: number, acts: BossActs): void {
    for (let i = 0; i < shots; i++) acts.shoot(this.body, this.angle + (i / shots) * FULL_TURN, speed, damage);
  }
}
