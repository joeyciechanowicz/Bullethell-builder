import { Texture } from 'pixi.js';

/** Textures are drawn larger than shown, so they stay sharp on dense screens. */
export const TEXTURE_SCALE = 2;

function canvas(size: number): CanvasRenderingContext2D {
  const element = document.createElement('canvas');
  element.width = element.height = size * TEXTURE_SCALE;
  const context = element.getContext('2d')!;
  context.scale(TEXTURE_SCALE, TEXTURE_SCALE);
  context.translate(size / 2, size / 2);
  return context;
}

export function glowShape(color: string, radius: number, points: [number, number][]): Texture {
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

/** A white streak pointing right, to be tinted. */
export function streak(length: number, width: number): Texture {
  const c = canvas(length);
  const gradient = c.createLinearGradient(-length / 2, 0, length / 2, 0);
  gradient.addColorStop(0, '#ffffff00');
  gradient.addColorStop(0.75, '#ffffff');
  c.strokeStyle = gradient;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.moveTo(-length / 2 + width, 0);
  c.lineTo(length / 2 - width, 0);
  c.stroke();
  return Texture.from(c.canvas);
}

export function glowDot(color: string, radius: number): Texture {
  const c = canvas(radius * 2);
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, radius);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.3, color);
  gradient.addColorStop(1, `${color}00`);
  c.fillStyle = gradient;
  c.fillRect(-radius, -radius, radius * 2, radius * 2);
  return Texture.from(c.canvas);
}
