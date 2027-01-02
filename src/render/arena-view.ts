import { type Application, BitmapText, Container, Graphics, Particle, ParticleContainer, Sprite, type Texture } from 'pixi.js';
import type { Arena, ArenaSize, StepResult } from '../sim/combat/arena.ts';
import type { Arc } from '../sim/combat/effects.ts';
import type { Blast, Target } from '../sim/combat/projectiles.ts';
import { MINE_SECONDS, TICKS_PER_SECOND } from '../sim/content/tuning.ts';
import { IconLayer } from './icon-layer.ts';
import { glowDot, glowShape, TEXTURE_SCALE } from './textures.ts';

export const GROUND = 0x0c0a10;
const FLOOR_LINE = 0x1d1727;
const WALL = 0x4a4159;
export const PLAYER_COLOR = '#5cf2d6';
const SHOT = 0xffe45c;
export const BURNING_SHOT = 0xff8a3c;
export const OFFSCREEN = -10_000;
/** How much of the arena fits on screen, so every device sees about the same. */
const VISIBLE = { width: 1150, height: 640 };
/** Tall screens zoom out to show at least this much from side to side. */
const NARROWEST_VIEW = 560;
const SHOT_RADIUS = 8;

const CHILLED_SHOT = 0x9fdcff;
/** Enemies slowed by chill. */
export const CHILLED = 0x7fc4ff;
const BLAST = 0xffa24d;
const BLAST_SECONDS = 0.28;
const MOST_BLASTS = 40;
const PULL = 0xb58cff;

const MOST_ARCS = 80;
const ARC_SECONDS = 0.16;
const ARC_COLOR = 0xa8b8ff;
/** How far to the side an arc strays, as a share of its length. */
const ARC_STRAY = 0.16;
const LIGHTNING_SHOT = 0xb9a8ff;
/** Lightning on fire. */
const PLASMA = 0xff8a5c;
const FIRE = 0xff7a2c;

const RING_RADIUS = 30;
const RING_COLOR = 0xffe45c;
/** Shown instead while the wait is for an overheated module. */
const RING_HOT = 0xff6a5c;
/** Waits shorter than this many seconds pass too quickly for a ring to help. */
const RING_SHORTEST = 0.5;

/** Space between a target and the marks around it. */
const TARGET_GAP = 9;

const NUMBER_LIFE = 0.8;
/** Hits on one target within this time add up into a single number. */
const NUMBER_MERGE = 0.25;
const MAX_NUMBERS = 48;

type Wave = Pick<Blast, 'x' | 'y' | 'radius' | 'burn' | 'chill'>;

interface FloatingNumber {
  text: BitmapText;
  target: Target;
  burn: boolean;
  total: number;
  age: number;
}

/** What a shot carries, most striking first. */
function tint(burn: number, chill: number, arc: number): number {
  if (burn > 0) return BURNING_SHOT;
  if (chill > 0) return CHILLED_SHOT;
  return arc > 0 ? LIGHTNING_SHOT : SHOT;
}

/** The furthest a jolt moves the picture, in pixels on screen. */
const SHAKE = 9;

/** Draws what every arena shares: the floor, the player, their shots and damage numbers. */
export abstract class ArenaView<A extends Arena = Arena> {
  protected readonly app: Application;
  protected readonly arena: A;
  protected readonly world = new Container();
  /** Between the floor and the player's shots. */
  protected readonly targets = new Container();
  protected readonly player: Sprite;
  private readonly textures: Texture[] = [];
  private readonly flash: Sprite;
  private readonly ring = new Graphics();
  /** Marks who the gun is aiming at. */
  private readonly targetMark = new Graphics();
  /** Bursts outwards when a shot the ring was counting down to leaves. */
  private readonly release = new Graphics();
  protected readonly ground = new Graphics();
  /** On the ground, above whatever is drawn there. */
  protected readonly signs = new IconLayer();
  private readonly blastLayer = new Graphics();
  private blasts: (Wave & { age: number; color?: number; inwards?: boolean })[] = [];
  private readonly arcLayer = new Graphics();
  private arcs: (Arc & { age: number; bends: number[] })[] = [];
  protected time = 0;
  /** Set on phones and computers that ask for less motion. */
  protected readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** From 0 to 1. */
  private shake = 0;
  private ringShown = false;
  private readonly shots: Particle[];
  private readonly shotLayer: ParticleContainer;
  private readonly numbers: FloatingNumber[] = [];

  constructor(app: Application, arena: A) {
    this.app = app;
    this.arena = arena;

    const shot = this.keep(glowDot('#ffffff', SHOT_RADIUS));
    this.shotLayer = new ParticleContainer({
      dynamicProperties: { position: true, vertex: true, color: true },
      blendMode: 'add',
    });
    this.shots = Array.from(
      { length: arena.projectiles.limit },
      () => new Particle({ texture: shot, anchorX: 0.5, anchorY: 0.5, x: OFFSCREEN }),
    );
    this.shotLayer.addParticle(...this.shots);

    this.player = centered(this.keep(glowShape(PLAYER_COLOR, 16, [[1.1, 0], [-0.8, 0.8], [-0.4, 0], [-0.8, -0.8]])));
    this.flash = centered(this.keep(glowDot('#ffe45c', 16)));
    this.flash.blendMode = 'add';
    this.flash.alpha = 0;

    this.release.circle(0, 0, RING_RADIUS).stroke({ width: 4, color: RING_COLOR });
    this.release.alpha = 0;

    this.world.addChild(floor(arena.size), this.ground, this.signs.container, this.targets, this.blastLayer, this.shotLayer, this.arcLayer, this.targetMark, this.ring, this.release, this.player, this.flash);
    app.stage.addChild(this.world);
  }

  /** Moves everything that belongs to one kind of arena. */
  protected abstract drawTargets(ahead: number, elapsed: number): void;

  /** Textures passed through here are freed along with the view. */
  protected keep(texture: Texture): Texture {
    this.textures.push(texture);
    return texture;
  }

  /** Takes note of what one simulation step did. */
  record({ fired, damage }: StepResult): void {
    if (fired) {
      this.flash.alpha = 1;
      if (this.ringShown) this.release.alpha = 1;
      this.ringShown = false;
    }
    for (const blast of this.arena.projectiles.blasts) {
      if (this.blasts.length < MOST_BLASTS) this.blasts.push({ ...blast, age: 0 });
    }
    for (const pull of this.arena.projectiles.pulls) {
      if (this.blasts.length < MOST_BLASTS) this.blasts.push({ ...pull, burn: 0, chill: 0, age: 0, color: PULL, inwards: true });
    }
    for (const arc of this.arena.effects.arcs) {
      if (this.arcs.length >= MOST_ARCS) break;
      this.arcs.push({ ...arc, age: 0, bends: [0, 1, 2].map(() => (Math.random() * 2 - 1) * ARC_STRAY) });
    }
    for (const event of damage) this.addNumber(event.target, event.damage, event.burn);
  }

  /** A ring that spreads out, from the player unless told otherwise. */
  protected addWave(radius: number, color: number, { x, y }: { x: number; y: number } = this.arena.player): void {
    this.blasts.push({ x, y, radius, burn: 0, chill: 0, age: 0, color });
  }

  /** Shakes the picture, by up to 1. Small ones don't add up to a big one. */
  protected jolt(strength: number): void {
    if (!this.calm) this.shake = Math.max(this.shake, Math.min(1, strength));
  }

  /** `ahead` is how far past the last step to draw; `elapsed` is since the last picture. Both in seconds. */
  draw(ahead: number, elapsed: number): void {
    const { player, projectiles } = this.arena;
    this.time += elapsed;
    this.player.position.set(player.x, player.y);
    this.player.rotation = player.aim;
    this.flash.position.set(player.x + Math.cos(player.aim) * 20, player.y + Math.sin(player.aim) * 20);
    this.flash.alpha = Math.max(0, this.flash.alpha - elapsed * 14);

    this.drawRing(ahead, elapsed);

    this.ground.clear();
    this.signs.clear();
    this.drawGround();
    this.drawPools();
    this.drawMines();
    this.drawBlasts(elapsed);
    this.drawArcs(elapsed);
    this.drawTargets(ahead, elapsed);
    this.drawTargetMark(ahead);

    this.shots.forEach((p, i) => {
      if (i >= projectiles.count) return void (p.x = OFFSCREEN);
      p.x = projectiles.x[i] + projectiles.vx[i] * ahead;
      p.y = projectiles.y[i] + projectiles.vy[i] * ahead;
      // Harder hitting shots look bigger.
      p.scaleX = p.scaleY = Math.min(2.6, 0.55 + Math.sqrt(projectiles.damage[i]) * 0.11) / TEXTURE_SCALE;
      p.tint = tint(projectiles.burn[i], projectiles.chill[i], projectiles.arc[i]);
    });

    this.drawNumbers(elapsed);
    this.follow();
    this.shake = Math.max(0, this.shake - elapsed * 2.4);
    this.app.render();
  }

  destroy(): void {
    this.app.destroy({ removeView: true }, { children: true });
    for (const texture of this.textures) texture.destroy(true);
    this.signs.destroy();
  }

  /** Fills a ring around the player, reaching full as the next shot leaves. */
  private drawRing(ahead: number, elapsed: number): void {
    const { player, forecast, gun } = this.arena;
    this.release.position.set(player.x, player.y);
    this.release.alpha = Math.max(0, this.release.alpha - elapsed * 4);
    this.release.scale.set(1 + (1 - this.release.alpha) * 0.6);

    this.ring.clear();
    const wait = forecast.next;
    if (!wait || wait.totalTicks < RING_SHORTEST * TICKS_PER_SECOND) return;
    this.ringShown = true;
    const progress = Math.min(1, (wait.elapsedTicks + ahead * TICKS_PER_SECOND) / wait.totalTicks);
    const color = gun.overheated ? RING_HOT : RING_COLOR;
    const top = -Math.PI / 2;
    this.ring.position.set(player.x, player.y);
    this.ring.circle(0, 0, RING_RADIUS).stroke({ width: 4, color, alpha: 0.18 });
    this.ring
      .moveTo(0, -RING_RADIUS)
      .arc(0, 0, RING_RADIUS, top, top + progress * Math.PI * 2)
      .stroke({ width: 4, color, alpha: 0.55 + progress * 0.45, cap: 'round' });
  }

  /** For anything that lies on the floor. */
  protected drawGround(): void {}

  /** Flames that flicker for as long as the ground burns. */
  private drawPools(): void {
    for (const { x, y, radius, fuel } of this.arena.effects.pools) {
      const heat = Math.min(1, fuel / 12);
      this.ground.circle(x, y, radius).fill({ color: FIRE, alpha: 0.08 + 0.14 * heat });
      for (let i = 0; i < 7; i++) {
        const angle = i * 2.4 + x;
        const out = radius * Math.sqrt((i + 0.5) / 7) * 0.9;
        const flame = (5 + 6 * heat) * (0.7 + 0.3 * Math.sin(this.time * 11 + i * 2 + y));
        const [fx, fy] = [x + Math.cos(angle) * out, y + Math.sin(angle) * out];
        this.ground.poly([fx - flame * 0.5, fy, fx, fy - flame * 1.7, fx + flame * 0.5, fy]).fill({ color: i % 2 ? BURNING_SHOT : 0xffc04d, alpha: 0.35 + 0.5 * heat });
      }
    }
  }

  private drawMines(): void {
    for (const { x, y, damage, age, chill, burn, arc } of this.arena.projectiles.mines) {
      const color = tint(burn, chill, arc);
      const size = Math.min(13, 5 + Math.sqrt(damage) * 0.8);
      this.ground.circle(x, y, size).stroke({ width: 2, color });
      // Shrinks to nothing as it runs out of time.
      this.ground.circle(x, y, (size - 3) * Math.max(0, 1 - age / MINE_SECONDS)).fill({ color });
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
      const color = burns ? PLASMA : ARC_COLOR;
      this.arcLayer.lineTo(toX, toY).stroke({ width: 3, color, alpha: 0.9 * (1 - age / ARC_SECONDS), join: 'round', cap: 'round' });
    }
  }

  private drawBlasts(elapsed: number): void {
    this.blastLayer.clear();
    this.blasts = this.blasts.filter((b) => (b.age += elapsed) < BLAST_SECONDS);
    for (const { x, y, radius, burn, chill, age, color: own, inwards } of this.blasts) {
      const share = age / BLAST_SECONDS;
      const color = own ?? (burn === 0 && chill > 0 ? CHILLED_SHOT : BLAST);
      this.blastLayer
        .circle(x, y, radius * (inwards ? 1 - 0.85 * share : 0.4 + 0.6 * Math.sqrt(share)))
        .fill({ color, alpha: 0.16 * (1 - share) })
        .stroke({ width: 3 * (1 - share) + 0.5, color, alpha: 0.9 * (1 - share) });
    }
  }

  /** Four short arcs around the target. */
  private drawTargetMark(ahead: number): void {
    const { target } = this.arena;
    this.targetMark.clear();
    if (!target) return;
    const radius = target.radius + TARGET_GAP;
    this.targetMark.position.set(target.x + (target.vx ?? 0) * ahead, target.y + (target.vy ?? 0) * ahead);
    for (let i = 0; i < 4; i++) {
      const middle = ((i + 0.5) * Math.PI) / 2;
      this.targetMark
        .moveTo(Math.cos(middle - 0.35) * radius, Math.sin(middle - 0.35) * radius)
        .arc(0, 0, radius, middle - 0.35, middle + 0.35);
    }
    this.targetMark.stroke({ width: 3, color: SHOT, alpha: 0.8, cap: 'round' });
  }

  private addNumber(target: Target, damage: number, burn: boolean): void {
    let entry = this.numbers.find((n) => n.target === target && n.burn === burn && n.age < (burn ? 0.5 : NUMBER_MERGE));
    if (!entry) {
      if (this.numbers.length >= MAX_NUMBERS) return;
      const text = new BitmapText({
        text: '',
        anchor: 0.5,
        style: { fontFamily: 'system-ui, sans-serif', fontSize: 40, fontWeight: '700', fill: 0xffffff },
      });
      text.tint = burn ? BURNING_SHOT : 0xffffff;
      text.scale.set(0.5);
      this.world.addChild(text);
      entry = { text, target, burn, total: 0, age: 0 };
      this.numbers.push(entry);
    }
    entry.total += damage;
  }

  private drawNumbers(elapsed: number): void {
    for (let i = this.numbers.length - 1; i >= 0; i--) {
      const n = this.numbers[i];
      n.age += elapsed;
      if (n.age >= NUMBER_LIFE) {
        n.text.destroy();
        this.numbers.splice(i, 1);
        continue;
      }
      const d = n.target;
      const label = Math.round(n.total).toString();
      n.text.visible = label !== '0';
      if (n.text.text !== label) n.text.text = label;
      n.text.position.set(d.x + (n.burn ? d.radius : 0), d.y - d.radius - 10 - n.age * 60);
      n.text.alpha = Math.min(1, (NUMBER_LIFE - n.age) * 3);
    }
  }

  /** Keeps the player in the middle, except near the walls. */
  private follow(): void {
    const { width, height } = this.app.screen;
    const filling = Math.max(width / VISIBLE.width, height / VISIBLE.height);
    const scale = Math.min(filling, width / NARROWEST_VIEW);
    const place = (at: number, screen: number, size: number) => {
      const shown = screen / scale;
      if (shown >= size) return (screen - size * scale) / 2;
      return -Math.max(0, Math.min(size - shown, at - shown / 2)) * scale;
    };
    this.world.scale.set(scale);
    this.world.position.set(
      place(this.arena.player.x, width, this.arena.size.width) + Math.sin(this.time * 71) * this.shake * SHAKE,
      place(this.arena.player.y, height, this.arena.size.height) + Math.sin(this.time * 83 + 1) * this.shake * SHAKE,
    );
  }
}

export function centered(texture: Texture): Sprite {
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.scale.set(1 / TEXTURE_SCALE);
  return sprite;
}

export function polygon(sides: number): [number, number][] {
  return Array.from({ length: sides }, (_, i) => {
    const angle = ((i + 0.5) / sides) * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)];
  });
}

function floor({ width, height }: Readonly<ArenaSize>): Graphics {
  const g = new Graphics();
  for (let x = 100; x < width; x += 100) g.moveTo(x, 0).lineTo(x, height);
  for (let y = 100; y < height; y += 100) g.moveTo(0, y).lineTo(width, y);
  g.stroke({ width: 2, color: FLOOR_LINE });
  return g.rect(0, 0, width, height).stroke({ width: 4, color: WALL });
}
