import { TICKS_PER_SECOND } from '../sim/content/tuning.ts';

const STEP = 1000 / TICKS_PER_SECOND;
/** After a long pause, skip ahead instead of trying to catch up on every step. */
const MAX_STEPS_PER_FRAME = 5;

/** Keeps the game at 60 steps per second whatever the screen's refresh rate. */
export class FixedStep {
  private unspent = 0;

  /** Runs the steps due after `elapsed` milliseconds. Returns the seconds left over. */
  advance(elapsed: number, step: () => void): number {
    this.unspent += elapsed;
    let steps = 0;
    while (this.unspent >= STEP && steps < MAX_STEPS_PER_FRAME) {
      step();
      this.unspent -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.unspent = 0;
    return this.unspent / 1000;
  }
}
