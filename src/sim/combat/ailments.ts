import { type Ailment, AILMENT_KINDS, AILMENTS, DIZZY_TURN, STUN_PROOF } from '../content/ailments.ts';
import { TICKS_PER_SECOND } from '../content/tuning.ts';

const DT = 1 / TICKS_PER_SECOND;

/** What the player is suffering from, and for how much longer. */
export class Ailments {
  private readonly left = new Map<Ailment, number>();
  /** Seconds until a stun can take hold again. */
  private steady = 0;
  /** Which way steering goes wrong this time: 1 or -1. */
  private side = 1;

  /** Starts it, or starts it over. Returns whether it took hold. */
  add(kind: Ailment): boolean {
    if (kind === 'stun') {
      if (this.steady > 0) return false;
      this.steady = AILMENTS.stun.seconds + STUN_PROOF;
    }
    if (kind === 'dizzy' && !this.has('dizzy')) this.side *= -1;
    this.left.set(kind, AILMENTS[kind].seconds);
    return true;
  }

  has(kind: Ailment): boolean {
    return this.left.has(kind);
  }

  /** From 1 as it starts to 0 once it is over. */
  share(kind: Ailment): number {
    return (this.left.get(kind) ?? 0) / AILMENTS[kind].seconds;
  }

  get list(): Ailment[] {
    return AILMENT_KINDS.filter((kind) => this.has(kind));
  }

  /** How far off the player walks from where they steer, in radians. */
  get astray(): number {
    return this.side * DIZZY_TURN * this.share('dizzy');
  }

  get canMove(): boolean {
    return !this.has('stun');
  }

  get canShoot(): boolean {
    return !this.has('stun') && !this.has('jam');
  }

  step(): void {
    this.steady = Math.max(0, this.steady - DT);
    for (const [kind, left] of this.left) {
      if (left <= DT) this.left.delete(kind);
      else this.left.set(kind, left - DT);
    }
  }
}
