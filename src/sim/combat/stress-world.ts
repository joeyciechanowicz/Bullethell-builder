import { TICKS_PER_SECOND } from '../content/tuning.ts';
import { createRandom } from '../random.ts';
import { SpatialGrid } from './spatial-grid.ts';

const DT = 1 / TICKS_PER_SECOND;
const ENEMY_SPEED = 55;
const ENEMY_HEALTH = 6;
const PROJECTILE_SPEED = 420;
const PROJECTILE_LIFE = 3;
/** Fire at most this many per step so shots spread out instead of arriving as one ring. */
const MAX_SHOTS_PER_STEP = 80;

export const ENEMY_RADIUS = 9;
export const PROJECTILE_RADIUS = 3;

class Bodies {
  count = 0;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  /** Health for enemies, seconds left for projectiles. */
  readonly life: Float32Array;

  constructor(capacity: number) {
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
  }

  add(x: number, y: number, vx: number, vy: number, life: number): void {
    const i = this.count++;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = life;
  }

  /** Fills the gap with the last body, so there is never anything to compact. */
  remove(i: number): void {
    const last = --this.count;
    this.x[i] = this.x[last];
    this.y[i] = this.y[last];
    this.vx[i] = this.vx[last];
    this.vy[i] = this.vy[last];
    this.life[i] = this.life[last];
  }
}

export interface StressLoad {
  enemies: number;
  projectiles: number;
}

/**
 * A placeholder fight that keeps a set number of enemies and projectiles alive, with the
 * work a real horde needs: chasing, pushing apart, and hit detection.
 */
export class StressWorld {
  readonly enemies: Bodies;
  readonly projectiles: Bodies;
  readonly player: { x: number; y: number };
  hits = 0;

  private readonly grid: SpatialGrid;
  private readonly random: () => number;
  private tick = 0;

  readonly width: number;
  readonly height: number;
  readonly load: StressLoad;

  constructor(width: number, height: number, load: StressLoad, seed = 1) {
    this.width = width;
    this.height = height;
    this.load = load;
    this.enemies = new Bodies(load.enemies);
    this.projectiles = new Bodies(load.projectiles);
    this.player = { x: width / 2, y: height / 2 };
    this.grid = new SpatialGrid(width, height, 40, load.enemies);
    this.random = createRandom(seed);
    while (this.enemies.count < load.enemies) this.spawnEnemy(this.random() * width, this.random() * height);
  }

  step(): void {
    this.tick++;
    const angle = this.tick * 0.006;
    this.player.x = this.width * (0.5 + 0.22 * Math.cos(angle));
    this.player.y = this.height * (0.5 + 0.22 * Math.sin(angle * 1.7));

    this.grid.rebuildFrom(this.enemies.x, this.enemies.y, this.enemies.count);
    this.moveEnemies();
    this.grid.rebuildFrom(this.enemies.x, this.enemies.y, this.enemies.count);
    this.moveProjectiles();
    this.replaceDead();
    this.fire();
  }

  private moveEnemies(): void {
    const { x, y, vx, vy, count } = this.enemies;
    const spacing = ENEMY_RADIUS * 2;
    for (let i = 0; i < count; i++) {
      const toX = this.player.x - x[i];
      const toY = this.player.y - y[i];
      const distance = Math.hypot(toX, toY) || 1;
      let pushX = 0;
      let pushY = 0;
      this.grid.near(x[i], y[i], spacing, (j) => {
        const dx = x[i] - x[j];
        const dy = y[i] - y[j];
        const gap = Math.hypot(dx, dy);
        if (j === i || gap >= spacing || gap === 0) return;
        const push = (spacing - gap) / spacing / gap;
        pushX += dx * push;
        pushY += dy * push;
      });
      vx[i] = (toX / distance) * ENEMY_SPEED + pushX * 160;
      vy[i] = (toY / distance) * ENEMY_SPEED + pushY * 160;
    }
    for (let i = 0; i < count; i++) {
      x[i] = Math.max(0, Math.min(this.width, x[i] + vx[i] * DT));
      y[i] = Math.max(0, Math.min(this.height, y[i] + vy[i] * DT));
    }
  }

  private moveProjectiles(): void {
    const p = this.projectiles;
    const e = this.enemies;
    const reach = ENEMY_RADIUS + PROJECTILE_RADIUS;
    for (let i = p.count - 1; i >= 0; i--) {
      p.x[i] += p.vx[i] * DT;
      p.y[i] += p.vy[i] * DT;
      p.life[i] -= DT;
      // Bouncing off the walls keeps the projectile count up.
      if (p.x[i] < 0 || p.x[i] > this.width) p.vx[i] = -p.vx[i];
      if (p.y[i] < 0 || p.y[i] > this.height) p.vy[i] = -p.vy[i];

      let hit = false;
      this.grid.near(p.x[i], p.y[i], reach, (j) => {
        const dx = p.x[i] - e.x[j];
        const dy = p.y[i] - e.y[j];
        if (e.life[j] <= 0 || dx * dx + dy * dy > reach * reach) return false;
        e.life[j]--;
        hit = true;
        return true;
      });
      if (hit) this.hits++;
      if (hit || p.life[i] <= 0) p.remove(i);
    }
  }

  private replaceDead(): void {
    for (let i = this.enemies.count - 1; i >= 0; i--) if (this.enemies.life[i] <= 0) this.enemies.remove(i);
    while (this.enemies.count < this.load.enemies) {
      const along = this.random();
      const side = Math.floor(this.random() * 4);
      if (side < 2) this.spawnEnemy(along * this.width, side * this.height);
      else this.spawnEnemy((side - 2) * this.width, along * this.height);
    }
  }

  private spawnEnemy(x: number, y: number): void {
    this.enemies.add(x, y, 0, 0, ENEMY_HEALTH);
  }

  private fire(): void {
    const shots = Math.min(MAX_SHOTS_PER_STEP, this.load.projectiles - this.projectiles.count);
    for (let i = 0; i < shots; i++) {
      const angle = this.random() * Math.PI * 2;
      const speed = PROJECTILE_SPEED * (0.6 + this.random() * 0.4);
      this.projectiles.add(
        this.player.x,
        this.player.y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        PROJECTILE_LIFE * (0.7 + this.random() * 0.3),
      );
    }
  }
}
