import { Sprite, Texture } from 'pixi.js';

/** More than any screen shows from the player to its edge. */
const REACH = 1300;
/** World units to a pixel. Light has soft edges, so this few are enough, and a phone can redraw them every frame. */
const COARSE = 16;
const SIZE = Math.ceil((REACH * 2) / COARSE);
const NIGHT = 'rgba(5, 4, 9, 0.95)';
const GLOW = 64;

export interface Light {
  x: number;
  y: number;
  radius: number;
}

/** Hides everything around the player that nothing lights up. */
export class Darkness {
  readonly sprite: Sprite;
  private readonly context: CanvasRenderingContext2D;
  private readonly texture: Texture;
  private readonly glow: HTMLCanvasElement;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    this.context = canvas.getContext('2d')!;
    this.glow = glow();
    this.texture = Texture.from(canvas, true);
    this.sprite = new Sprite(this.texture);
    this.sprite.anchor.set(0.5);
    this.sprite.setSize(REACH * 2);
  }

  draw(middle: { x: number; y: number }, lights: readonly Light[]): void {
    const { context } = this;
    this.sprite.position.set(middle.x, middle.y);
    context.globalCompositeOperation = 'copy';
    context.fillStyle = NIGHT;
    context.fillRect(0, 0, SIZE, SIZE);
    context.globalCompositeOperation = 'destination-out';
    for (const { x, y, radius } of lights) {
      const across = (radius * 2) / COARSE;
      context.drawImage(this.glow, (x - middle.x + REACH - radius) / COARSE, (y - middle.y + REACH - radius) / COARSE, across, across);
    }
    this.texture.source.update();
  }

  destroy(): void {
    this.texture.destroy(true);
  }
}

/** Bright all the way through, and soft only at the edge. */
function glow(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = GLOW;
  const context = canvas.getContext('2d')!;
  const half = GLOW / 2;
  const fade = context.createRadialGradient(half, half, 0, half, half, half);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.6, '#fff');
  fade.addColorStop(1, '#fff0');
  context.fillStyle = fade;
  context.fillRect(0, 0, GLOW, GLOW);
  return canvas;
}
