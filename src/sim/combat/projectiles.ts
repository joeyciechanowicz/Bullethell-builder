import {
  PROJECTILE_RADIUS,
  PROJECTILE_RANGE,
  PROJECTILE_SPEED,
  TICKS_PER_SECOND,
} from '../content/tuning.ts';
import type { Shot } from '../pipeline/types.ts';
import { ARENA_SIZE } from './arena.ts';
import { SpatialGrid } from './spatial-grid.ts';

const DT = 1 / TICKS_PER_SECOND;
/** Past this share of the limit, barrels fire single, stronger projectiles. */
const CROWDED = 0.8;
/** The most targets there can be at once. */
const TARGET_LIMIT = 1000;

export interface Target {
  x: number;
  y: number;
  radius: number;
  /** Units per second, for targets that move. */
  vx?: number;
  vy?: number;
  /** Set once destroyed, so shots pass through to whatever is behind. */
  gone?: boolean;
}

export interface Hit<T extends Target = Target> {
  target: T;
  x: number;
  y: number;
  damage: number;
  burn: number;
}

/** Every shot in the air. Only entries below `count` are alive. */
export class Projectiles {
  count = 0;
  readonly limit: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly damage: Float64Array;
  readonly burn: Float64Array;
  /** Distance left before it fades out. */
  readonly reach: Float32Array;
  /** Damage that found no room, added to the next shot that does. */
  private waiting = { damage: 0, burn: 0 };
  private readonly grid = new SpatialGrid(ARENA_SIZE.width, ARENA_SIZE.height, 40, TARGET_LIMIT);

  constructor(limit: number) {
    this.limit = limit;
    this.x = new Float32Array(limit);
    this.y = new Float32Array(limit);
    this.vx = new Float32Array(limit);
    this.vy = new Float32Array(limit);
    this.damage = new Float64Array(limit);
    this.burn = new Float64Array(limit);
    this.reach = new Float32Array(limit);
  }

  fire(shot: Shot, x: number, y: number, angle: number, random: () => number): void {
    const crowded = this.count >= this.limit * CROWDED;
    const pellets = Math.min(crowded ? 1 : shot.pellets, this.limit - this.count);
    if (pellets === 0) {
      this.waiting.damage += shot.damage;
      this.waiting.burn += shot.burn;
      return;
    }
    const damage = (shot.damage + this.waiting.damage) / pellets;
    const burn = (shot.burn + this.waiting.burn) / pellets;
    this.waiting = { damage: 0, burn: 0 };
    const speed = PROJECTILE_SPEED * shot.velocity;
    for (let p = 0; p < pellets; p++) {
      // Each pellet gets its own slice of the spread, so a volley always fans out.
      const direction = angle + ((p + random()) / pellets - 0.5) * shot.spread;
      const i = this.count++;
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = Math.cos(direction) * speed;
      this.vy[i] = Math.sin(direction) * speed;
      this.damage[i] = damage;
      this.burn[i] = burn;
      this.reach[i] = PROJECTILE_RANGE * shot.range * shot.velocity;
    }
  }

  /** Moves everything one step, reporting each hit as it lands. */
  step<T extends Target>(targets: readonly T[], strike: (hit: Hit<T>) => void): void {
    if (this.count === 0) return;
    this.grid.rebuild(targets);
    let biggest = 0;
    for (const t of targets) biggest = Math.max(biggest, t.radius);
    for (let i = this.count - 1; i >= 0; i--) {
      const speed = Math.hypot(this.vx[i], this.vy[i]);
      const travel = Math.min(speed * DT, this.reach[i]);
      const dx = (this.vx[i] / speed) * travel;
      const dy = (this.vy[i] / speed) * travel;

      // Check the whole path, as fast shots cover more than a target's width in one step.
      let first = Infinity;
      let struck: T | null = null;
      this.grid.near(this.x[i] + dx / 2, this.y[i] + dy / 2, travel / 2 + biggest + PROJECTILE_RADIUS, (index) => {
        const t = targets[index];
        if (t.gone) return;
        const at = firstContact(t.x - this.x[i], t.y - this.y[i], dx, dy, t.radius + PROJECTILE_RADIUS);
        if (at < first) {
          first = at;
          struck = t;
        }
      });

      if (struck) {
        strike({
          target: struck,
          x: this.x[i] + dx * first,
          y: this.y[i] + dy * first,
          damage: this.damage[i],
          burn: this.burn[i],
        });
        this.remove(i);
        continue;
      }
      this.x[i] += dx;
      this.y[i] += dy;
      this.reach[i] -= travel;
      const outside = this.x[i] < 0 || this.y[i] < 0 || this.x[i] > ARENA_SIZE.width || this.y[i] > ARENA_SIZE.height;
      if (outside || this.reach[i] <= 0) this.remove(i);
    }
  }

  private remove(i: number): void {
    const last = --this.count;
    for (const values of [this.x, this.y, this.vx, this.vy, this.damage, this.burn, this.reach]) {
      values[i] = values[last];
    }
  }
}

/** How far along a step, from 0 to 1, a point first touches a circle. Infinity if it misses. */
function firstContact(toX: number, toY: number, dx: number, dy: number, radius: number): number {
  const outside = toX * toX + toY * toY - radius * radius;
  if (outside <= 0) return 0;
  const approach = toX * dx + toY * dy;
  const length = dx * dx + dy * dy;
  if (approach <= 0 || length === 0) return Infinity;
  const discriminant = approach * approach - length * outside;
  if (discriminant < 0) return Infinity;
  const at = (approach - Math.sqrt(discriminant)) / length;
  return at <= 1 ? at : Infinity;
}
