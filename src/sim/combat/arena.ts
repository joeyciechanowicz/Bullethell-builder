import { BURN_SECONDS, CHILL_PER_RADIUS, CHILL_SECONDS, CHILL_SLOWDOWN, moveSpeed, PLAYER_RADIUS, TICKS_PER_SECOND } from '../content/tuning.ts';
import { buildLoad } from '../pipeline/grid.ts';
import { Pipeline } from '../pipeline/pipeline.ts';
import { ShotForecast } from '../pipeline/shot-forecast.ts';
import type { Build, ModuleCatalog, Shot, Suit } from '../pipeline/types.ts';
import { createRandom } from '../random.ts';
import { AutoAim } from './auto-aim.ts';
import { Projectiles, type Target } from './projectiles.ts';
import { Shield } from './shield.ts';

const DT = 1 / TICKS_PER_SECOND;
/** Burn weaker than this is dealt at once, so fires go out instead of fading forever. */
const EMBERS = 0.05;

export interface ArenaSize {
  width: number;
  height: number;
}

/** Where guns are tested. Expeditions have a map of their own. */
export const ARENA_SIZE: Readonly<ArenaSize> = { width: 2000, height: 1200 };

/** What the player wants to do, whichever device they are using. The gun fires by itself. */
export interface Commands {
  /** Direction to move; longer than 1 counts as 1. */
  moveX: number;
  moveY: number;
}

/** What the player brings along. */
export interface Loadout {
  gun: Build;
  shield?: Build;
}

const NO_SHIELD: Build = { width: 1, height: 1, placements: [] };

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
  readonly size: Readonly<ArenaSize>;
  speed: number;
  readonly projectiles: Projectiles;
  readonly gun: Pipeline;
  readonly shield: Shield;
  /** When the gun will next fire. */
  readonly forecast: ShotForecast;
  private readonly autoAim: AutoAim;
  private readonly spread = createRandom(1);
  /** Steps the gun takes for each step of everything else. */
  protected gunSpeed = 1;
  private gunTime = 0;

  constructor(loadout: Loadout, catalog: ModuleCatalog, suit: Suit, projectileLimit: number, start: { x: number; y: number }, size = ARENA_SIZE) {
    const { gun: build, shield = NO_SHIELD } = loadout;
    this.size = size;
    this.player = { ...start, aim: 0 };
    this.gun = new Pipeline(build, catalog, suit);
    this.forecast = new ShotForecast(this.gun);
    this.autoAim = new AutoAim(this.gun);
    this.speed = moveSpeed(buildLoad(build, catalog).weight + buildLoad(shield, catalog).weight);
    this.shield = new Shield(shield, catalog, suit, this.gun.supply);
    this.projectiles = new Projectiles(projectileLimit, size);
  }

  /** What the gun is aiming at. */
  get target(): Target | null {
    return this.autoAim.target;
  }

  protected movePlayer({ moveX, moveY }: Commands, obstacles: readonly Target[] = []): void {
    const p = this.player;
    const length = Math.max(1, Math.hypot(moveX, moveY));
    p.x += (moveX / length) * this.speed * DT;
    p.y += (moveY / length) * this.speed * DT;
    for (const o of obstacles) keepApart(p, o, o.radius + PLAYER_RADIUS);
    keepInside(p, PLAYER_RADIUS, this.size);
  }

  protected shoot(shot: Shot, turn = 0): void {
    this.projectiles.fire(shot, this.player.x, this.player.y, this.player.aim + turn, this.spread);
  }

  /** What happens as a shot leaves the gun. */
  protected release(shot: Shot): void {
    this.shoot(shot);
  }

  /** Aims and runs the gun for one step. Returns whether it fired. */
  protected runGun(targets: readonly Target[]): boolean {
    const { aim, fire: triggerHeld } = this.autoAim.step(this.player, targets, this.projectiles.walls);
    this.player.aim = aim ?? this.player.aim;
    let everFired = false;
    for (this.gunTime += this.gunSpeed; this.gunTime >= 1; this.gunTime--) {
      let fired = false;
      for (const event of this.gun.step(triggerHeld)) {
        if (event.type !== 'shot') continue;
        fired = everFired = true;
        this.autoAim.learn(event.shot);
        this.release(event.shot);
      }
      this.forecast.step(triggerHeld, fired);
    }
    return everFired;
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

export function keepInside(body: { x: number; y: number }, radius: number, size: Readonly<ArenaSize>): void {
  body.x = Math.max(radius, Math.min(size.width - radius, body.x));
  body.y = Math.max(radius, Math.min(size.height - radius, body.y));
}

/** How fast a chilled target goes, as a share of its usual speed. Big ones take more to slow. */
export function pace({ chilled, radius }: { chilled: number; radius: number }): number {
  return 1 - CHILL_SLOWDOWN * Math.min(1, chilled / (radius * CHILL_PER_RADIUS));
}

/** Warms up for one step. */
export function thaw(target: { chilled: number }): void {
  target.chilled = Math.max(0, target.chilled - (target.chilled / CHILL_SECONDS + 0.2) * DT);
}

/** Burns for one step and returns the damage done. */
export function burnOff(target: { burning: number }): number {
  const damage = target.burning < EMBERS ? target.burning : (target.burning * DT) / BURN_SECONDS;
  target.burning -= damage;
  return damage;
}
