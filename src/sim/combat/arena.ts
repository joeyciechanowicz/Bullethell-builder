import { BURN_SECONDS, moveSpeed, PLAYER_RADIUS, TICKS_PER_SECOND } from '../content/tuning.ts';
import { buildLoad } from '../pipeline/grid.ts';
import { Pipeline } from '../pipeline/pipeline.ts';
import { ShotForecast } from '../pipeline/shot-forecast.ts';
import type { Build, ModuleCatalog, Suit } from '../pipeline/types.ts';
import { createRandom } from '../random.ts';
import { AutoAim } from './auto-aim.ts';
import { Projectiles, type Target } from './projectiles.ts';

const DT = 1 / TICKS_PER_SECOND;
/** Burn weaker than this is dealt at once, so fires go out instead of fading forever. */
const EMBERS = 0.05;

export const ARENA_SIZE = { width: 2000, height: 1200 };

/** What the player wants to do, whichever device they are using. */
export interface Commands {
  /** Direction to move; longer than 1 counts as 1. */
  moveX: number;
  moveY: number;
  /** Direction to aim, in radians, or null to aim and fire at the nearest target by itself. */
  aim: number | null;
  fire: boolean;
}

export interface DamageEvent {
  target: Target;
  damage: number;
  burn: boolean;
}

export interface StepResult {
  /** Whether a barrel fired in this step. */
  fired: boolean;
  damage: DamageEvent[];
}

/** What every place to shoot in shares: a player who moves, their gun, and its shots. */
export abstract class Arena {
  readonly player: { x: number; y: number; aim: number };
  readonly speed: number;
  readonly projectiles: Projectiles;
  readonly gun: Pipeline;
  /** When the gun will next fire. */
  readonly forecast: ShotForecast;
  private readonly autoAim: AutoAim;
  private readonly spread = createRandom(1);

  constructor(build: Build, catalog: ModuleCatalog, suit: Suit, projectileLimit: number, start: { x: number; y: number }) {
    this.player = { ...start, aim: 0 };
    this.gun = new Pipeline(build, catalog, suit);
    this.forecast = new ShotForecast(this.gun);
    this.autoAim = new AutoAim(this.gun);
    this.speed = moveSpeed(buildLoad(build, catalog).weight);
    this.projectiles = new Projectiles(projectileLimit);
  }

  /** What the gun is aiming at by itself, or null if the player is aiming. */
  get target(): Target | null {
    return this.autoAim.target;
  }

  protected movePlayer({ moveX, moveY }: Commands, obstacles: readonly Target[] = []): void {
    const p = this.player;
    const length = Math.max(1, Math.hypot(moveX, moveY));
    p.x += (moveX / length) * this.speed * DT;
    p.y += (moveY / length) * this.speed * DT;
    for (const o of obstacles) keepApart(p, o, o.radius + PLAYER_RADIUS);
    keepInside(p, PLAYER_RADIUS);
  }

  /** Aims and runs the gun for one step. Returns whether it fired. */
  protected runGun(commands: Commands, targets: readonly Target[]): boolean {
    const triggerHeld = this.takeAim(commands, targets);
    let fired = false;
    for (const event of this.gun.step(triggerHeld)) {
      if (event.type !== 'shot') continue;
      fired = true;
      this.projectiles.fire(event.shot, this.player.x, this.player.y, this.player.aim, this.spread);
    }
    this.forecast.step(triggerHeld, fired);
    return fired;
  }

  /** Returns whether to hold the trigger. */
  private takeAim(commands: Commands, targets: readonly Target[]): boolean {
    if (commands.aim !== null) {
      this.autoAim.rest();
      this.player.aim = commands.aim;
      return commands.fire;
    }
    const { aim, fire } = this.autoAim.step(this.player, targets);
    this.player.aim = aim ?? this.player.aim;
    return fire;
  }
}

/** Moves `body` directly away from `other` until they are at least `gap` apart. */
export function keepApart(body: { x: number; y: number }, other: { x: number; y: number }, gap: number): void {
  const distance = Math.hypot(body.x - other.x, body.y - other.y);
  if (distance >= gap) return;
  const [awayX, awayY] = distance > 0 ? [(body.x - other.x) / distance, (body.y - other.y) / distance] : [-1, 0];
  body.x = other.x + awayX * gap;
  body.y = other.y + awayY * gap;
}

export function keepInside(body: { x: number; y: number }, radius: number): void {
  body.x = Math.max(radius, Math.min(ARENA_SIZE.width - radius, body.x));
  body.y = Math.max(radius, Math.min(ARENA_SIZE.height - radius, body.y));
}

/** Burns for one step and returns the damage done. */
export function burnOff(target: { burning: number }): number {
  const damage = target.burning < EMBERS ? target.burning : (target.burning * DT) / BURN_SECONDS;
  target.burning -= damage;
  return damage;
}
