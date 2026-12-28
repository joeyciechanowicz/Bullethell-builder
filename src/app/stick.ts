/** How far a thumb can push a stick, in screen pixels. */
export const STICK_REACH = 52;
const DEAD_ZONE = 0.18;

export interface StickReading {
  /** From -1 to 1 on each axis. */
  x: number;
  y: number;
  /** 0 at rest, 1 at full push. */
  push: number;
}

/** Reads a thumbstick, ignoring the small wobble of a resting thumb. */
export function readStick(centerX: number, centerY: number, thumbX: number, thumbY: number): StickReading {
  const dx = thumbX - centerX;
  const dy = thumbY - centerY;
  const distance = Math.hypot(dx, dy);
  const raw = Math.min(1, distance / STICK_REACH);
  if (raw < DEAD_ZONE) return { x: 0, y: 0, push: 0 };
  // Start from zero at the edge of the dead zone, so slow movement stays possible.
  const push = (raw - DEAD_ZONE) / (1 - DEAD_ZONE);
  return { x: (dx / distance) * push, y: (dy / distance) * push, push };
}
