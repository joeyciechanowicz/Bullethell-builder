import { type Application, BitmapText, Container, Graphics, Particle, ParticleContainer, Sprite, type Texture } from 'pixi.js';
import { type FiringRange, RANGE_SIZE, type StepResult } from '../sim/combat/firing-range.ts';
import { TICKS_PER_SECOND } from '../sim/content/tuning.ts';
import { createApp } from './app.ts';
import { glowDot, glowShape, TEXTURE_SCALE } from './textures.ts';

const GROUND = 0x0c0a10;
const FLOOR_LINE = 0x1d1727;
const WALL = 0x4a4159;
const DUMMY = '#ff4f7b';
const PLAYER = '#5cf2d6';
const SHOT = 0xffe45c;
const BURNING_SHOT = 0xff8a3c;
const OFFSCREEN = -10_000;
/** How much of the range fits on screen, so every device sees about the same. */
const VISIBLE = { width: 1150, height: 640 };
const SHOT_RADIUS = 8;

const RING_RADIUS = 30;
const RING_COLOR = 0xffe45c;
/** Shown instead while the wait is for an overheated module. */
const RING_HOT = 0xff6a5c;
/** Waits shorter than this many seconds pass too quickly for a ring to help. */
const RING_SHORTEST = 0.5;

const NUMBER_LIFE = 0.8;
/** Hits on one dummy within this time add up into a single number. */
const NUMBER_MERGE = 0.25;
const MAX_NUMBERS = 48;

interface FloatingNumber {
  text: BitmapText;
  dummy: number;
  burn: boolean;
  total: number;
  age: number;
}

export class RangeView {
  private readonly app: Application;
  private readonly range: FiringRange;
  private readonly world = new Container();
  private readonly textures: Texture[] = [];
  private readonly player: Sprite;
  private readonly flash: Sprite;
  private readonly ring = new Graphics();
  /** Bursts outwards when a shot the ring was counting down to leaves. */
  private readonly release = new Graphics();
  private ringShown = false;
  private readonly dummies: Sprite[];
  /** Fades from 1 after each hit. */
  private readonly struck: number[];
  private readonly shots: Particle[];
  private readonly shotLayer: ParticleContainer;
  private readonly numbers: FloatingNumber[] = [];

  private constructor(app: Application, range: FiringRange) {
    this.app = app;
    this.range = range;

    const keep = (texture: Texture) => {
      this.textures.push(texture);
      return texture;
    };
    const shot = keep(glowDot('#ffffff', SHOT_RADIUS));
    this.shotLayer = new ParticleContainer({
      dynamicProperties: { position: true, vertex: true, color: true },
      blendMode: 'add',
    });
    this.shots = Array.from(
      { length: range.projectiles.limit },
      () => new Particle({ texture: shot, anchorX: 0.5, anchorY: 0.5, x: OFFSCREEN }),
    );
    this.shotLayer.addParticle(...this.shots);

    const sized = new Map<number, Texture>();
    this.dummies = range.dummies.map(({ radius }) => {
      let texture = sized.get(radius);
      if (!texture) sized.set(radius, (texture = keep(glowShape(DUMMY, radius, polygon(8)))));
      return centered(texture);
    });
    this.struck = range.dummies.map(() => 0);
    this.player = centered(keep(glowShape(PLAYER, 16, [[1.1, 0], [-0.8, 0.8], [-0.4, 0], [-0.8, -0.8]])));
    this.flash = centered(keep(glowDot('#ffe45c', 16)));
    this.flash.blendMode = 'add';
    this.flash.alpha = 0;

    this.release.circle(0, 0, RING_RADIUS).stroke({ width: 4, color: RING_COLOR });
    this.release.alpha = 0;

    this.world.addChild(floor(), ...this.dummies, this.shotLayer, this.ring, this.release, this.player, this.flash);
    app.stage.addChild(this.world);
  }

  static async create(parent: HTMLElement, range: FiringRange): Promise<RangeView> {
    return new RangeView(await createApp(parent, GROUND), range);
  }

  /** Where the player is on screen, for aiming with the mouse. */
  playerOnScreen(): { x: number; y: number } {
    const at = this.world.toGlobal({ x: this.range.player.x, y: this.range.player.y });
    const frame = this.app.canvas.getBoundingClientRect();
    return { x: at.x + frame.left, y: at.y + frame.top };
  }

  /** Takes note of what one simulation step did. */
  record({ fired, damage }: StepResult): void {
    if (fired) {
      this.flash.alpha = 1;
      if (this.ringShown) this.release.alpha = 1;
      this.ringShown = false;
    }
    for (const event of damage) {
      if (!event.burn) this.struck[event.dummy] = 1;
      this.addNumber(event.dummy, event.damage, event.burn);
    }
  }

  /** `ahead` is how far past the last step to draw; `elapsed` is since the last picture. Both in seconds. */
  draw(ahead: number, elapsed: number): void {
    const { player, dummies, projectiles } = this.range;
    this.player.position.set(player.x, player.y);
    this.player.rotation = player.aim;
    this.flash.position.set(player.x + Math.cos(player.aim) * 20, player.y + Math.sin(player.aim) * 20);
    this.flash.alpha = Math.max(0, this.flash.alpha - elapsed * 14);

    this.drawRing(ahead, elapsed);

    this.dummies.forEach((sprite, i) => {
      this.struck[i] = Math.max(0, this.struck[i] - elapsed * 7);
      sprite.position.set(dummies[i].x, dummies[i].y);
      sprite.scale.set((1 + this.struck[i] * 0.12) / TEXTURE_SCALE);
      sprite.tint = dummies[i].burning > 0.5 ? 0xffb066 : 0xffffff;
    });

    this.shots.forEach((p, i) => {
      if (i >= projectiles.count) return void (p.x = OFFSCREEN);
      p.x = projectiles.x[i] + projectiles.vx[i] * ahead;
      p.y = projectiles.y[i] + projectiles.vy[i] * ahead;
      // Harder hitting shots look bigger.
      p.scaleX = p.scaleY = Math.min(2.6, 0.55 + Math.sqrt(projectiles.damage[i]) * 0.11) / TEXTURE_SCALE;
      p.tint = projectiles.burn[i] > 0 ? BURNING_SHOT : SHOT;
    });

    this.drawNumbers(elapsed);
    this.follow();
    this.app.render();
  }

  destroy(): void {
    this.app.destroy({ removeView: true }, { children: true });
    for (const texture of this.textures) texture.destroy(true);
  }

  /** Fills a ring around the player, reaching full as the next shot leaves. */
  private drawRing(ahead: number, elapsed: number): void {
    const { player, forecast, gun } = this.range;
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

  private addNumber(dummy: number, damage: number, burn: boolean): void {
    let entry = this.numbers.find((n) => n.dummy === dummy && n.burn === burn && n.age < (burn ? 0.5 : NUMBER_MERGE));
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
      entry = { text, dummy, burn, total: 0, age: 0 };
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
      const d = this.range.dummies[n.dummy];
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
    const scale = Math.max(width / VISIBLE.width, height / VISIBLE.height);
    const place = (at: number, screen: number, size: number) => {
      const shown = screen / scale;
      if (shown >= size) return (screen - size * scale) / 2;
      return -Math.max(0, Math.min(size - shown, at - shown / 2)) * scale;
    };
    this.world.scale.set(scale);
    this.world.position.set(
      place(this.range.player.x, width, RANGE_SIZE.width),
      place(this.range.player.y, height, RANGE_SIZE.height),
    );
  }
}

function centered(texture: Texture): Sprite {
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.scale.set(1 / TEXTURE_SCALE);
  return sprite;
}

function polygon(sides: number): [number, number][] {
  return Array.from({ length: sides }, (_, i) => {
    const angle = ((i + 0.5) / sides) * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)];
  });
}

function floor(): Graphics {
  const { width, height } = RANGE_SIZE;
  const g = new Graphics();
  for (let x = 100; x < width; x += 100) g.moveTo(x, 0).lineTo(x, height);
  for (let y = 100; y < height; y += 100) g.moveTo(0, y).lineTo(width, y);
  g.stroke({ width: 2, color: FLOOR_LINE });
  return g.rect(0, 0, width, height).stroke({ width: 4, color: WALL });
}
