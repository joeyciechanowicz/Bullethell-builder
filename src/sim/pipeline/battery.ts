import { TICKS_PER_SECOND } from '../content/tuning.ts';
import type { Suit } from './types.ts';

/** The suit's battery, which a gun and a shield can share. */
export class Battery {
  charge: number;
  private readonly suit: Suit;

  constructor(suit: Suit) {
    this.suit = suit;
    this.charge = suit.batteryCapacity;
  }

  /** Call once per step, however many grids use it. */
  refill(): void {
    this.charge = Math.min(this.suit.batteryCapacity, this.charge + this.suit.recharge / TICKS_PER_SECOND);
  }

  spend(energy: number): void {
    this.charge = Math.max(0, this.charge - energy);
  }

  gain(energy: number): void {
    this.charge = Math.min(this.suit.batteryCapacity, this.charge + energy);
  }

  clone(): Battery {
    const copy = new Battery(this.suit);
    copy.charge = this.charge;
    return copy;
  }
}
