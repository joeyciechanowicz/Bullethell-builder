import { TICKS_PER_SECOND } from '../content/tuning.ts';
import type { Pipeline } from './pipeline.ts';

/** Long enough to cover a gun cooling down after overheating. */
const HORIZON = 15 * TICKS_PER_SECOND;
/** Spreads a long search over several steps, so it never causes a stutter. */
const STEPS_PER_TICK = 60;

export interface Wait {
  /** Since the last shot, or since the gun started working towards one. */
  elapsedTicks: number;
  totalTicks: number;
}

/**
 * Knows when a gun will next fire, by running a copy of it ahead of time. The answer is
 * exact for as long as the trigger stays as it is and nothing else drains the battery.
 */
export class ShotForecast {
  private readonly gun: Pipeline;
  private ahead: Pipeline;
  /** How many steps the copy is ahead of the gun. */
  private lead = 0;
  private found = false;
  private triggerHeld = false;
  private elapsed = 0;

  constructor(gun: Pipeline) {
    this.gun = gun;
    this.ahead = gun.clone();
  }

  /** The wait for the next shot, or null if none is coming or it is still being worked out. */
  get next(): Wait | null {
    return this.found ? { elapsedTicks: this.elapsed, totalTicks: this.elapsed + this.lead } : null;
  }

  /** Call when something about the gun has changed, as the copy won't know. */
  recheck(): void {
    this.ahead = this.gun.clone();
    this.lead = 0;
    this.found = false;
  }

  /** Call after each step of the gun, with the trigger it was given and whether it fired. */
  step(triggerHeld: boolean, fired: boolean): void {
    // A shield using the same battery can hold a shot up, so look again if it is late.
    const late = this.found && this.lead <= 1 && !fired;
    if (triggerHeld !== this.triggerHeld || late) {
      this.triggerHeld = triggerHeld;
      this.recheck();
    } else {
      this.lead--;
    }
    this.elapsed++;
    if (fired) {
      this.elapsed = 0;
      this.found = false;
    }
    for (let i = 0; i < STEPS_PER_TICK && !this.found && this.lead < HORIZON; i++) {
      this.found = this.ahead.step(triggerHeld).some((e) => e.type === 'shot');
      this.lead++;
    }
    // Nothing is coming, so the next wait starts from whenever that changes.
    if (!this.found && this.lead >= HORIZON) this.elapsed = 0;
  }
}
