import { FLING, SLOWED } from '../content/ailments.ts';
import { BURN_SECONDS, CHILL_PER_RADIUS, CHILL_SECONDS, CHILL_SLOWDOWN, moveSpeed, PLAYER_RADIUS, TICKS_PER_SECOND } from '../content/tuning.ts';
import { buildLoad } from '../pipeline/grid.ts';
import { Pipeline } from '../pipeline/pipeline.ts';
import { ShotForecast } from '../pipeline/shot-forecast.ts';
import type { Build, ModuleCatalog, Shot, Suit } from '../pipeline/types.ts';
import { createRandom } from '../random.ts';
import { Ailments } from './ailments.ts';
import { AutoAim } from './auto-aim.ts';
import type { Effects, Victim } from './effects.ts';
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

/** How the ground treats whoever is on it. */
export interface Footing {
  /** Share of the way to the speed you want that is made up in one step. */
  grip: number;
  /** Multiplies how fast the player walks. */
  speed: number;
}
export const FIRM: Readonly<Footing> = { grip: 1, speed: 1 };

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
  /** What the player is really doing, in units per second. On firm ground, just what they want. */
  readonly moving = { x: 0, y: 0 };
  /** Speed the player is being flung at, which soon fades. */
  private readonly flung = { x: 0, y: 0 };
  readonly ailments = new Ailments();
  readonly projectiles: Projectiles;
  /** What shots do besides their damage. */
  abstract readonly effects: Pick<Effects<Victim>, 'arcs' | 'pools'>;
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

  protected footing(_at: { x: number; y: number }): Readonly<Footing> {
    return FIRM;
  }

  protected movePlayer({ moveX, moveY }: Commands, obstacles: readonly Target[] = []): void {
    const p = this.player;
    const { moving, flung, ailments } = this;
    const { grip, speed } = this.footing(p);
    const pace = ailments.canMove ? (this.speed * speed * (ailments.has('slow') ? SLOWED : 1)) / Math.max(1, Math.hypot(moveX, moveY)) : 0;
    const [ahead, aside] = [Math.cos(ailments.astray) * pace, Math.sin(ailments.astray) * pace];
    const [wantX, wantY] = [moveX * ahead - moveY * aside, moveY * ahead + moveX * aside];
    moving.x = grip === 1 ? wantX : moving.x + (wantX - moving.x) * grip;
    moving.y = grip === 1 ? wantY : moving.y + (wantY - moving.y) * grip;
    const { x, y } = p;
    p.x += (moving.x + flung.x) * DT;
    p.y += (moving.y + flung.y) * DT;
    for (const o of obstacles) keepApart(p, o, o.radius + PLAYER_RADIUS);
    keepInside(p, PLAYER_RADIUS, this.size);
    if (grip !== 1) {
      // Running into something ends a slide.
      moving.x = (p.x - x) / DT - flung.x;
      moving.y = (p.y - y) / DT - flung.y;
    }
    flung.x *= 1 - DT / FLING.seconds;
    flung.y *= 1 - DT / FLING.seconds;
  }

  /** Throws the player away from this spot. */
  protected fling(from: { x: number; y: number }): void {
    const { player, flung } = this;
    const [dx, dy] = [player.x - from.x, player.y - from.y];
    const away = Math.hypot(dx, dy);
    const speed = FLING.distance / FLING.seconds;
    flung.x = away > 0 ? (dx / away) * speed : 0;
    flung.y = away > 0 ? (dy / away) * speed : speed;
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
    if (!this.ailments.canShoot) {
      // Everything in it stays where it is, but the shield still needs the battery.
      this.gun.supply.refill();
      return false;
    }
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
