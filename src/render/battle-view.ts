import { type Application, type Container, Graphics, Particle, ParticleContainer, Sprite, Texture } from 'pixi.js';
import { AIM_SECONDS, type Battle, type BattleStep, type Enemy, ENEMY_SHOT_RADIUS } from '../sim/combat/battle.ts';
import { BOSS_KINDS, type FoeKind, FOES, isBoss } from '../sim/content/bosses.ts';
import { ENEMY_KINDS, type EnemyKind, PLAYER_HEALTH } from '../sim/content/enemies.ts';
import { ArenaView, CHILLED, OFFSCREEN, PLAYER_COLOR, polygon } from './arena-view.ts';
import { type Burst, paceAfter, type SlowMotion, Sparks } from './sparks.ts';
import { glowDot, glowShape, streak, TEXTURE_SCALE } from './textures.ts';

const star = (tips: number, inner: number): [number, number][] =>
  polygon(tips * 2).map(([x, y], i) => (i % 2 ? [x * inner, y * inner] : [x * 1.12, y * 1.12]));

/** Each kind has its own shape as well as its own color. */
const LOOKS: Readonly<Record<FoeKind, { color: string; points: [number, number][] }>> = {
  swarmer: { color: '#ff4f7b', points: [[1.2, 0], [-0.9, 0.9], [-0.4, 0], [-0.9, -0.9]] },
  shooter: { color: '#b58cff', points: [[1.2, 0], [0, 0.9], [-1, 0], [0, -0.9]] },
  brute: { color: '#ff8a3c', points: polygon(6) },
  carrier: { color: '#ffc04f', points: polygon(5) },
  nest: { color: '#ff9a5c', points: star(10, 0.8) },
  cinder: { color: '#ff6a2c', points: [[1.2, 0], [0.1, 0.95], [-0.9, 0.6], [-0.5, 0], [-0.9, -0.6], [0.1, -0.95]] },
  bulwark: { color: '#8fb0d8', points: polygon(8) },
  stalker: { color: '#5ce0ff', points: [[1.3, 0], [0, 0.5], [-1, 0.95], [-0.45, 0], [-1, -0.95], [0, -0.5]] },
  sentry: { color: '#6fd4ff', points: star(4, 0.7) },
  brood: { color: '#ff9a5c', points: star(6, 0.78) },
  hive: { color: '#ff4f7b', points: star(8, 0.72) },
  bellows: { color: '#ffb066', points: star(7, 0.6) },
  governor: { color: '#7fe0c8', points: star(12, 0.84) },
  kiln: { color: '#ff7a3c', points: star(5, 0.62) },
  crane: { color: '#ffd24f', points: star(4, 0.5) },
  foreman: { color: '#8fb0d8', points: star(8, 0.85) },
  ram: { color: '#c9b8ff', points: [[1.15, 0], [0.45, 0.6], [-0.2, 1], [-0.95, 0.7], [-0.6, 0], [-0.95, -0.7], [-0.2, -1], [0.45, -0.6]] },
  glacier: { color: '#a8e4ff', points: star(6, 0.55) },
  lantern: { color: '#ffe89a', points: star(9, 0.66) },
  heart: { color: '#ff5c8a', points: star(3, 0.8) },
};
const FOE_KINDS = [...ENEMY_KINDS, ...BOSS_KINDS];
/** What bosses are about to do to the ground. */
const DANGER = 0xff4a4a;
/** The same for what hurts enemies as well. */
const SHARED_DANGER = 0xffa03c;
/** Rings that show which way a boss is breathing. */
const BREATHS = 4;
const BREATH_REACH = 420;
/** Further than any lair. */
const BEAM_LENGTH = 1800;
/** Bosses glow this much while furious. */
const FURIOUS = 0xffa0a0;
const WRECK = 0x9a8fb0;
const GUARDED = 0x8fb0d8;
const STEAM = 0xd8f4ff;
const ENEMY_SHOT = '#ff8fd0';
const MAX_ENEMY_SHOTS = 300;
const BURNING = 0xffb066;
const HURT_COLOR = 0xff3048;

const BUBBLE_RADIUS = 40;
const BUBBLE_COLOR = 0xa4ee68;

const MAX_POPS = 60;
const POP_SECONDS = 0.3;
/** Seconds an enemy takes to fade in, so none appears out of nowhere. */
const FADE_IN = 0.5;

const MOST_SPARKS = 500;
/** Hits that give off sparks, in one step. More would only hide the fight. */
const MOST_HIT_SPARKS = 4;
/** Enemies at least this large shake the ground as they fall. */
const HEAVY = 20;

/** Seconds in which a beaten boss comes apart, before it blows up. */
const COMING_APART = 0.9;
/** Between the small explosions all over it. */
const CRACKLE = 0.085;
const BOSS_SLOWED: SlowMotion = { seconds: 1.5, pace: 0.3 };
const FALL_SLOWED: SlowMotion = { seconds: 0.7, pace: 0.35 };

const MARKER_INSET = 18;

/** A boss that has been beaten, and is about to blow up. */
interface Finale {
  x: number;
  y: number;
  radius: number;
  kind: FoeKind;
  age: number;
  crackles: number;
}

interface Pop {
  x: number;
  y: number;
  radius: number;
  color: string;
  age: number;
}

export interface Covered {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Draws enemies, what they fire, and how the player is holding up. */
export abstract class BattleView<B extends Battle = Battle> extends ArenaView<B> {
  /** Pixels along each edge that gauges or the phone itself cover, so markers stay clear of them. */
  covered: Covered = { top: 0, right: 0, bottom: 0, left: 0 };
  private readonly pools = new Map<FoeKind, Particle[]>();
  private readonly enemyShots: Particle[];
  private readonly struck = new Map<Enemy, number>();
  private readonly popLayer = new Graphics();
  private pops: Pop[] = [];
  private readonly healthBar = new Graphics();
  /** The shield, which fades as it runs out of room and lights up as it catches a hit. */
  private readonly bubble = new Graphics();
  private caught = 0;
  private readonly markers = new Graphics();
  /** A red tint over the whole screen. Rises and fades smoothly, so it never flickers. */
  private readonly hurtTint = new Sprite(Texture.WHITE);
  private pain = 0;
  private readonly sparks = new Sparks(MOST_SPARKS);
  private readonly sparkPool: Particle[];
  private finale: Finale | null = null;
  /** A single white flash, which only ever fades. */
  private readonly flare = new Sprite(Texture.WHITE);
  private slowed: (SlowMotion & { since: number }) | null = null;
  private fallen = false;

  protected constructor(app: Application, fight: B, numbers: Readonly<Partial<Record<EnemyKind, number>>>) {
    super(app, fight);
    for (const kind of FOE_KINDS) {
      const { color, points } = LOOKS[kind];
      const texture = this.keep(glowShape(color, FOES[kind].radius, points));
      this.pools.set(kind, this.pool(texture, isBoss(kind) ? 1 : (numbers[kind] ?? 0)));
    }
    this.enemyShots = this.pool(this.keep(glowDot(ENEMY_SHOT, ENEMY_SHOT_RADIUS * 2)), MAX_ENEMY_SHOTS);
    this.targets.addChild(this.popLayer);
    this.sparkPool = this.pool(this.keep(streak(22, 4)), MOST_SPARKS, this.world, 'add');
    // Just above whatever they fly off.
    this.world.setChildIndex(this.world.children[this.world.children.length - 1], this.world.getChildIndex(this.targets) + 1);
    this.world.addChild(this.bubble, this.healthBar);
    this.hurtTint.tint = HURT_COLOR;
    this.flare.alpha = 0;
    app.stage.addChild(this.hurtTint, this.flare, this.markers);
  }

  override record(result: BattleStep): void {
    super.record(result);
    const { player } = this.arena;
    let hits = 0;
    for (const { target, burn } of result.damage) {
      if (burn) continue;
      const enemy = target as Enemy;
      // From the side that was hit.
      if (!this.struck.has(enemy) && hits++ < MOST_HIT_SPARKS) {
        const back = Math.atan2(player.y - enemy.y, player.x - enemy.x);
        const at = { x: enemy.x + Math.cos(back) * enemy.radius, y: enemy.y + Math.sin(back) * enemy.radius };
        this.sparks.add({ ...at, count: 2, color: 0xfff0b0, speed: 260, seconds: 0.22, size: 0.6, toward: back });
      }
      this.struck.set(enemy, 1);
    }
    for (const enemy of result.killed) {
      this.struck.delete(enemy);
      const { x, y, radius, kind } = enemy;
      const { color } = LOOKS[kind];
      if (isBoss(kind)) {
        this.finale = { x, y, radius, kind, age: 0, crackles: 0 };
        this.slow(BOSS_SLOWED);
        continue;
      }
      if (this.pops.length < MAX_POPS) this.pops.push({ x, y, radius, color, age: 0 });
      this.sparks.add({
        x, y, color, count: Math.min(16, Math.round(3 + radius * 0.35)), speed: 190 + radius * 9, seconds: 0.5, size: 0.7 + radius / 40,
        toward: Math.atan2(y - player.y, x - player.x),
      });
      if (radius >= HEAVY) this.jolt(0.25);
    }
    if (this.arena.health === 0 && !this.fallen) {
      this.fallen = true;
      this.burst({ ...player, count: 50, color: PLAYER_COLOR, speed: 480, seconds: 0.9, size: 1.3 });
      this.addWave(170, 0x5cf2d6);
      this.jolt(0.8);
      this.slow(FALL_SLOWED);
    }
    if (result.hurt > 4) this.jolt(result.hurt / 45);
    for (const mark of result.landed) this.addWave(mark.radius, mark.damage === 0 ? STEAM : mark.share ? SHARED_DANGER : DANGER, mark);
    for (const radius of result.pulses) this.addWave(radius, BUBBLE_COLOR);
    if (this.arena.shield.caught) this.caught = 1;
    this.pain = Math.min(1, this.pain + result.hurt / 25);
  }

  /** How fast time should pass. */
  get pace(): number {
    return this.slowed ? paceAfter(this.slowed.since, this.slowed) : 1;
  }

  /** Whether a beaten boss has yet to blow up. */
  protected get comingApart(): Finale | null {
    return this.finale;
  }

  protected burst(burst: Burst): void {
    this.sparks.add(burst);
  }

  private slow(motion: SlowMotion): void {
    if (!this.calm) this.slowed = { ...motion, since: 0 };
  }

  /** Points at whatever matters beyond the edge of the screen. */
  protected abstract drawMarkers(): void;

  protected drawTargets(ahead: number, elapsed: number): void {
    const { enemies, enemyShots, player, boss } = this.arena;
    const used = Object.fromEntries(FOE_KINDS.map((kind) => [kind, 0])) as Record<FoeKind, number>;
    for (const e of enemies) {
      const p = this.pools.get(e.kind)![used[e.kind]++];
      if (!p) continue;
      const struck = Math.max(0, (this.struck.get(e) ?? 0) - elapsed * 7);
      if (struck > 0) this.struck.set(e, struck);
      else this.struck.delete(e);
      const aiming = e.aim !== null || (FOES[e.kind].gun !== undefined && e.wait < AIM_SECONDS);
      const veiled = boss?.body === e && boss.veil !== null && e.seen === 0;
      p.x = e.x + e.vx * ahead;
      p.y = e.y + e.vy * ahead;
      p.rotation = Math.atan2(player.y - e.y, player.x - e.x);
      p.scaleX = p.scaleY = (1 + struck * (isBoss(e.kind) ? 0.03 : 0.15) + (aiming ? 0.3 : 0)) / TEXTURE_SCALE;
      p.tint = e.burning > 0.5 ? BURNING : e.chilled > 0.5 ? CHILLED : boss?.body === e && boss.furious ? FURIOUS : 0xffffff;
      p.alpha = veiled ? 0.15 : Math.min(1, e.age / FADE_IN);
    }
    // Slow motion is for looking at, so it doesn't slow this down.
    const real = elapsed / this.pace;
    if (this.slowed && (this.slowed.since += real) >= this.slowed.seconds) this.slowed = null;
    if (this.finale) this.drawFinale(this.finale, real, used);
    for (const [kind, pool] of this.pools) for (let i = used[kind]; i < pool.length; i++) pool[i].x = OFFSCREEN;

    this.enemyShots.forEach((p, i) => {
      const shot = enemyShots[i];
      if (!shot) return void (p.x = OFFSCREEN);
      p.x = shot.x + shot.vx * ahead;
      p.y = shot.y + shot.vy * ahead;
    });

    this.drawPops(elapsed);
    this.drawSparks(elapsed);
    this.flare.alpha = Math.max(0, this.flare.alpha - real * 1.1);
    this.flare.setSize(this.app.screen.width, this.app.screen.height);
    this.drawBubble(elapsed);
    this.drawHealth();
    this.markers.clear();
    this.drawMarkers();
    this.pain = Math.max(0, this.pain - elapsed * 1.2);
    const target = this.pain * 0.3;
    this.hurtTint.alpha += (target - this.hurtTint.alpha) * Math.min(1, elapsed * 8);
    this.hurtTint.setSize(this.app.screen.width, this.app.screen.height);
    this.player.alpha = this.arena.health === 0 ? 0.25 : 1;
  }

  /** Everything a boss is about to do, on the floor so that it hides nothing. */
  protected override drawGround(): void {
    const { marks, boss, enemies, projectiles } = this.arena;
    const g = this.ground;
    for (const wreck of projectiles.walls) this.drawWreck(wreck);
    for (const { kind, x, y } of enemies) {
      const { guards } = FOES[kind];
      if (guards) g.circle(x, y, guards.reach).fill({ color: GUARDED, alpha: 0.05 }).stroke({ width: 2, color: GUARDED, alpha: 0.4 });
    }
    for (const { x, y, radius, fuse, left, share } of marks) {
      const color = share ? SHARED_DANGER : DANGER;
      // Fills up until it goes off.
      g.circle(x, y, radius).fill({ color, alpha: 0.1 }).stroke({ width: 2.5, color, alpha: 0.8 });
      g.circle(x, y, radius * (1 - left / fuse)).fill({ color, alpha: 0.22 });
    }
    if (!boss) return;
    const { x, y, radius } = boss.body;
    if (boss.beams) {
      const { angle, arms, aim, width } = boss.beams;
      for (let i = 0; i < arms; i++) {
        const way = angle + (i / arms) * Math.PI * 2;
        g.moveTo(x, y).lineTo(x + Math.cos(way) * BEAM_LENGTH, y + Math.sin(way) * BEAM_LENGTH).stroke({ width, color: DANGER, alpha: aim > 0 ? 0.18 : 0.5 });
        if (aim <= 0) g.moveTo(x, y).lineTo(x + Math.cos(way) * BEAM_LENGTH, y + Math.sin(way) * BEAM_LENGTH).stroke({ width: width * 0.35, color: 0xffd0d0, alpha: 0.85 });
      }
    }
    if (boss.haul) this.drawFlow(boss.haul.speed);
    if (boss.breath) {
      const { pull, left, seconds } = boss.breath;
      for (let i = 0; i < BREATHS; i++) {
        const along = ((seconds - left) * 0.9 + i / BREATHS) % 1;
        const out = pull > 0 ? 1 - along : along;
        g.circle(x, y, radius + out * BREATH_REACH).stroke({ width: 3, color: LOOKS[boss.kind].color, alpha: 0.45 * Math.sin(along * Math.PI) });
      }
    }
    if (boss.rush && boss.rush.aim > 0) {
      const { angle, charge } = boss.rush;
      const far = charge.speed * charge.seconds + radius;
      const [toX, toY] = [Math.cos(angle), Math.sin(angle)];
      const corner = (ahead: number, aside: number) => [x + toX * ahead - toY * aside, y + toY * ahead + toX * aside];
      g.poly([...corner(0, radius), ...corner(far, radius), ...corner(far, -radius), ...corner(0, -radius)])
        .fill({ color: DANGER, alpha: 0.12 })
        .stroke({ width: 2.5, color: DANGER, alpha: 0.8 });
    }
    // Closes in until the attack starts.
    // The longer ago it overloaded, the wider its glow.
    if (boss.rage > 1) {
      const pulse = (Math.sin(this.time * 16) + 1) / 2;
      g.circle(x, y, radius * (1.15 + Math.min(1, Math.log2(boss.rage) / 5) + pulse * 0.1)).fill({ color: 0xff2a2a, alpha: 0.18 + pulse * 0.12 });
    }
    if (boss.winding > 0) g.circle(x, y, radius * (2.1 - boss.winding)).stroke({ width: 4, color: LOOKS[boss.kind].color, alpha: 0.25 + boss.winding * 0.6 });
  }

  /** A heap of plates. Its size is what counts, so its outline stays close to a circle. */
  private drawWreck({ x, y, radius }: { x: number; y: number; radius: number }): void {
    // Always the same shape in the same place.
    const seed = Math.abs(Math.round(x * 7 + y * 13));
    const outline = Array.from({ length: 9 }, (_, i) => {
      const angle = ((i + (seed % 7) / 7) / 9) * Math.PI * 2;
      const out = radius * (0.94 + (((seed >> i) & 3) / 3) * 0.12);
      return [x + Math.cos(angle) * out, y + Math.sin(angle) * out];
    });
    const g = this.ground;
    g.poly(outline.flat()).fill({ color: 0x2a2436 }).stroke({ width: 4, color: WRECK });
    for (const [from, to] of [[0, 4], [2, 6], [5, 8]]) {
      const inside = ([atX, atY]: number[]) => [x + (atX - x) * 0.75, y + (atY - y) * 0.75] as const;
      g.moveTo(...inside(outline[from])).lineTo(...inside(outline[to])).stroke({ width: 3, color: WRECK, alpha: 0.4 });
    }
  }

  /** Arrows on the floor around the player, moving the way it does. */
  private drawFlow(speed: number): void {
    const { player } = this.arena;
    const way = Math.sign(speed);
    const gap = 150;
    const shift = (performance.now() / 1000) * speed;
    const left = Math.floor((player.x - 700) / gap) * gap + (((shift % gap) + gap) % gap);
    for (let x = left; x < player.x + 700; x += gap) {
      for (let y = Math.floor((player.y - 700) / gap) * gap; y < player.y + 700; y += gap) this.chevron(x, y, way, 14, DANGER, 0.3);
    }
  }

  protected chevron(x: number, y: number, way: number, size: number, color: number, alpha: number): void {
    this.ground.moveTo(x - size * way, y - size).lineTo(x, y).lineTo(x - size * way, y + size).stroke({ width: 4, color, alpha });
  }

  private pool(texture: Texture, size: number, parent: Container = this.targets, blendMode: 'normal' | 'add' = 'normal'): Particle[] {
    const layer = new ParticleContainer({ blendMode, dynamicProperties: { position: true, rotation: true, vertex: true, color: true } });
    const scale = 1 / TEXTURE_SCALE;
    const particles = Array.from(
      { length: size },
      () => new Particle({ texture, anchorX: 0.5, anchorY: 0.5, scaleX: scale, scaleY: scale, x: OFFSCREEN }),
    );
    layer.addParticle(...particles);
    parent.addChild(layer);
    return particles;
  }

  /** It trembles and cracks, then goes up all at once. */
  private drawFinale(finale: Finale, real: number, used: Record<FoeKind, number>): void {
    const { x, y, radius, kind } = finale;
    const { color } = LOOKS[kind];
    finale.age += real;
    if (finale.age >= COMING_APART) {
      this.finale = null;
      for (const reach of [170, 320, 520]) this.addWave(reach, Number(`0x${color.slice(1)}`), finale);
      this.sparks.add({ x, y, color, count: 130, speed: 1050, seconds: 1.5, size: 2.2 });
      this.sparks.add({ x, y, color: 0xffffff, count: 50, speed: 620, seconds: 1, size: 1.5 });
      this.jolt(1);
      if (!this.calm) this.flare.alpha = 0.5;
      return;
    }
    const share = finale.age / COMING_APART;
    for (; finale.crackles * CRACKLE < finale.age; finale.crackles++) {
      const angle = finale.crackles * 2.4;
      const at = { x: x + Math.cos(angle) * radius * 0.8, y: y + Math.sin(angle) * radius * 0.8 };
      this.sparks.add({ ...at, count: 9, color: finale.crackles % 2 ? color : 0xffffff, speed: 420, seconds: 0.45, size: 1.1, toward: angle });
      this.pops.push({ ...at, radius: radius * 0.45, color: '#ffffff', age: 0 });
      this.jolt(0.2 + share * 0.3);
    }
    const body = this.pools.get(kind)![0];
    used[kind] = 1;
    const tremble = this.calm ? 0 : 2 + share * 6;
    body.x = x + Math.sin(finale.age * 90) * tremble;
    body.y = y + Math.cos(finale.age * 77) * tremble;
    body.scaleX = body.scaleY = (1 + share * 0.25) / TEXTURE_SCALE;
    body.tint = 0xffffff;
    body.alpha = 1;
  }

  private drawSparks(elapsed: number): void {
    this.sparks.step(elapsed);
    this.sparks.all.forEach((spark, i) => {
      const p = this.sparkPool[i];
      if (!spark) return void (p.x = OFFSCREEN);
      const left = 1 - spark.age / spark.seconds;
      p.x = spark.x;
      p.y = spark.y;
      p.rotation = Math.atan2(spark.vy, spark.vx);
      p.scaleX = (spark.size * (0.4 + 0.6 * left)) / TEXTURE_SCALE;
      p.scaleY = (spark.size * left) / TEXTURE_SCALE;
      p.tint = spark.color;
      p.alpha = Math.min(1, left * 1.6);
    });
  }

  private drawPops(elapsed: number): void {
    this.popLayer.clear();
    this.pops = this.pops.filter((pop) => (pop.age += elapsed) < POP_SECONDS);
    for (const { x, y, radius, color, age } of this.pops) {
      const share = age / POP_SECONDS;
      this.popLayer.circle(x, y, radius * (0.8 + share * 1.2)).stroke({ width: 3 * (1 - share) + 0.5, color, alpha: 1 - share });
    }
  }

  private drawBubble(elapsed: number): void {
    const { player, shield, health } = this.arena;
    this.caught = Math.max(0, this.caught - elapsed * 5);
    this.bubble.clear();
    const alpha = Math.max(shield.pipeline.room * 0.4, this.caught * 0.9);
    if (alpha === 0 || health === 0) return;
    this.bubble
      .circle(player.x, player.y, BUBBLE_RADIUS + this.caught * 3)
      .fill({ color: BUBBLE_COLOR, alpha: this.caught * 0.12 })
      .stroke({ width: 2 + this.caught * 2, color: BUBBLE_COLOR, alpha });
    const charge = shield.pipeline.pulseCharge;
    if (charge === 0) return;
    // Fills up just outside the bubble until the next pulse.
    const top = -Math.PI / 2;
    const reach = BUBBLE_RADIUS + 6;
    this.bubble
      .moveTo(player.x, player.y - reach)
      .arc(player.x, player.y, reach, top, top + charge * Math.PI * 2)
      .stroke({ width: 3, color: 0xffffff, alpha: 0.7 });
  }

  /** Under the player, where it can be read without looking away from the fight. */
  private drawHealth(): void {
    const { player, health } = this.arena;
    this.healthBar.clear();
    if (health === PLAYER_HEALTH || health === 0) return;
    const share = health / PLAYER_HEALTH;
    this.healthBar.rect(player.x - 22, player.y + 50, 44, 5).fill({ color: 0x4a4159 });
    this.healthBar.rect(player.x - 22, player.y + 50, 44 * share, 5).fill({ color: share > 0.35 ? 0x5cf2d6 : 0xff8078 });
  }

  /** An arrow at the edge of the screen, if this is out of view. */
  protected pointAt(target: { x: number; y: number; radius: number }, color: number | string, size = 1): void {
    const { width, height } = this.app.screen;
    const { x, y } = this.world.toGlobal(target);
    const { top, right, bottom, left } = this.covered;
    const margin = target.radius * this.world.scale.x;
    if (x > left - margin && y > top - margin && x < width - right + margin && y < height - bottom + margin) return;
    const atX = Math.max(left + MARKER_INSET, Math.min(width - right - MARKER_INSET, x));
    const atY = Math.max(top + MARKER_INSET, Math.min(height - bottom - MARKER_INSET, y));
    const angle = Math.atan2(y - atY, x - atX);
    const corner = (turn: number, reach: number) => [atX + Math.cos(angle + turn) * reach * size, atY + Math.sin(angle + turn) * reach * size];
    this.markers.poly([...corner(0, 10), ...corner(2.4, 9), ...corner(-2.4, 9)]).fill({ color });
  }

  protected pointAtEnemy(enemy: Enemy, size = 1): void {
    this.pointAt(enemy, LOOKS[enemy.kind].color, size);
  }
}
