import {
  BLAST_RADIUS,
  MINE_ARM_SECONDS,
  MINE_BLAST_RADIUS,
  MINE_LIMIT,
  MINE_SECONDS,
  MINE_TRIGGER,
  PROJECTILE_RADIUS,
  PROJECTILE_RANGE,
  PROJECTILE_SPEED,
  TICKS_PER_SECOND,
} from '../content/tuning.ts';
import { combined } from '../pipeline/packet.ts';
import type { Shot, Tricks } from '../pipeline/types.ts';
import { ARENA_SIZE, type ArenaSize } from './arena.ts';
import { SpatialGrid } from './spatial-grid.ts';

const DT = 1 / TICKS_PER_SECOND;
/** Past this share of the limit, barrels fire single, stronger projectiles. */
const CROWDED = 0.8;
/** How far behind what it hits a shot drags things to, so that they end up further from the player. */
const PULL_BEHIND = 45;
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
  chill: number;
  /** How much of the damage is lightning. */
  arc: number;
  tricks?: Tricks;
  /** Whether it was caught in an explosion, and not hit by the shot itself. */
  explosion: boolean;
}

export interface Mine extends Omit<Load, 'blast'> {
  x: number;
  y: number;
  age: number;
}

/** Drags everything near it together. */
export interface Pull {
  x: number;
  y: number;
  radius: number;
}

export interface Blast {
  x: number;
  y: number;
  radius: number;
  burn: number;
  chill: number;
  damage: number;
  /** All the burn of the shot, whether or not the explosion passes it on. */
  fire: number;
  tricks?: Tricks;
}

/** What a shot delivers. Shared out between its pellets. */
export type Load = Pick<Shot, 'damage' | 'burn' | 'blast' | 'chill' | 'arc' | 'tricks'>;
const NOTHING: Load = { damage: 0, burn: 0, blast: 0, chill: 0, arc: 0 };

type Strike<T extends Target> = (hit: Hit<T>) => void;

/** Something solid that no shot gets through. */
export interface Wall {
  x: number;
  y: number;
  radius: number;
}

/** Every shot in the air, and every mine on the ground. Only entries below `count` are alive. */
export class Projectiles {
  count = 0;
  readonly limit: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly damage: Float64Array;
  readonly burn: Float64Array;
  /** Part of the damage that goes off at the first hit. */
  readonly blast: Float64Array;
  readonly chill: Float64Array;
  /** Part of the damage that is lightning. */
  readonly arc: Float64Array;
  readonly tricks: (Tricks | undefined)[] = [];
  /** Distance left before it fades out. */
  readonly reach: Float32Array;
  /** Enemies it can still go through. */
  private readonly pierce: Uint8Array;
  private readonly pull: Float32Array;
  /** Those it already went through. Only kept for shots that pierce. */
  private readonly passed: (Target[] | null)[] = [];
  mines: Mine[] = [];
  /** Those near enough to matter. */
  walls: readonly Wall[] = [];
  /** Fired since the last step, which they go off in. */
  private pulses: { load: Omit<Load, 'blast'>; radius: number; x: number; y: number }[] = [];
  /** Everything that went off in the last step. */
  blasts: Blast[] = [];
  /** Everything that drags things together in this step. */
  pulls: Pull[] = [];
  /** Damage dealt beyond what was fired, by hitting several targets with one shot. */
  extra = 0;
  /** Multiplies how far explosions reach. */
  blastReach = 1;
  /** What found no room, added to the next shot that does. */
  private waiting = NOTHING;
  private readonly grid: SpatialGrid;
  private readonly size: Readonly<ArenaSize>;
  private biggest = 0;

  constructor(limit: number, size = ARENA_SIZE) {
    this.size = size;
    this.grid = new SpatialGrid(size.width, size.height, 40, TARGET_LIMIT);
    this.limit = limit;
    this.x = new Float32Array(limit);
    this.y = new Float32Array(limit);
    this.vx = new Float32Array(limit);
    this.vy = new Float32Array(limit);
    this.damage = new Float64Array(limit);
    this.burn = new Float64Array(limit);
    this.blast = new Float64Array(limit);
    this.chill = new Float64Array(limit);
    this.arc = new Float64Array(limit);
    this.reach = new Float32Array(limit);
    this.pierce = new Uint8Array(limit);
    this.pull = new Float32Array(limit);
  }

  fire(shot: Shot, x: number, y: number, angle: number, random: () => number): void {
    if (shot.mine) {
      const { damage, burn, chill, arc, tricks } = shot;
      this.mines.push({ x, y, damage, burn, chill, arc, tricks, age: 0 });
      return;
    }
    if (shot.pulse > 0) {
      this.burst(shot, x, y, shot.pulse);
      return;
    }
    const crowded = this.count >= this.limit * CROWDED;
    const pellets = Math.min(crowded ? 1 : shot.pellets, this.limit - this.count);
    const load: Load = {
      damage: shot.damage + this.waiting.damage,
      burn: shot.burn + this.waiting.burn,
      blast: shot.blast + this.waiting.blast,
      chill: shot.chill + this.waiting.chill,
      arc: shot.arc + this.waiting.arc,
      tricks: combined(shot.tricks, this.waiting.tricks),
    };
    if (pellets === 0) {
      this.waiting = load;
      return;
    }
    this.waiting = NOTHING;
    const speed = PROJECTILE_SPEED * shot.velocity;
    for (let p = 0; p < pellets; p++) {
      // Each pellet gets its own slice of the spread, so a volley always fans out.
      const direction = angle + ((p + random()) / pellets - 0.5) * shot.spread;
      const i = this.count++;
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = Math.cos(direction) * speed;
      this.vy[i] = Math.sin(direction) * speed;
      this.damage[i] = load.damage / pellets;
      this.burn[i] = load.burn / pellets;
      this.blast[i] = load.blast / pellets;
      this.chill[i] = load.chill / pellets;
      this.arc[i] = load.arc / pellets;
      this.tricks[i] = load.tricks;
      this.reach[i] = PROJECTILE_RANGE * shot.range * shot.velocity;
      this.pierce[i] = shot.pierce;
      this.pull[i] = shot.pull;
      this.passed[i] = shot.pierce > 0 ? [] : null;
    }
  }

  /** Goes off in the next step, hitting everything this near. */
  burst(load: Omit<Load, 'blast'>, x: number, y: number, radius: number): void {
    this.pulses.push({ load, x, y, radius });
  }

  /** Moves everything one step, reporting each hit as it lands. */
  step<T extends Target>(targets: readonly T[], strike: Strike<T>): void {
    this.blasts = [];
    this.pulls = [];
    if (this.count === 0 && this.mines.length === 0 && this.pulses.length === 0) return;
    this.grid.rebuild(targets);
    this.biggest = 0;
    for (const t of targets) this.biggest = Math.max(this.biggest, t.radius);
    for (const { load, x, y, radius } of this.pulses) this.explode(load, x, y, radius, targets, strike);
    this.pulses = [];
    this.stepMines(targets, strike);
    for (let i = this.count - 1; i >= 0; i--) {
      const speed = Math.hypot(this.vx[i], this.vy[i]);
      const travel = Math.min(speed * DT, this.reach[i]);
      const dx = (this.vx[i] / speed) * travel;
      const dy = (this.vy[i] / speed) * travel;
      if (this.hitAlong(i, dx, dy, travel, targets, strike)) {
        this.remove(i);
        continue;
      }
      this.x[i] += dx;
      this.y[i] += dy;
      this.reach[i] -= travel;
      const outside = this.x[i] < 0 || this.y[i] < 0 || this.x[i] > this.size.width || this.y[i] > this.size.height;
      if (outside || this.reach[i] <= 0) this.remove(i);
    }
  }

  /** How far along its step a shot runs into a wall. */
  private wallAlong(i: number, dx: number, dy: number): number {
    let first = Infinity;
    for (const w of this.walls) first = Math.min(first, firstContact(w.x - this.x[i], w.y - this.y[i], dx, dy, w.radius));
    return first;
  }

  /** Hits everything in one shot's way. Returns whether that stopped it. */
  private hitAlong<T extends Target>(
    i: number, dx: number, dy: number, travel: number, targets: readonly T[], strike: Strike<T>,
  ): boolean {
    const passed = this.passed[i];
    const wall = this.walls.length > 0 ? this.wallAlong(i, dx, dy) : Infinity;
    for (;;) {
      // Check the whole path, as fast shots cover more than a target's width in one step.
      let first = Infinity;
      let struck: T | null = null;
      this.grid.near(this.x[i] + dx / 2, this.y[i] + dy / 2, travel / 2 + this.biggest + PROJECTILE_RADIUS, (index) => {
        const t = targets[index];
        if (t.gone || passed?.includes(t)) return;
        const at = firstContact(t.x - this.x[i], t.y - this.y[i], dx, dy, t.radius + PROJECTILE_RADIUS);
        if (at < first) {
          first = at;
          struck = t;
        }
      });
      if (wall < Infinity && wall <= first) {
        // Whatever it carries still goes off, and can reach around the corner.
        if (this.blast[i] > 0) this.goOff(i, this.x[i] + dx * wall, this.y[i] + dy * wall, targets, strike);
        return true;
      }
      if (!struck) return false;

      const x = this.x[i] + dx * first;
      const y = this.y[i] + dy * first;
      const blast = this.blast[i];
      const direct = this.damage[i] - blast;
      if (passed && passed.length > 0) this.extra += direct + this.burn[i];
      strike({ target: struck, x, y, damage: direct, burn: this.burn[i], chill: this.chill[i], arc: this.arc[i], tricks: this.tricks[i], explosion: false });
      if (blast > 0) {
        this.goOff(i, x, y, targets, strike);
        // Only goes off once, however many enemies the rest goes through.
        this.damage[i] = direct;
        this.blast[i] = 0;
      }
      if (this.pull[i] > 0) {
        const behind = PULL_BEHIND / travel;
        this.pulls.push({ x: x + dx * behind, y: y + dy * behind, radius: this.pull[i] });
      }
      if (this.pierce[i] === 0) return true;
      this.pierce[i]--;
      passed!.push(struck);
    }
  }

  private stepMines<T extends Target>(targets: readonly T[], strike: Strike<T>): void {
    const tooMany = this.mines.length - MINE_LIMIT;
    this.mines = this.mines.filter((mine, n) => {
      mine.age += DT;
      let due = n < tooMany || mine.age >= MINE_SECONDS;
      if (!due && mine.age >= MINE_ARM_SECONDS) {
        this.grid.near(mine.x, mine.y, MINE_TRIGGER + this.biggest, (index) => {
          const t = targets[index];
          if (!t.gone && edgeDistance(t, mine.x, mine.y) <= MINE_TRIGGER) due = true;
          return due;
        });
      }
      if (due) this.explode(mine, mine.x, mine.y, MINE_BLAST_RADIUS, targets, strike);
      return !due;
    });
  }

  /** The part of a shot that explodes. The rest of it hits whoever is in its way. */
  private goOff<T extends Target>(i: number, x: number, y: number, targets: readonly T[], strike: Strike<T>): void {
    this.explode({ damage: this.blast[i], burn: 0, chill: 0, arc: 0, tricks: this.tricks[i] }, x, y, BLAST_RADIUS, targets, strike, this.burn[i]);
  }

  private explode<T extends Target>(
    { damage, burn, chill, arc, tricks }: Omit<Load, 'blast'>, x: number, y: number, usual: number, targets: readonly T[], strike: Strike<T>, fire = burn,
  ): void {
    const radius = usual * this.blastReach * (1 + (tricks?.wide ?? 0));
    this.blasts.push({ x, y, radius, burn, chill, damage, fire, tricks });
    let dealt = 0;
    this.grid.near(x, y, radius + this.biggest, (index) => {
      const target = targets[index];
      // Shots land a little outside what they hit, which should still take all of it.
      const distance = Math.max(0, edgeDistance(target, x, y) - PROJECTILE_RADIUS);
      if (target.gone || distance > radius) return;
      const share = 1 - (0.5 * distance) / radius;
      dealt += (damage + burn) * share;
      strike({ target, x: target.x, y: target.y, damage: damage * share, burn: burn * share, chill: chill * share, arc: arc * share, tricks, explosion: true });
    });
    this.extra += Math.max(0, dealt - damage - burn);
  }

  private remove(i: number): void {
    const last = --this.count;
    for (const values of [this.x, this.y, this.vx, this.vy, this.damage, this.burn, this.blast, this.chill, this.arc, this.reach, this.pierce, this.pull]) {
      values[i] = values[last];
    }
    this.tricks[i] = this.tricks[last];
    this.passed[i] = this.passed[last];
    this.passed[last] = null;
  }
}

/** From a point to the nearest part of a target. */
function edgeDistance(target: Target, x: number, y: number): number {
  return Math.max(0, Math.hypot(target.x - x, target.y - y) - target.radius);
}

/** How far along a step, from 0 to 1, a point first touches a circle. Infinity if it misses. */
export function firstContact(toX: number, toY: number, dx: number, dy: number, radius: number): number {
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
