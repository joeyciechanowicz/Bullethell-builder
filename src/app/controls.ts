import type { Commands } from '../sim/combat/arena.ts';
import { readStick, STICK_REACH } from './stick.ts';

const MOVES: Record<string, [number, number]> = {
  KeyW: [0, -1],
  KeyA: [-1, 0],
  KeyS: [0, 1],
  KeyD: [1, 0],
  ArrowUp: [0, -1],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowRight: [1, 0],
};

interface Stick {
  pointerId: number;
  center: { x: number; y: number };
  thumb: { x: number; y: number };
  element: HTMLElement;
}

/**
 * Turns keys, thumbs and the mouse into the same commands. A stick appears wherever the
 * arena is pressed, so either hand will do.
 */
export class Controls {
  private readonly surface: HTMLElement;
  private readonly stop = new AbortController();
  private readonly keys = new Set<string>();
  private stick: Stick | null = null;

  constructor(surface: HTMLElement) {
    this.surface = surface;
    const { signal } = this.stop;
    const on = <K extends keyof WindowEventMap>(type: K, listener: (e: WindowEventMap[K]) => void) =>
      addEventListener(type, listener, { signal });

    surface.addEventListener('pointerdown', (e) => this.press(e), { signal });
    surface.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    on('pointermove', (e) => this.drag(e));
    on('pointerup', (e) => this.release(e));
    on('pointercancel', (e) => this.release(e));
    on('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !(e.code in MOVES)) return;
      this.keys.add(e.code);
      e.preventDefault();
    });
    on('keyup', (e) => void this.keys.delete(e.code));
    // Keys released in another window never report it.
    on('blur', () => this.letGo());
  }

  read(): Commands {
    let moveX = 0;
    let moveY = 0;
    for (const key of this.keys) {
      moveX += MOVES[key][0];
      moveY += MOVES[key][1];
    }
    if (this.stick) {
      const { center, thumb } = this.stick;
      const reading = readStick(center.x, center.y, thumb.x, thumb.y);
      moveX += reading.x;
      moveY += reading.y;
    }
    return { moveX, moveY };
  }

  destroy(): void {
    this.stop.abort();
    this.letGo();
  }

  private press(e: PointerEvent): void {
    if (this.stick || e.button !== 0) return;
    const at = { x: e.clientX, y: e.clientY };
    const element = document.createElement('div');
    element.className = 'stick';
    element.append(document.createElement('i'));
    element.style.left = `${at.x}px`;
    element.style.top = `${at.y}px`;
    this.surface.append(element);
    this.stick = { pointerId: e.pointerId, center: at, thumb: at, element };
  }

  private drag(e: PointerEvent): void {
    const { stick } = this;
    if (stick?.pointerId !== e.pointerId) return;
    stick.thumb = { x: e.clientX, y: e.clientY };
    const dx = stick.thumb.x - stick.center.x;
    const dy = stick.thumb.y - stick.center.y;
    const shown = Math.min(1, STICK_REACH / (Math.hypot(dx, dy) || 1));
    (stick.element.firstElementChild as HTMLElement).style.transform = `translate(${dx * shown}px, ${dy * shown}px)`;
  }

  private release(e: PointerEvent): void {
    if (this.stick?.pointerId === e.pointerId) this.dropStick();
  }

  private letGo(): void {
    this.keys.clear();
    this.dropStick();
  }

  private dropStick(): void {
    this.stick?.element.remove();
    this.stick = null;
  }
}
