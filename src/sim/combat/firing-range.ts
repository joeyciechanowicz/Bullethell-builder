import { BURN_SECONDS, moveSpeed, PLAYER_RADIUS, TICKS_PER_SECOND } from '../content/tuning.ts';
import { buildLoad } from '../pipeline/grid.ts';
import { Pipeline } from '../pipeline/pipeline.ts';
import { ShotForecast } from '../pipeline/shot-forecast.ts';
import type { Build, ModuleCatalog, Suit } from '../pipeline/types.ts';
import { createRandom } from '../random.ts';
import { Projectiles, type Hit, type Target } from './projectiles.ts';

const DT = 1 / TICKS_PER_SECOND;
/** Burn weaker than this is dealt at once, so fires go out instead of fading forever. */
const EMBERS = 0.05;
const WINDOW_SECONDS = 5;

/** What the player wants to do, whichever device they are using. */
export interface Commands {
  /** Direction to move; longer than 1 counts as 1. */
  moveX: number;
  moveY: number;
  /** Direction to aim, in radians. */
  aim: number;
  fire: boolean;
}

export interface Dummy extends Target {
  /** Where it is based; moving dummies travel around this point. */
  readonly home: { x: number; y: number };
  readonly path?: { x: number; y: number; seconds: number };
  /** Burn damage still to come. */
  burning: number;
  damageTaken: number;
}

export interface DamageEvent {
  dummy: number;
  x: number;
  y: number;
  damage: number;
  burn: boolean;
}

export interface StepResult {
  /** Whether a barrel fired in this step. */
  fired: boolean;
  damage: DamageEvent[];
}

export const RANGE_SIZE = { width: 2000, height: 1200 };
export const PLAYER_START = { x: 320, y: 600 };

function dummy(x: number, y: number, radius: number, path?: Dummy['path']): Dummy {
  return { x, y, radius, home: { x, y }, path, burning: 0, damageTaken: 0 };
}

/** Lone dummies at growing distances, a few that move, and a tight group. */
export function createDummies(): Dummy[] {
  const dummies = [
    dummy(480, 600, 24),
    dummy(660, 470, 24),
    dummy(860, 730, 24),
    dummy(1100, 600, 24),
    dummy(700, 200, 20, { x: 220, y: 0, seconds: 5 }),
    dummy(700, 1010, 20, { x: 320, y: 0, seconds: 4 }),
    dummy(1330, 600, 20, { x: 0, y: 320, seconds: 6 }),
  ];
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 4; column++) dummies.push(dummy(1600 + column * 50, 250 + row * 50, 18));
  }
  return dummies;
}

/** A place to try a gun: unbreakable dummies, and the same pipeline the bench test uses. */
export class FiringRange {
  readonly player = { ...PLAYER_START, aim: 0 };
  readonly speed: number;
  readonly dummies: Dummy[];
  readonly projectiles: Projectiles;
  readonly gun: Pipeline;
  /** When the gun will next fire. */
  readonly forecast: ShotForecast;
  /** Damage dealt to dummies so far, burn included. */
  totalDamage = 0;

  private readonly random = createRandom(1);
  private readonly recent = new Float64Array(WINDOW_SECONDS * TICKS_PER_SECOND);
  private tick = 0;
  private firstHitAt = -1;

  constructor(build: Build, catalog: ModuleCatalog, suit: Suit, projectileLimit: number, dummies = createDummies()) {
    this.gun = new Pipeline(build, catalog, suit);
    this.forecast = new ShotForecast(this.gun);
    this.speed = moveSpeed(buildLoad(build, catalog).weight);
    this.projectiles = new Projectiles(projectileLimit);
    this.dummies = dummies;
  }

  /** Average over the last 5 seconds, or since the first hit if that was more recent. */
  get damagePerSecond(): number {
    if (this.firstHitAt === -1) return 0;
    const ticks = Math.min(this.recent.length, Math.max(TICKS_PER_SECOND, this.tick - this.firstHitAt));
    return (this.recent.reduce((a, b) => a + b, 0) / ticks) * TICKS_PER_SECOND;
  }

  step(commands: Commands): StepResult {
    this.recent[this.tick % this.recent.length] = 0;
    this.moveDummies();
    this.movePlayer(commands);

    let fired = false;
    for (const event of this.gun.step(commands.fire)) {
      if (event.type !== 'shot') continue;
      fired = true;
      this.projectiles.fire(event.shot, this.player.x, this.player.y, this.player.aim, this.random);
    }

    this.forecast.step(commands.fire, fired);

    const damage: DamageEvent[] = [];
    for (const hit of this.projectiles.step(this.dummies, RANGE_SIZE.width, RANGE_SIZE.height)) {
      damage.push(this.strike(hit));
    }
    this.burn(damage);
    this.tick++;
    return { fired, damage };
  }

  private moveDummies(): void {
    for (const d of this.dummies) {
      if (!d.path) continue;
      const swing = Math.sin((this.tick * DT * Math.PI * 2) / d.path.seconds);
      d.x = d.home.x + d.path.x * swing;
      d.y = d.home.y + d.path.y * swing;
    }
  }

  private movePlayer({ moveX, moveY, aim }: Commands): void {
    const p = this.player;
    p.aim = aim;
    const length = Math.max(1, Math.hypot(moveX, moveY));
    p.x += (moveX / length) * this.speed * DT;
    p.y += (moveY / length) * this.speed * DT;
    for (const d of this.dummies) {
      const gap = Math.hypot(p.x - d.x, p.y - d.y);
      const closest = d.radius + PLAYER_RADIUS;
      if (gap >= closest) continue;
      const [awayX, awayY] = gap > 0 ? [(p.x - d.x) / gap, (p.y - d.y) / gap] : [-1, 0];
      p.x = d.x + awayX * closest;
      p.y = d.y + awayY * closest;
    }
    p.x = Math.max(PLAYER_RADIUS, Math.min(RANGE_SIZE.width - PLAYER_RADIUS, p.x));
    p.y = Math.max(PLAYER_RADIUS, Math.min(RANGE_SIZE.height - PLAYER_RADIUS, p.y));
  }

  private strike(hit: Hit): DamageEvent {
    this.dummies[hit.target].burning += hit.burn;
    this.deal(hit.target, hit.damage);
    return { dummy: hit.target, x: hit.x, y: hit.y, damage: hit.damage, burn: false };
  }

  private burn(events: DamageEvent[]): void {
    this.dummies.forEach((d, index) => {
      if (d.burning === 0) return;
      const damage = d.burning < EMBERS ? d.burning : (d.burning * DT) / BURN_SECONDS;
      d.burning -= damage;
      this.deal(index, damage);
      events.push({ dummy: index, x: d.x, y: d.y, damage, burn: true });
    });
  }

  private deal(index: number, damage: number): void {
    if (this.firstHitAt === -1) this.firstHitAt = this.tick;
    this.dummies[index].damageTaken += damage;
    this.totalDamage += damage;
    this.recent[this.tick % this.recent.length] += damage;
  }
}
