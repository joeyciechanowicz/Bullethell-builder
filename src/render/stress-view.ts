import { type Application, Container, Graphics, Particle, ParticleContainer, Sprite, type Texture } from 'pixi.js';
import type { StressWorld } from '../sim/combat/stress-world.ts';
import { createApp } from './app.ts';
import { glowDot, glowShape, TEXTURE_SCALE } from './textures.ts';

const GROUND = 0x0c0a10;
const FLOOR_LINE = 0x1d1727;
const ENEMY = '#ff4f7b';
const SHOT = '#ffe45c';
const PLAYER = '#5cf2d6';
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
    const app = await createApp(parent, GROUND);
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
