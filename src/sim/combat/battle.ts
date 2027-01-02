import { AILMENTS, BLIND_SIGHT, type Blow, BREATHER, ON_FIRE } from '../content/ailments.ts';
import { type BossKind, type FoeDef, type FoeKind, FOES } from '../content/bosses.ts';
import { ARMOUR_LIMIT, ENEMIES, NEST_REACH, NEST_SIGHT, PLAYER_HEALTH, STRIKE_SECONDS } from '../content/enemies.ts';
import { PLAYER_RADIUS, TICKS_PER_SECOND } from '../content/tuning.ts';
import type { ModuleCatalog, Suit } from '../pipeline/types.ts';
import { createRandom } from '../random.ts';
import { Arena, type ArenaSize, burnOff, type Commands, keepApart, keepInside, type Loadout, pace, type StepResult, thaw } from './arena.ts';
import { DARK, healthForShares } from '../content/expedition.ts';
import { Boss, type BossActs, type Mark as BossMark } from './boss.ts';
import type { Pull, Wall } from './projectiles.ts';
import { Effects, type Victim } from './effects.ts';
import type { Slam } from './shield.ts';
import { SpatialGrid } from './spatial-grid.ts';

const DT = 1 / TICKS_PER_SECOND;
/** How hard crowded enemies push each other apart, in units per second. */
const PUSH = 170;
/** A touch counts from slightly further than contact, as bodies are kept from overlapping. */
const TOUCH_MARGIN = 2;
/** How far a pulse throws a swarmer, and roughly how long that takes. */
const THROW_DISTANCE = 150;
const THROW_SECONDS = 0.15;
/** The furthest a shot drags a swarmer, as a share of how far it reaches. */
const DRAG_SHARE = 0.7;
/** Shooters show they are about to fire for this long. */
export const AIM_SECONDS = 0.45;
export const ENEMY_SHOT_RADIUS = 5;
const ENEMY_SHOT_SECONDS = 3;
const BOSS_SHOT_SECONDS = 5;
/** A boss that runs into you hits this much harder than by touching you. */
const RAMMING = 1.4;
/** Bosses can't drag you nearer than this. */
const CLOSEST_DRAG = 110;
/** Wrecks a boss can have lying around. The oldest go first. */
const MOST_DROPPED = 7;
/** Wrecks further from the player than this can be left out of everything. */
const WRECK_SIGHT = 1100;

export interface Enemy extends Victim {
  readonly kind: FoeKind;
  readonly maxHealth: number;
  health: number;
  vx: number;
  vy: number;
  /** Speed it is being thrown at, which soon fades. */
  thrownX: number;
  thrownY: number;
  /** Seconds until it can strike or shoot again. */
  wait: number;
  /** Seconds since it arrived. */
  age: number;
  /** What it is really doing on its own feet. Lags behind what it wants on ice. */
  slideX: number;
  slideY: number;
  /** Which way it is about to leap, and seconds until it can again. */
  aim: number | null;
  rest: number;
  /** In the dark, seconds you can still see it for. */
  seen: number;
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

/** Ground that is about to blow up. Those with an ailment strike a blow, which no shield stops. */
export interface Mark extends BossMark {
  /** How much of their health enemies in it lose. Those of bosses only hurt the player. */
  share?: number;
  /** The size of the wreck it leaves behind, if any. */
  wreck?: number;
  throws?: boolean;
}

/** Something solid that stops everyone, and every shot. */
export interface Wreck extends Wall {
  /** Whether a boss put it there. */
  dropped: boolean;
}

export interface BattleStep extends StepResult {
  /** Damage that got past the shield. */
  hurt: number;
  killed: Enemy[];
  /** How far each pulse from the shield reached. */
  pulses: number[];
  /** Marks that went off. */
  landed: Mark[];
  /** Blows that no shield stopped. Their damage is part of `hurt`. */
  blows: Blow[];
}

/** A step in which nothing happens. */
export const quietStep = (): BattleStep => ({ fired: false, damage: [], hurt: 0, killed: [], pulses: [], landed: [], blows: [] });

/** Whether it never moves, whatever pushes it. */
const isFixed = ({ kind }: Enemy): boolean => FOES[kind].speed === 0;

/** A player against enemies. What sends them, and when it ends, is up to each kind of battle. */
export abstract class Battle extends Arena {
  health = PLAYER_HEALTH;
  enemies: Enemy[] = [];
  enemyShots: EnemyShot[] = [];
  marks: Mark[] = [];
  wrecks: Wreck[] = [];
  /** Those that armour others, in this step. */
  private guardians: Enemy[] = [];
  /** Its body is also among the enemies. */
  boss: Boss | null = null;
  kills = 0;
  /** Damage that took health off an enemy. */
  damageDealt = 0;
  /** Damage beyond what was needed to kill, and burn left on the dead. */
  overkill = 0;
  stoppedByArmour = 0;

  /** From the last step, as anyone they kill has to be counted with this one. */
  private slams: Slam[] = [];
  /** The step being worked out. */
  private now = quietStep();
  /** Only while the gun and its shots have their turn, as it looks up where enemies are. */
  readonly effects = new Effects<Enemy>({
    near: ({ x, y }, reach, most) => {
      const found: { enemy: Enemy; gap: number }[] = [];
      this.grid.near(x, y, reach + this.biggest, (i) => {
        const enemy = this.enemies[i];
        const gap = Math.hypot(enemy.x - x, enemy.y - y) - enemy.radius;
        if (!enemy.gone && gap <= reach) found.push({ enemy, gap });
      });
      if (most < found.length) found.sort((a, b) => a.gap - b.gap).length = most;
      return found.map(({ enemy }) => enemy);
    },
    hit: (enemy, damage) => {
      const stopped = Math.min(this.armourOf(enemy), damage * ARMOUR_LIMIT);
      this.stoppedByArmour += stopped;
      this.wound(enemy, damage - stopped, false, this.now);
    },
    wound: (enemy, damage, burn) => this.wound(enemy, damage, burn, this.now),
  });

  protected readonly random: () => number;
  protected tick = 0;
  /** How much of what gets past the shield counts. */
  protected hurtShare = 1;
  /** What blows and fire did in this step. */
  private pierced = 0;
  /** Seconds until another blow counts. */
  private reeling = 0;
  /** How far you can see. */
  protected sight = Infinity;
  /** Multiplies the damage of everything enemies do. */
  protected fierceness = 1;
  private readonly grid: SpatialGrid;
  /** The largest radius among the enemies. */
  private biggest = 0;
  private readonly mostEnemies: number;
  /** Multiplies the health of whoever the boss calls. */
  private bossToughness = 1;
  private readonly bossActs: BossActs = {
    shoot: ({ x, y }, angle, speed, damage) =>
      this.enemyShots.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, damage: damage * this.bossFierceness, secondsLeft: BOSS_SHOT_SECONDS,
      }),
    mark: ({ x, y }, radius, fuse, { damage, ailment }, wreck) => this.marks.push({ x, y, radius, damage: damage * this.rage, ailment, fuse, left: fuse, wreck }),
    call: (kind, at, most = Infinity) => {
      if (this.enemies.length < this.mostEnemies && this.enemies.filter((e) => e.kind === kind).length < most) this.add(kind, { ...at }, this.bossToughness);
    },
    drag: ({ x, y }, distance) => {
      const { player } = this;
      const away = Math.hypot(x - player.x, y - player.y) || 1;
      // Never all the way in.
      const most = Math.min(distance, Math.max(0, away - CLOSEST_DRAG));
      player.x += ((x - player.x) / away) * most;
      player.y += ((y - player.y) / away) * most;
      keepInside(player, PLAYER_RADIUS, this.size);
    },
    strike: ({ damage, ...blow }) => this.strike({ ...blow, damage: damage * this.rage }),
    ahead: (seconds) => this.ahead(seconds),
    carry: (distance) => {
      for (const body of [this.player, ...this.enemies]) {
        if (body === this.boss?.body) continue;
        body.x += distance;
        keepInside(body, PLAYER_RADIUS, this.size);
      }
    },
    random: () => this.random(),
  };

  constructor(
    loadout: Loadout, catalog: ModuleCatalog, suit: Suit, projectileLimit: number,
    start: { x: number; y: number }, mostEnemies: number, seed: number, size?: Readonly<ArenaSize>,
  ) {
    super(loadout, catalog, suit, projectileLimit, start, size);
    this.random = createRandom(seed);
    this.mostEnemies = mostEnemies;
    // With room for a boss.
    this.grid = new SpatialGrid(this.size.width, this.size.height, 40, mostEnemies + 1);
  }

  /** Length so far, or of the whole battle once it is over. */
  get seconds(): number {
    return this.tick / TICKS_PER_SECOND;
  }

  /** Damage sent out so far, by the gun and by the shield. Counts again for each extra enemy one shot hit. */
  get fired(): number {
    const { damageFired, burnFired } = this.gun.totals;
    return damageFired + burnFired + this.shield.pipeline.totals.damageFired + this.projectiles.extra + this.effects.extra;
  }

  /** The player's half of a step: moving, and shooting whatever is there. */
  protected attack(commands: Commands, arrive: () => void): BattleStep {
    const result = quietStep();
    this.now = result;
    this.effects.arcs = [];
    // Whoever stays put is in the way.
    const { x, y } = this.player;
    this.projectiles.walls = this.wrecks.filter((w) => Math.hypot(w.x - x, w.y - y) < WRECK_SIGHT);
    this.movePlayer(commands, [...this.enemies.filter(isFixed), ...this.projectiles.walls]);
    arrive();
    this.moveEnemies();
    this.guardians = this.enemies.filter((e) => FOES[e.kind].guards);
    result.fired = this.runGun(this.seeing === Infinity ? this.enemies : this.inSight());
    this.projectiles.step(this.enemies, (hit) => this.effects.strike(hit));
    this.effects.settle(this.projectiles.blasts);
    for (const pull of this.projectiles.pulls) this.drag(pull);
    for (const enemy of this.enemies) {
      if (enemy.burning === 0 || enemy.gone) continue;
      this.wound(enemy, burnOff(enemy), true, result);
    }
    this.slam(result);
    this.discharge(result);
    this.setOff(result);
    for (const enemy of result.killed) this.effects.spread(enemy, healthForShares(enemy.kind, enemy.maxHealth));
    // Everything around falls along with a boss.
    const over = this.boss?.body.gone ?? false;
    if (over) {
      this.boss = null;
      this.enemyShots = [];
      this.marks = [];
      // Or its loot might end up under one.
      this.wrecks = this.wrecks.filter((w) => !w.dropped);
      for (const enemy of this.enemies) if (!enemy.gone) this.finish(enemy, result);
    }
    if (result.killed.length > 0) this.enemies = this.enemies.filter((e) => !e.gone);
    if (!over) for (const enemy of result.killed) this.burst(enemy);
    return result;
  }

  /** Some turn into others when they die, and some blow up. */
  private burst({ x, y, kind, maxHealth }: Enemy): void {
    const { bursts, blasts, health, radius } = FOES[kind];
    if (blasts) this.marks.push({ x, y, ...blasts, left: blasts.fuse, damage: blasts.damage * this.fierceness });
    if (!bursts) return;
    for (let i = 0; i < bursts.count && this.enemies.length < this.mostEnemies; i++) {
      const angle = (i / bursts.count) * Math.PI * 2;
      this.add(bursts.kind, { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius }, maxHealth / health);
    }
  }

  /** Nests send out more, as long as you are near and not too many are around them. */
  private hatch(): void {
    const { enemies, player } = this;
    const count = enemies.length;
    for (let i = 0; i < count && enemies.length < this.mostEnemies; i++) {
      const { x, y, kind, age, radius, maxHealth } = enemies[i];
      const { spawns, health } = FOES[kind];
      if (!spawns || age % spawns.seconds >= DT || Math.hypot(player.x - x, player.y - y) > NEST_SIGHT) continue;
      if (enemies.filter((e) => e.kind === spawns.kind && Math.hypot(e.x - x, e.y - y) < NEST_REACH).length >= spawns.most) continue;
      const angle = this.random() * Math.PI * 2;
      this.add(spawns.kind, { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius }, maxHealth / health);
    }
  }

  /** The enemies' half. */
  protected defend(result: BattleStep): void {
    this.boss?.step(this.player, this.bossActs);
    this.touch();
    this.hatch();
    this.moveEnemyShots();
    const { hurt, shots, pulses, slams } = this.shield.step();
    if (this.ailments.has('burn')) this.pierced += ON_FIRE * DT;
    result.hurt = (hurt + this.pierced) * this.hurtShare;
    this.pierced = 0;
    this.reeling = Math.max(0, this.reeling - DT);
    this.ailments.step();
    this.shield.down = this.ailments.has('strip');
    result.pulses = pulses;
    for (const radius of pulses) this.shove(radius);
    for (const shot of shots) this.shoot(shot);
    this.slams = slams;
    this.health = Math.max(0, this.health - result.hurt);
    this.tick++;
  }

  private get rage(): number {
    return this.boss?.rage ?? 1;
  }

  private get bossFierceness(): number {
    return this.fierceness * this.rage;
  }

  /** How far you can see right now. */
  get seeing(): number {
    return this.ailments.has('blind') ? Math.min(this.sight, BLIND_SIGHT) : this.sight;
  }

  /** Where the player will be in this long, if they go on as they are. */
  protected ahead(seconds: number): { x: number; y: number } {
    const { player, moving } = this;
    const at = { x: player.x + moving.x * seconds, y: player.y + moving.y * seconds };
    keepInside(at, PLAYER_RADIUS, this.size);
    return at;
  }

  /** Hits the player whatever they wear, and leaves its mark on them. Returns whether it counted. */
  protected strike(blow: Blow, from?: { x: number; y: number }): boolean {
    if (this.reeling > 0) return false;
    const took = blow.ailment !== undefined && this.ailments.add(blow.ailment);
    this.reeling = BREATHER + (took && blow.ailment === 'stun' ? AILMENTS.stun.seconds : 0);
    this.pierced += blow.damage;
    if (from && blow.throws) this.fling(from);
    this.now.blows.push(blow);
    return true;
  }

  protected addBoss(kind: BossKind, at: { x: number; y: number }, toughness: number): void {
    this.bossToughness = toughness;
    this.boss = new Boss(kind, this.add(kind, at, toughness));
  }

  protected add(kind: FoeKind, at: { x: number; y: number }, toughness: number): Enemy {
    const def = FOES[kind];
    const health = def.health * toughness;
    keepInside(at, def.radius, this.size);
    const enemy: Enemy = {
      ...at, kind, radius: def.radius, health, maxHealth: health, vx: 0, vy: 0, burning: 0, chilled: 0, wild: 0, thrownX: 0, thrownY: 0, age: 0,
      // Spread out, so a group of shooters doesn't fire as one.
      wait: def.gun ? def.gun.seconds * this.random() : 0,
      rest: def.leaps ? def.leaps.seconds * this.random() : 0,
      slideX: 0, slideY: 0, aim: null, seen: 0,
      turn: this.random() < 0.5 ? 1 : -1,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  private moveEnemies(): void {
    const { enemies, grid, player } = this;
    grid.rebuild(enemies);
    this.biggest = enemies.reduce((most, e) => Math.max(most, e.radius), 0);
    for (const enemy of enemies) {
      const def = FOES[enemy.kind];
      if (isFixed(enemy)) continue;
      if (enemy === this.boss?.body) {
        // Nobody shoulders a boss aside.
        const { vx, vy, steady } = this.boss.heading(player);
        const share = steady ? 1 : pace(enemy);
        enemy.vx = vx * share;
        enemy.vy = vy * share;
        continue;
      }
      const toX = player.x - enemy.x;
      const toY = player.y - enemy.y;
      const distance = Math.hypot(toX, toY) || 1;
      const speed = def.speed * pace(enemy);
      const [ahead, aside] = this.heading(def, enemy, distance);
      const { grip } = this.footing(enemy);
      enemy.slideX += (((toX * ahead - toY * aside) / distance) * speed - enemy.slideX) * grip;
      enemy.slideY += (((toY * ahead + toX * aside) / distance) * speed - enemy.slideY) * grip;
      let { slideX: vx, slideY: vy } = enemy;
      grid.near(enemy.x, enemy.y, enemy.radius + this.biggest, (j) => {
        const other = enemies[j];
        const dx = enemy.x - other.x;
        const dy = enemy.y - other.y;
        const spacing = enemy.radius + other.radius;
        // Most aren't touching, and an exact distance takes far longer.
        if (Math.abs(dx) >= spacing || Math.abs(dy) >= spacing) return;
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
      if (!isFixed(enemy)) keepApart(enemy, player, enemy.radius + PLAYER_RADIUS);
      this.goAround(enemy);
      keepInside(enemy, enemy.radius, this.size);
      enemy.age += DT;
      enemy.wait = Math.max(0, enemy.wait - DT * pace(enemy));
      enemy.rest = Math.max(0, enemy.rest - DT * pace(enemy));
      thaw(enemy);
    }
  }

  /** Enemies slide around wrecks, and bosses go right through them. */
  private goAround(enemy: Enemy): void {
    const { player } = this;
    if (enemy === this.boss?.body) {
      this.wrecks = this.wrecks.filter((w) => Math.hypot(w.x - enemy.x, w.y - enemy.y) >= w.radius + enemy.radius);
      return;
    }
    for (const wall of this.projectiles.walls) {
      const outX = enemy.x - wall.x;
      const outY = enemy.y - wall.y;
      const gap = Math.hypot(outX, outY);
      if (gap >= wall.radius + enemy.radius) continue;
      keepApart(enemy, wall, wall.radius + enemy.radius);
      const toX = player.x - enemy.x;
      const toY = player.y - enemy.y;
      if (toX * outX + toY * outY >= 0) continue;
      // Around whichever side is nearer the player.
      const side = toY * outX - toX * outY || enemy.turn;
      const step = (Math.sign(side) * FOES[enemy.kind].speed * pace(enemy) * DT * 0.7) / (gap || 1);
      enemy.x -= outY * step;
      enemy.y += outX * step;
    }
  }

  /** What stops part of each hit, its own and what it gets from others. */
  private armourOf(enemy: Enemy): number {
    let most = 0;
    for (const g of this.guardians) {
      const { reach, armour } = FOES[g.kind].guards!;
      if (g !== enemy && !g.gone && Math.hypot(g.x - enemy.x, g.y - enemy.y) <= reach + enemy.radius) most = Math.max(most, armour);
    }
    return FOES[enemy.kind].armour + most;
  }

  /** Whoever is near, on fire, or was just hit. A boss with its light out is only seen by the last two. */
  private inSight(): Enemy[] {
    const { x, y } = this.player;
    return this.enemies.filter((e) => {
      const hidden = e === this.boss?.body && this.boss.veil !== null;
      const near = !hidden && Math.hypot(e.x - x, e.y - y) - e.radius <= this.seeing;
      e.seen = Math.max(0, e.seen - DT, near || e.burning > 0.5 ? DT : 0);
      return e.seen > 0;
    });
  }

  /** How much of its speed an enemy puts towards the player, and into circling. */
  private heading({ gun }: FoeDef, { turn, wait, aim }: Enemy, distance: number): [ahead: number, aside: number] {
    if (aim !== null) return [0, 0];
    if (!gun) return [1, 0];
    if (distance > gun.range) return [1, 0];
    if (wait < AIM_SECONDS) return [0, 0];
    return distance < gun.range * 0.75 ? [-0.8, 0.4 * turn] : [0, 0.6 * turn];
  }

  /** Anything else that hurts enemies in this step. */
  protected discharge(_result: BattleStep): void {}

  protected wound(enemy: Enemy, damage: number, burn: boolean, result: BattleStep): void {
    if (enemy.gone) {
      this.overkill += damage;
      return;
    }
    const dealt = Math.min(enemy.health, damage);
    enemy.seen = DARK.lit;
    enemy.health -= dealt;
    this.damageDealt += dealt;
    this.overkill += damage - dealt;
    result.damage.push({ target: enemy, damage: dealt, burn });
    if (enemy.health > 0) return;
    this.overkill += enemy.burning;
    this.finish(enemy, result);
  }

  private finish(enemy: Enemy, result: BattleStep): void {
    enemy.gone = true;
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

  /** What the last pulses of the shield took from whoever they threw. */
  private slam(result: BattleStep): void {
    const { player } = this;
    for (const { radius, share } of this.slams) {
      for (const enemy of this.enemies) {
        if (enemy.gone || Math.hypot(enemy.x - player.x, enemy.y - player.y) - enemy.radius > radius) continue;
        this.wound(enemy, healthForShares(enemy.kind, enemy.maxHealth) * share, false, result);
      }
    }
    this.slams = [];
  }

  /** Pulls everything near towards one spot, and never past it. Big ones barely move. */
  private drag({ x, y, radius }: Pull): void {
    for (const enemy of this.enemies) {
      const dx = x - enemy.x;
      const dy = y - enemy.y;
      const distance = Math.hypot(dx, dy);
      if (enemy.gone || distance === 0 || distance > radius) continue;
      const speed = Math.min(distance, (DRAG_SHARE * radius * ENEMIES.swarmer.radius) / enemy.radius) / THROW_SECONDS;
      enemy.thrownX = (dx / distance) * speed;
      enemy.thrownY = (dy / distance) * speed;
    }
  }

  /** Enemies in contact strike, and shooters in range fire. */
  private touch(): void {
    const { player } = this;
    for (const enemy of this.enemies) {
      if (enemy.wait > 0) continue;
      const def = FOES[enemy.kind];
      const toX = player.x - enemy.x;
      const toY = player.y - enemy.y;
      const distance = Math.hypot(toX, toY);
      if (distance <= enemy.radius + PLAYER_RADIUS + TOUCH_MARGIN) {
        const { boss } = this;
        if (enemy === boss?.body) {
          const ram = boss.rush?.charge;
          this.strike({ damage: def.touchDamage * (ram ? RAMMING : 1) * this.rage, ailment: ram?.ailment, throws: true }, enemy);
        } else this.shield.hit(def.touchDamage * this.fierceness);
        enemy.wait = STRIKE_SECONDS;
        enemy.aim = null;
      } else if (def.leaps && distance <= def.leaps.reach && enemy.aim === null && enemy.rest === 0) {
        // It goes for where you are now, so there is time to step aside.
        enemy.aim = Math.atan2(toY, toX);
        enemy.wait = AIM_SECONDS;
      } else if (def.leaps && enemy.aim !== null) {
        enemy.thrownX = Math.cos(enemy.aim) * def.leaps.speed;
        enemy.thrownY = Math.sin(enemy.aim) * def.leaps.speed;
        enemy.aim = null;
        enemy.rest = def.leaps.seconds;
      } else if (def.gun && distance <= def.gun.range * 1.1) {
        enemy.wait = def.gun.seconds;
        enemy.seen = Math.max(enemy.seen, DARK.lit);
        this.enemyShots.push({
          x: enemy.x,
          y: enemy.y,
          vx: (toX / distance) * def.gun.speed,
          vy: (toY / distance) * def.gun.speed,
          damage: def.gun.damage * this.fierceness,
          secondsLeft: ENEMY_SHOT_SECONDS,
        });
      }
    }
  }

  /** Whatever blows up now. Enemies it kills count as yours. */
  private setOff(result: BattleStep): void {
    const { player } = this;
    this.marks = this.marks.filter((mark) => {
      mark.left -= DT;
      if (mark.left > 0) return true;
      result.landed.push(mark);
      if (Math.hypot(mark.x - player.x, mark.y - player.y) <= mark.radius && mark.damage > 0) {
        if (mark.ailment) this.strike(mark, mark);
        else this.shield.hit(mark.damage);
      }
      if (mark.wreck) {
        const dropped = this.wrecks.filter((w) => w.dropped);
        if (dropped.length >= MOST_DROPPED) this.wrecks = this.wrecks.filter((w) => w !== dropped[0]);
        this.wrecks.push({ x: mark.x, y: mark.y, radius: mark.wreck, dropped: true });
      }
      if (!mark.share) return false;
      for (const enemy of this.enemies) {
        if (enemy.gone || Math.hypot(mark.x - enemy.x, mark.y - enemy.y) > mark.radius + enemy.radius) continue;
        this.wound(enemy, healthForShares(enemy.kind, enemy.maxHealth) * mark.share, false, result);
      }
      return false;
    });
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
      if (this.projectiles.walls.some((w) => Math.hypot(shot.x - w.x, shot.y - w.y) < w.radius)) return false;
      return shot.secondsLeft > 0;
    });
  }
}
