// Lets PixiJS run on pages whose security policy forbids building code from strings.
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Particle, ParticleContainer, Sprite, Texture } from 'pixi.js';
import type { StressWorld } from '../sim/combat/stress-world.ts';

const GROUND = 0x0c0a10;
const FLOOR_LINE = 0x1d1727;
const ENEMY = '#ff4f7b';
const SHOT = '#ffe45c';
const PLAYER = '#5cf2d6';
/** Textures are drawn larger than shown, so they stay sharp on dense screens. */
const TEXTURE_SCALE = 2;
const OFFSCREEN = -10_000;

export class StressView {
  private readonly app: Application;
  private readonly scene = new Container();
  private readonly player: Sprite;
  private readonly textures: { enemy: Texture; shot: Texture };
  private enemies: Particle[] = [];
  private shots: Particle[] = [];
  private world: StressWorld | null = null;
  private layers: Container[] = [];

  private constructor(app: Application) {
    this.app = app;
    this.textures = {
      enemy: glowShape(ENEMY, 13, [[1, 0], [-0.75, 0.75], [-0.35, 0], [-0.75, -0.75]]),
      shot: glowDot(SHOT, 6),
    };
    this.player = new Sprite(glowShape(PLAYER, 18, [[1, 0], [0, 1], [-1, 0], [0, -1]]));
    this.player.anchor.set(0.5);
    this.player.scale.set(1 / TEXTURE_SCALE);
    app.stage.addChild(this.scene);
    app.renderer.on('resize', () => this.fit());
  }

  static async create(parent: HTMLElement): Promise<StressView> {
    const app = new Application();
    await app.init({
      background: GROUND,
      preference: 'webgl',
      resizeTo: parent,
      resolution: Math.min(window.devicePixelRatio, 2),
      autoDensity: true,
      autoStart: false,
    });
    parent.append(app.canvas);
    return new StressView(app);
  }

  show(world: StressWorld): void {
    for (const layer of this.layers) layer.destroy({ children: true });
    this.world = world;
    const enemyLayer = new ParticleContainer({ dynamicProperties: { position: true, rotation: true } });
    const shotLayer = new ParticleContainer({ dynamicProperties: { position: true }, blendMode: 'add' });
    this.enemies = fill(enemyLayer, this.textures.enemy, world.load.enemies);
    this.shots = fill(shotLayer, this.textures.shot, world.load.projectiles);
    this.layers = [floor(world), shotLayer, enemyLayer];
    this.scene.removeChildren();
    this.scene.addChild(...this.layers, this.player);
    this.fit();
  }

  /** `ahead` is how far, in seconds, the picture runs past the last simulation step. */
  draw(ahead: number): void {
    if (!this.world) return;
    const { enemies, projectiles, player } = this.world;
    this.enemies.forEach((p, i) => {
      if (i >= enemies.count) return void (p.x = OFFSCREEN);
      p.x = enemies.x[i] + enemies.vx[i] * ahead;
      p.y = enemies.y[i] + enemies.vy[i] * ahead;
      p.rotation = Math.atan2(player.y - enemies.y[i], player.x - enemies.x[i]);
    });
    this.shots.forEach((p, i) => {
      if (i >= projectiles.count) return void (p.x = OFFSCREEN);
      p.x = projectiles.x[i] + projectiles.vx[i] * ahead;
      p.y = projectiles.y[i] + projectiles.vy[i] * ahead;
    });
    this.player.position.set(player.x, player.y);
    this.app.render();
  }

  private fit(): void {
    if (!this.world) return;
    const { width, height } = this.app.screen;
    const scale = Math.min(width / this.world.width, height / this.world.height);
    this.scene.scale.set(scale);
    this.scene.position.set((width - this.world.width * scale) / 2, (height - this.world.height * scale) / 2);
  }
}

function fill(layer: ParticleContainer, texture: Texture, count: number): Particle[] {
  const particles = Array.from({ length: count }, () => {
    const scale = 1 / TEXTURE_SCALE;
    return new Particle({ texture, anchorX: 0.5, anchorY: 0.5, scaleX: scale, scaleY: scale, x: OFFSCREEN });
  });
  layer.addParticle(...particles);
  return particles;
}

function floor(world: StressWorld): Graphics {
  const g = new Graphics();
  for (let x = 0; x <= world.width; x += 100) g.moveTo(x, 0).lineTo(x, world.height);
  for (let y = 0; y <= world.height; y += 100) g.moveTo(0, y).lineTo(world.width, y);
  return g.stroke({ width: 3, color: FLOOR_LINE });
}

function canvas(size: number): CanvasRenderingContext2D {
  const element = document.createElement('canvas');
  element.width = element.height = size * TEXTURE_SCALE;
  const context = element.getContext('2d')!;
  context.scale(TEXTURE_SCALE, TEXTURE_SCALE);
  context.translate(size / 2, size / 2);
  return context;
}

function glowShape(color: string, radius: number, points: [number, number][]): Texture {
  const c = canvas(radius * 4);
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x * radius, y * radius);
  c.closePath();
  c.lineJoin = 'round';
  c.lineWidth = 2;
  c.strokeStyle = color;
  c.shadowColor = color;
  c.shadowBlur = radius * TEXTURE_SCALE * 0.7;
  c.fillStyle = `${color}40`;
  c.fill();
  c.stroke();
  return Texture.from(c.canvas);
}

function glowDot(color: string, radius: number): Texture {
  const c = canvas(radius * 2);
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, radius);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.3, color);
  gradient.addColorStop(1, `${color}00`);
  c.fillStyle = gradient;
  c.fillRect(-radius, -radius, radius * 2, radius * 2);
  return Texture.from(c.canvas);
}
