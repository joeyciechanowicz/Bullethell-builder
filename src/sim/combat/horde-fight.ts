import {
  ARMOUR_LIMIT,
  ARRIVAL_RATE,
  ENEMIES,
  ENEMY_KINDS,
  type EnemyDef,
  type EnemyKind,
  type HordeSetup,
  LONGEST_ARRIVAL_SECONDS,
  PLAYER_HEALTH,
  STRIKE_SECONDS,
} from '../content/enemies.ts';
import { PLAYER_RADIUS, TICKS_PER_SECOND } from '../content/tuning.ts';
import type { ModuleCatalog, Suit } from '../pipeline/types.ts';
import { createRandom } from '../random.ts';
import { Arena, ARENA_SIZE, burnOff, type Commands, keepApart, keepInside, type Loadout, pace, type StepResult, thaw } from './arena.ts';
import type { Hit, Target } from './projectiles.ts';
import { SpatialGrid } from './spatial-grid.ts';

const DT = 1 / TICKS_PER_SECOND;
const START = { x: ARENA_SIZE.width / 2, y: ARENA_SIZE.height / 2 };
/** Enemies never arrive closer to the player than this. */
const ARRIVAL_DISTANCE = 480;
const BIGGEST_RADIUS = Math.max(...ENEMY_KINDS.map((kind) => ENEMIES[kind].radius));
/** How hard crowded enemies push each other apart, in units per second. */
const PUSH = 170;
/** A touch counts from slightly further than contact, as bodies are kept from overlapping. */
const TOUCH_MARGIN = 2;
/** How far a pulse throws a swarmer, and roughly how long that takes. */
const THROW_DISTANCE = 150;
const THROW_SECONDS = 0.15;
/** Shooters show they are about to fire for this long. */
export const AIM_SECONDS = 0.45;
export const ENEMY_SHOT_RADIUS = 5;
const ENEMY_SHOT_SECONDS = 3;

export interface Enemy extends Target {
  readonly kind: EnemyKind;
  readonly maxHealth: number;
  health: number;
  vx: number;
  vy: number;
  burning: number;
  /** Slows it down until it wears off. */
  chilled: number;
  /** Speed it is being thrown at, which soon fades. */
  thrownX: number;
  thrownY: number;
  /** Seconds until it can strike or shoot again. */
  wait: number;
  /** Seconds since it arrived. */
  age: number;
  /** Which way it circles: 1 or -1. */
  readonly turn: number;
}

export interface EnemyShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  secondsLeft: number;
}

export interface HordeStep extends StepResult {
  /** Damage that got past the shield. */
  hurt: number;
  killed: Enemy[];
  /** How far each pulse from the shield reached. */
  pulses: number[];
}

/** One horde against one gun, until either the horde or the player is gone. */
export class HordeFight extends Arena {
  health = PLAYER_HEALTH;
  outcome: 'fighting' | 'won' | 'lost' = 'fighting';
  enemies: Enemy[] = [];
  enemyShots: EnemyShot[] = [];
  /** Including those still to arrive. */
  readonly total: number;
  kills = 0;
  /** Damage that took health off an enemy. */
  damageDealt = 0;
  /** Damage beyond what was needed to kill, and burn left on the dead. */
  overkill = 0;
  stoppedByArmour = 0;

  private readonly toughness: number;
  private readonly arrivals: EnemyKind[];
  private readonly grid: SpatialGrid;
  private readonly random: () => number;
  private tick = 0;

  constructor(loadout: Loadout, catalog: ModuleCatalog, suit: Suit, projectileLimit: number, setup: HordeSetup, seed = 1) {
    super(loadout, catalog, suit, projectileLimit, START);
    this.random = createRandom(seed);
    this.toughness = setup.toughness;
    this.arrivals = shuffled(ENEMY_KINDS.flatMap((kind) => Array<EnemyKind>(setup[kind]).fill(kind)), this.random);
    this.total = this.arrivals.length;
    this.grid = new SpatialGrid(ARENA_SIZE.width, ARENA_SIZE.height, 40, this.total);
    if (this.total === 0) this.outcome = 'won';
  }

  /** Length of the fight so far, or of the whole fight once it is over. */
  get seconds(): number {
    return this.tick / TICKS_PER_SECOND;
  }

  /** Damage sent out so far, by the gun and by the shield. Counts again for each extra enemy one shot hit. */
  get fired(): number {
    const { damageFired, burnFired } = this.gun.totals;
    return damageFired + burnFired + this.shield.pipeline.totals.damageFired + this.projectiles.extra;
  }

  get left(): number {
    return this.total - this.kills;
  }

  step(commands: Commands): HordeStep {
    const result: HordeStep = { fired: false, damage: [], hurt: 0, killed: [], pulses: [] };
    if (this.outcome === 'lost') return result;

    this.movePlayer(commands);
    this.arrive();
    this.moveEnemies();
    result.fired = this.runGun(this.enemies);
    this.projectiles.step(this.enemies, (hit) => this.strike(hit, result));
    for (const enemy of this.enemies) {
      if (enemy.burning === 0 || enemy.gone) continue;
      this.wound(enemy, burnOff(enemy), true, result);
    }
    if (result.killed.length > 0) this.enemies = this.enemies.filter((e) => !e.gone);
    if (this.outcome === 'won') return result;

    this.touch();
    this.moveEnemyShots();
    const { hurt, shots, pulses } = this.shield.step();
    result.hurt = hurt;
    result.pulses = pulses;
    for (const radius of pulses) this.shove(radius);
    for (const shot of shots) this.shoot(shot);
    this.health = Math.max(0, this.health - result.hurt);
    this.tick++;
    if (this.health === 0) this.outcome = 'lost';
    else if (this.kills === this.total) {
      this.outcome = 'won';
      this.enemyShots = [];
    }
    return result;
  }

  private arrive(): void {
    const arrived = this.kills + this.enemies.length;
    const rate = Math.max(ARRIVAL_RATE, this.total / LONGEST_ARRIVAL_SECONDS);
    const due = Math.min(this.total, Math.ceil((this.tick + 1) * DT * rate));
    for (let i = arrived; i < due; i++) {
      const kind = this.arrivals[i];
      const def = ENEMIES[kind];
      const health = def.health * this.toughness;
      const at = this.edge();
      keepInside(at, def.radius);
      this.enemies.push({
        ...at, kind, radius: def.radius, health, maxHealth: health, vx: 0, vy: 0, burning: 0, chilled: 0, thrownX: 0, thrownY: 0, age: 0,
        // Spread out, so a group of shooters doesn't fire as one.
        wait: def.gun ? def.gun.seconds * this.random() : 0,
        turn: this.random() < 0.5 ? 1 : -1,
      });
    }
  }

  /** Somewhere along the walls, away from the player. */
  private edge(): { x: number; y: number } {
    const { width, height } = ARENA_SIZE;
    for (;;) {
      const along = this.random() * (width + height) * 2;
      const at =
        along < width * 2
          ? { x: along % width, y: along < width ? 0 : height }
          : { x: along < width * 2 + height ? 0 : width, y: (along - width * 2) % height };
      if (Math.hypot(at.x - this.player.x, at.y - this.player.y) >= ARRIVAL_DISTANCE) return at;
    }
  }

  private moveEnemies(): void {
    const { enemies, grid, player } = this;
    grid.rebuild(enemies);
    for (const enemy of enemies) {
      const def = ENEMIES[enemy.kind];
      const toX = player.x - enemy.x;
      const toY = player.y - enemy.y;
      const distance = Math.hypot(toX, toY) || 1;
      const speed = def.speed * pace(enemy);
      const [ahead, aside] = this.heading(def, enemy, distance);
      let vx = ((toX * ahead - toY * aside) / distance) * speed;
      let vy = ((toY * ahead + toX * aside) / distance) * speed;
      grid.near(enemy.x, enemy.y, enemy.radius + BIGGEST_RADIUS, (j) => {
        const other = enemies[j];
        const dx = enemy.x - other.x;
        const dy = enemy.y - other.y;
        const spacing = enemy.radius + other.radius;
        const gap = Math.hypot(dx, dy);
        if (gap >= spacing || gap === 0) return;
        // Big ones shoulder small ones aside, and barely move themselves.
        const share = (2 * other.radius) / spacing;
        const push = ((spacing - gap) / spacing / gap) * PUSH * share;
        vx += dx * push;
        vy += dy * push;
      });
      enemy.vx = vx + enemy.thrownX;
      enemy.vy = vy + enemy.thrownY;
      enemy.thrownX *= 1 - DT / THROW_SECONDS;
      enemy.thrownY *= 1 - DT / THROW_SECONDS;
    }
    for (const enemy of enemies) {
      enemy.x += enemy.vx * DT;
      enemy.y += enemy.vy * DT;
      keepApart(enemy, player, enemy.radius + PLAYER_RADIUS);
      keepInside(enemy, enemy.radius);
      enemy.age += DT;
      enemy.wait = Math.max(0, enemy.wait - DT * pace(enemy));
      thaw(enemy);
    }
  }

  /** How much of its speed an enemy puts towards the player, and into circling. */
  private heading({ gun }: EnemyDef, { turn, wait }: Enemy, distance: number): [ahead: number, aside: number] {
    if (!gun) return [1, 0];
    if (distance > gun.range) return [1, 0];
    if (wait < AIM_SECONDS) return [0, 0];
    return distance < gun.range * 0.75 ? [-0.8, 0.4 * turn] : [0, 0.6 * turn];
  }

  private strike({ target: enemy, damage, burn, chill }: Hit<Enemy>, result: HordeStep): void {
    const stopped = Math.min(ENEMIES[enemy.kind].armour, damage * ARMOUR_LIMIT);
    this.stoppedByArmour += stopped;
    enemy.burning += burn;
    enemy.chilled += chill;
    this.wound(enemy, damage - stopped, false, result);
  }

  private wound(enemy: Enemy, damage: number, burn: boolean, result: HordeStep): void {
    const dealt = Math.min(enemy.health, damage);
    enemy.health -= dealt;
    this.damageDealt += dealt;
    this.overkill += damage - dealt;
    result.damage.push({ target: enemy, damage: dealt, burn });
    if (enemy.health > 0) return;
    enemy.gone = true;
    this.overkill += enemy.burning;
    this.kills++;
    result.killed.push(enemy);
  }

  /** Throws everything near away from the player. Big ones barely move. */
  private shove(radius: number): void {
    const { player } = this;
    for (const enemy of this.enemies) {
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const distance = Math.hypot(dx, dy) || 1;
      if (distance - enemy.radius > radius) continue;
      const speed = (THROW_DISTANCE * ENEMIES.swarmer.radius) / enemy.radius / THROW_SECONDS;
      enemy.thrownX = (dx / distance) * speed;
      enemy.thrownY = (dy / distance) * speed;
    }
  }

  /** Enemies in contact strike, and shooters in range fire. */
  private touch(): void {
    const { player } = this;
    for (const enemy of this.enemies) {
      if (enemy.wait > 0) continue;
      const def = ENEMIES[enemy.kind];
      const toX = player.x - enemy.x;
      const toY = player.y - enemy.y;
      const distance = Math.hypot(toX, toY);
      if (distance <= enemy.radius + PLAYER_RADIUS + TOUCH_MARGIN) {
        this.shield.hit(def.touchDamage);
        enemy.wait = STRIKE_SECONDS;
      } else if (def.gun && distance <= def.gun.range * 1.1) {
        enemy.wait = def.gun.seconds;
        this.enemyShots.push({
          x: enemy.x,
          y: enemy.y,
          vx: (toX / distance) * def.gun.speed,
          vy: (toY / distance) * def.gun.speed,
          damage: def.gun.damage,
          secondsLeft: ENEMY_SHOT_SECONDS,
        });
      }
    }
  }

  private moveEnemyShots(): void {
    this.enemyShots = this.enemyShots.filter((shot) => {
      shot.x += shot.vx * DT;
      shot.y += shot.vy * DT;
      shot.secondsLeft -= DT;
      if (Math.hypot(shot.x - this.player.x, shot.y - this.player.y) <= PLAYER_RADIUS + ENEMY_SHOT_RADIUS) {
        this.shield.hit(shot.damage);
        return false;
      }
      return shot.secondsLeft > 0;
    });
  }
}

function shuffled<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
