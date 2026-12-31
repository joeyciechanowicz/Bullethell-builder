import { PROJECTILE_RANGE, PROJECTILE_SPEED, TICKS_PER_SECOND } from '../content/tuning.ts';
import type { Pipeline } from '../pipeline/pipeline.ts';
import type { Shot } from '../pipeline/types.ts';
import { firstContact, type Target, type Wall } from './projectiles.ts';

/** How long to wait for a gun's first shot when measuring it. */
const LONGEST_WARM_UP = 15 * TICKS_PER_SECOND;
/** Later shots are measured for this long too, as a gun can have barrels with different reach. */
const MEASURE_TICKS = TICKS_PER_SECOND;
/** Slow guns start working while enemies are still this far off, per second of warm-up. */
const APPROACH_SPEED = 120;
/** Another target must be this much nearer to take over, so the aim doesn't flicker. */
const SWITCH_MARGIN = 24;
/** Keeps firing until targets are this far past where it would start. */
const HOLD_MARGIN = 40;
/** Mines have no reach, so they are laid once enemies are this near. */
const MINE_REACH = 380;
/** Targets rarely keep going one way for longer than this. */
const LONGEST_LEAD = 0.8;
/** Those behind something solid only count when there is nobody else. */
const HIDDEN = 10_000;
/** Leading changes the distance, which changes the lead. This settles in a few rounds. */
const LEAD_ROUNDS = 3;

interface Position {
  x: number;
  y: number;
}

/** Aims at the nearest target, and holds the trigger while shots could reach it. */
export class AutoAim {
  target: Target | null = null;
  private walls: readonly Wall[] = [];
  /** Whether all of its shots can be stopped by a wall. */
  private readonly flying: boolean;
  private firing = false;
  private shotSpeed: number;
  private reach: number;
  /** How far enemies come while the gun gets going. */
  private readonly approach: number;

  constructor(gun: Pipeline) {
    const { reach, shotSpeed, warmUp, flying } = measure(gun.clone());
    this.flying = flying;
    this.shotSpeed = shotSpeed;
    this.reach = reach;
    this.approach = warmUp * APPROACH_SPEED;
  }

  /** Some guns shoot further once hot, which measuring them cold can't tell. */
  learn(shot: Shot): void {
    const reach = reachOf(shot);
    if (reach <= this.reach) return;
    this.reach = reach;
    if (flies(shot)) this.shotSpeed = PROJECTILE_SPEED * shot.velocity;
  }

  /** `aim` is null when there is nothing to aim at. */
  step(from: Position, targets: readonly Target[], walls: readonly Wall[] = []): { aim: number | null; fire: boolean } {
    this.walls = walls;
    const target = this.choose(from, targets);
    this.target = target;
    if (!target) return { aim: null, fire: (this.firing = false) };
    this.firing = gap(from, target) <= this.reach + this.approach + (this.firing ? HOLD_MARGIN : 0);

    // Aims where the target will be once a shot gets there.
    let { x, y } = target;
    for (let i = 0; i < LEAD_ROUNDS; i++) {
      const flight = Math.min(LONGEST_LEAD, Math.hypot(x - from.x, y - from.y) / this.shotSpeed);
      x = target.x + (target.vx ?? 0) * flight;
      y = target.y + (target.vy ?? 0) * flight;
    }
    return { aim: Math.atan2(y - from.y, x - from.x), fire: this.firing && !(this.flying && this.hidden(from, target)) };
  }

  /** Whether something solid is in between. */
  private hidden(from: Position, { x, y }: Target): boolean {
    return this.walls.some((w) => firstContact(w.x - from.x, w.y - from.y, x - from.x, y - from.y, w.radius) < Infinity);
  }

  private choose(from: Position, targets: readonly Target[]): Target | null {
    let nearest: Target | null = null;
    let nearestGap = Infinity;
    let currentGap = Infinity;
    for (const t of targets) {
      if (t.gone) continue;
      const distance = gap(from, t) + (this.hidden(from, t) ? HIDDEN : 0);
      if (t === this.target) currentGap = distance;
      if (distance < nearestGap) {
        nearest = t;
        nearestGap = distance;
      }
    }
    // Infinity means the current target is gone.
    return currentGap < Infinity && currentGap <= nearestGap + SWITCH_MARGIN ? this.target : nearest;
  }
}

function gap(from: Position, target: Target): number {
  return Math.hypot(target.x - from.x, target.y - from.y) - target.radius;
}

function flies({ mine, pulse }: Shot): boolean {
  return !mine && pulse === 0;
}

function reachOf({ range, velocity, mine, pulse }: Shot): number {
  return mine ? MINE_REACH : pulse || PROJECTILE_RANGE * range * velocity;
}

/** Runs a gun until it fires, to learn how far, how fast and how soon it shoots. */
function measure(gun: Pipeline): { reach: number; shotSpeed: number; warmUp: number; flying: boolean } {
  let reach = 0;
  let shotSpeed = PROJECTILE_SPEED;
  let firstShot = -1;
  let flying = true;
  for (let tick = 0; tick < (firstShot === -1 ? LONGEST_WARM_UP : firstShot + MEASURE_TICKS); tick++) {
    for (const event of gun.step(true)) {
      if (event.type !== 'shot') continue;
      if (firstShot === -1) firstShot = tick;
      flying &&= flies(event.shot);
      const distance = reachOf(event.shot);
      if (distance <= reach) continue;
      reach = distance;
      if (flies(event.shot)) shotSpeed = PROJECTILE_SPEED * event.shot.velocity;
    }
  }
  // A gun that never fires still gets its trigger held, so its problems show.
  if (firstShot === -1) return { reach: PROJECTILE_RANGE, shotSpeed, warmUp: 0, flying };
  return { reach, shotSpeed, warmUp: firstShot / TICKS_PER_SECOND, flying };
}
