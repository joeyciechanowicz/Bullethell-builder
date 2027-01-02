import { Container, Sprite, Texture } from 'pixi.js';
import { type IconName, ICONS } from '../icons.ts';

/** Pixels across in memory. The largest on screen are about this big on a sharp phone. */
const SIZE = 96;
/** Room for lines that run along the edge, in units of the picture. */
const MARGIN = 2;

/** Pictures from `src/icons.ts` that can be somewhere else in every frame. Each is drawn once, so even 50 cost little. */
export class IconLayer {
  readonly container = new Container();
  private readonly textures = new Map<IconName, Texture>();
  private used = 0;

  /** Call before putting any in a new frame. */
  clear(): void {
    for (const sprite of this.container.children) sprite.visible = false;
    this.used = 0;
  }

  /** `size` is across the square of 24 it is drawn in. */
  put(icon: IconName, x: number, y: number, size: number, color: number, alpha = 1): void {
    let sprite = this.container.children[this.used++] as Sprite | undefined;
    if (!sprite) {
      sprite = new Sprite();
      sprite.anchor.set(0.5);
      this.container.addChild(sprite);
    }
    sprite.texture = this.texture(icon);
    sprite.visible = true;
    sprite.position.set(x, y);
    sprite.scale.set((size * (24 + MARGIN * 2)) / 24 / SIZE);
    sprite.tint = color;
    sprite.alpha = alpha;
  }

  destroy(): void {
    for (const texture of this.textures.values()) texture.destroy(true);
  }

  private texture(icon: IconName): Texture {
    const known = this.textures.get(icon);
    if (known) return known;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const context = canvas.getContext('2d')!;
    context.scale(SIZE / (24 + MARGIN * 2), SIZE / (24 + MARGIN * 2));
    context.translate(MARGIN, MARGIN);
    context.lineWidth = 2.2;
    context.lineCap = context.lineJoin = 'round';
    context.strokeStyle = '#fff';
    context.stroke(new Path2D(ICONS[icon]));
    const texture = Texture.from(canvas, true);
    this.textures.set(icon, texture);
    return texture;
  }
}
