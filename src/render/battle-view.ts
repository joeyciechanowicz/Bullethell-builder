import { type Application, Graphics, Particle, ParticleContainer, Sprite, Texture } from 'pixi.js';
import { AIM_SECONDS, type Arc, type Battle, type BattleStep, type Enemy, ENEMY_SHOT_RADIUS } from '../sim/combat/battle.ts';
import { ENEMIES, ENEMY_KINDS, type EnemyKind, PLAYER_HEALTH } from '../sim/content/enemies.ts';
import { ArenaView, CHILLED, OFFSCREEN, polygon } from './arena-view.ts';
import { glowDot, glowShape, TEXTURE_SCALE } from './textures.ts';

/** Each kind has its own shape as well as its own color. */
const LOOKS: Record<EnemyKind, { color: string; points: [number, number][] }> = {
  swarmer: { color: '#ff4f7b', points: [[1.2, 0], [-0.9, 0.9], [-0.4, 0], [-0.9, -0.9]] },
  shooter: { color: '#b58cff', points: [[1.2, 0], [0, 0.9], [-1, 0], [0, -0.9]] },
  brute: { color: '#ff8a3c', points: polygon(6) },
};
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

const MOST_ARCS = 80;
const ARC_SECONDS = 0.16;
const ARC_COLOR = 0xa8b8ff;
/** How far to the side an arc strays, as a share of its length. */
const ARC_STRAY = 0.16;

const MARKER_INSET = 18;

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
  private readonly pools = new Map<EnemyKind, Particle[]>();
  private readonly enemyShots: Particle[];
  private readonly struck = new Map<Enemy, number>();
  private readonly popLayer = new Graphics();
  private pops: Pop[] = [];
  private readonly arcLayer = new Graphics();
  private arcs: (Arc & { age: number; bends: number[] })[] = [];
  private readonly healthBar = new Graphics();
  /** The shield, which fades as it runs out of room and lights up as it catches a hit. */
  private readonly bubble = new Graphics();
  private caught = 0;
  private readonly markers = new Graphics();
  /** A red tint over the whole screen. Rises and fades smoothly, so it never flickers. */
  private readonly hurtTint = new Sprite(Texture.WHITE);
  private pain = 0;

  protected constructor(app: Application, fight: B, numbers: Readonly<Record<EnemyKind, number>>) {
    super(app, fight);
    for (const kind of ENEMY_KINDS) {
      const { color, points } = LOOKS[kind];
      const texture = this.keep(glowShape(color, ENEMIES[kind].radius, points));
      this.pools.set(kind, this.pool(texture, numbers[kind]));
    }
    this.enemyShots = this.pool(this.keep(glowDot(ENEMY_SHOT, ENEMY_SHOT_RADIUS * 2)), MAX_ENEMY_SHOTS);
    this.targets.addChild(this.popLayer);
    this.world.addChild(this.arcLayer, this.bubble, this.healthBar);
    this.hurtTint.tint = HURT_COLOR;
    app.stage.addChild(this.hurtTint, this.markers);
  }

  override record(result: BattleStep): void {
    super.record(result);
    for (const { target, burn } of result.damage) if (!burn) this.struck.set(target as Enemy, 1);
    for (const enemy of result.killed) {
      this.struck.delete(enemy);
      const { x, y, radius, kind } = enemy;
      if (this.pops.length < MAX_POPS) this.pops.push({ x, y, radius, color: LOOKS[kind].color, age: 0 });
    }
    for (const arc of result.arcs) {
      if (this.arcs.length >= MOST_ARCS) break;
      this.arcs.push({ ...arc, age: 0, bends: [0, 1, 2].map(() => (Math.random() * 2 - 1) * ARC_STRAY) });
    }
    for (const radius of result.pulses) this.addWave(radius, BUBBLE_COLOR);
    if (this.arena.shield.caught) this.caught = 1;
    this.pain = Math.min(1, this.pain + result.hurt / 25);
  }

  /** Points at whatever matters beyond the edge of the screen. */
  protected abstract drawMarkers(): void;

  protected drawTargets(ahead: number, elapsed: number): void {
    const { enemies, enemyShots, player } = this.arena;
    const used: Record<EnemyKind, number> = { swarmer: 0, shooter: 0, brute: 0 };
    for (const e of enemies) {
      const p = this.pools.get(e.kind)![used[e.kind]++];
      const struck = Math.max(0, (this.struck.get(e) ?? 0) - elapsed * 7);
      if (struck > 0) this.struck.set(e, struck);
      else this.struck.delete(e);
      const aiming = ENEMIES[e.kind].gun !== undefined && e.wait < AIM_SECONDS;
      p.x = e.x + e.vx * ahead;
      p.y = e.y + e.vy * ahead;
      p.rotation = Math.atan2(player.y - e.y, player.x - e.x);
      p.scaleX = p.scaleY = (1 + struck * 0.15 + (aiming ? 0.3 : 0)) / TEXTURE_SCALE;
      p.tint = e.burning > 0.5 ? BURNING : e.chilled > 0.5 ? CHILLED : 0xffffff;
      p.alpha = Math.min(1, e.age / FADE_IN);
    }
    for (const [kind, pool] of this.pools) for (let i = used[kind]; i < pool.length; i++) pool[i].x = OFFSCREEN;

    this.enemyShots.forEach((p, i) => {
      const shot = enemyShots[i];
      if (!shot) return void (p.x = OFFSCREEN);
      p.x = shot.x + shot.vx * ahead;
      p.y = shot.y + shot.vy * ahead;
    });

    this.drawPops(elapsed);
    this.drawArcs(elapsed);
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

  private pool(texture: Texture, size: number): Particle[] {
    const layer = new ParticleContainer({ dynamicProperties: { position: true, rotation: true, vertex: true, color: true } });
    const scale = 1 / TEXTURE_SCALE;
    const particles = Array.from(
      { length: size },
      () => new Particle({ texture, anchorX: 0.5, anchorY: 0.5, scaleX: scale, scaleY: scale, x: OFFSCREEN }),
    );
    layer.addParticle(...particles);
    this.targets.addChild(layer);
    return particles;
  }

  private drawPops(elapsed: number): void {
    this.popLayer.clear();
    this.pops = this.pops.filter((pop) => (pop.age += elapsed) < POP_SECONDS);
    for (const { x, y, radius, color, age } of this.pops) {
      const share = age / POP_SECONDS;
      this.popLayer.circle(x, y, radius * (0.8 + share * 1.2)).stroke({ width: 3 * (1 - share) + 0.5, color, alpha: 1 - share });
    }
  }

  private drawArcs(elapsed: number): void {
    this.arcLayer.clear();
    this.arcs = this.arcs.filter((arc) => (arc.age += elapsed) < ARC_SECONDS);
    for (const { fromX, fromY, toX, toY, burns, age, bends } of this.arcs) {
      const dx = toX - fromX;
      const dy = toY - fromY;
      this.arcLayer.moveTo(fromX, fromY);
      bends.forEach((bend, i) => {
        const along = (i + 1) / (bends.length + 1);
        this.arcLayer.lineTo(fromX + dx * along - dy * bend, fromY + dy * along + dx * bend);
      });
      const color = burns ? BURNING : ARC_COLOR;
      this.arcLayer.lineTo(toX, toY).stroke({ width: 3, color, alpha: 0.9 * (1 - age / ARC_SECONDS), join: 'round', cap: 'round' });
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

  protected pointAtEnemy(enemy: Enemy): void {
    this.pointAt(enemy, LOOKS[enemy.kind].color);
  }
}
