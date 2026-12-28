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
 * Turns keyboard, mouse and touch into the same commands. On touch, a stick appears under
 * each thumb wherever it lands: left half to move, right half to aim and fire. Without a
 * thumb aiming, the gun picks its own targets.
 */
export class Controls {
  private readonly surface: HTMLElement;
  private readonly stop = new AbortController();
  private readonly keys = new Set<string>();
  private readonly sticks = new Map<'move' | 'aim', Stick>();
  private mouse: { x: number; y: number } | null = null;
  private mouseFiring = false;
  private aim = 0;
  /** Follows whichever was used last. */
  private usesTouch = matchMedia('(pointer: coarse)').matches;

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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!(e.code in MOVES) && e.code !== 'Space') return;
      // Space on a focused button should press it, not fire.
      if (e.code === 'Space' && (e.target as Element).closest?.('button')) return;
      this.usesTouch = false;
      this.keys.add(e.code);
      e.preventDefault();
    });
    on('keyup', (e) => void this.keys.delete(e.code));
    // Keys released in another window never report it.
    on('blur', () => this.letGo());
  }

  /** `player` is where the player appears on screen, which the mouse aims away from. */
  read(player: { x: number; y: number }): Commands {
    let moveX = 0;
    let moveY = 0;
    for (const key of this.keys) {
      moveX += MOVES[key]?.[0] ?? 0;
      moveY += MOVES[key]?.[1] ?? 0;
    }
    let fire = this.mouseFiring || this.keys.has('Space');
    if (this.mouse) this.aim = Math.atan2(this.mouse.y - player.y, this.mouse.x - player.x);

    const move = this.sticks.get('move');
    if (move) {
      const reading = readStick(move.center.x, move.center.y, move.thumb.x, move.thumb.y);
      moveX += reading.x;
      moveY += reading.y;
    }
    const aim = this.sticks.get('aim');
    if (aim) {
      const reading = readStick(aim.center.x, aim.center.y, aim.thumb.x, aim.thumb.y);
      if (reading.push > 0) {
        this.aim = Math.atan2(reading.y, reading.x);
        fire = true;
      }
    }
    return { moveX, moveY, aim: this.usesTouch && !fire ? null : this.aim, fire };
  }

  destroy(): void {
    this.stop.abort();
    this.letGo();
  }

  private press(e: PointerEvent): void {
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      this.usesTouch = false;
      this.mouse = { x: e.clientX, y: e.clientY };
      this.mouseFiring = true;
      return;
    }
    this.usesTouch = true;
    this.mouse = null;
    const side = e.clientX < innerWidth / 2 ? 'move' : 'aim';
    if (this.sticks.has(side)) return;
    const at = { x: e.clientX, y: e.clientY };
    const element = document.createElement('div');
    element.className = `stick stick-${side}`;
    element.append(document.createElement('i'));
    element.style.left = `${at.x}px`;
    element.style.top = `${at.y}px`;
    this.surface.append(element);
    this.sticks.set(side, { pointerId: e.pointerId, center: at, thumb: at, element });
  }

  private drag(e: PointerEvent): void {
    if (e.pointerType === 'mouse') {
      this.usesTouch = false;
      this.mouse = { x: e.clientX, y: e.clientY };
      return;
    }
    for (const stick of this.sticks.values()) {
      if (stick.pointerId !== e.pointerId) continue;
      stick.thumb = { x: e.clientX, y: e.clientY };
      const dx = stick.thumb.x - stick.center.x;
      const dy = stick.thumb.y - stick.center.y;
      const shown = Math.min(1, STICK_REACH / (Math.hypot(dx, dy) || 1));
      (stick.element.firstElementChild as HTMLElement).style.transform = `translate(${dx * shown}px, ${dy * shown}px)`;
    }
  }

  private release(e: PointerEvent): void {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.mouseFiring = false;
      return;
    }
    for (const [side, stick] of this.sticks) {
      if (stick.pointerId !== e.pointerId) continue;
      stick.element.remove();
      this.sticks.delete(side);
    }
  }

  private letGo(): void {
    this.keys.clear();
    this.mouseFiring = false;
    for (const stick of this.sticks.values()) stick.element.remove();
    this.sticks.clear();
  }
}
