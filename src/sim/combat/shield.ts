import type { Battery } from '../pipeline/battery.ts';
import { Pipeline } from '../pipeline/pipeline.ts';
import type { Build, ModuleCatalog, Shot, Suit } from '../pipeline/types.ts';

/** A pulse that takes a share of the health of everyone this near. */
export interface Slam {
  radius: number;
  share: number;
}

/** Runs hits through a shield grid, and says what gets to the player. */
export class Shield {
  readonly pipeline: Pipeline;
  /** All damage that came at the player. */
  incoming = 0;
  /** Damage that found no room in a collector. */
  missed = 0;
  /** Catches nothing while this is set. */
  down = false;
  /** Set by the last step: whether anything was caught. */
  caught = false;
  private catching = false;
  private through = 0;

  constructor(build: Build, catalog: ModuleCatalog, suit: Suit, battery: Battery) {
    this.pipeline = new Pipeline(build, catalog, suit, { shield: true, battery });
  }

  /** Share of all damage kept off the player, from 0 to 1. */
  get blocked(): number {
    if (this.incoming === 0) return 0;
    return 1 - (this.missed + this.pipeline.totals.leaked) / this.incoming;
  }

  /** Share of it that still has room, from 0 to 1. */
  get room(): number {
    return this.down ? 0 : this.pipeline.room;
  }

  hit(damage: number): void {
    this.incoming += damage;
    if (!this.down && this.pipeline.receive(damage)) {
      this.catching = true;
      return;
    }
    this.missed += damage;
    this.through += damage;
  }

  /** Call after the gun, which fills their shared battery. `pulses` are the radius of each, and `slams` those that hurt as well. */
  step(): { hurt: number; shots: Shot[]; pulses: number[]; slams: Slam[] } {
    let hurt = this.through;
    const shots: Shot[] = [];
    const pulses: number[] = [];
    const slams: Slam[] = [];
    this.through = 0;
    this.caught = this.catching;
    this.catching = false;
    for (const event of this.pipeline.step(false)) {
      if (event.type === 'leaked') hurt += event.charge;
      else if (event.type === 'shot') shots.push(event.shot);
      else if (event.type === 'pulse') {
        pulses.push(event.radius);
        if (event.share > 0) slams.push(event);
      }
    }
    return { hurt, shots, pulses, slams };
  }
}
