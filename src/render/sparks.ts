/** What a burst of sparks looks like. */
export interface Burst {
  x: number;
  y: number;
  count: number;
  color: number | string;
  /** Of the fastest, in pixels per second. */
  speed: number;
  /** Until the last of them is gone. */
  seconds: number;
  /** 1 is right for a small enemy. */
  size?: number;
  /** Most fly this way if given, or else all around. */
  toward?: number;
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: number | string;
  size: number;
  age: number;
  seconds: number;
}

/** How quickly sparks slow down. */
const DRAG = 3.2;
/** How much of their speed goes the way a burst is blown. */
const BLOWN = 0.55;

/** Every spark in the air. Once there are too many, new ones take the place of the oldest. */
export class Sparks {
  readonly all: (Spark | null)[];
  private next = 0;
  private readonly random: () => number;

  constructor(most: number, random: () => number = Math.random) {
    this.all = Array.from({ length: most }, () => null);
    this.random = random;
  }

  add({ x, y, count, color, speed, seconds, size = 1, toward }: Burst): void {
    for (let i = 0; i < Math.min(count, this.all.length); i++) {
      // Evenly spread, so that even a few look like a burst.
      const angle = ((i + this.random()) / count) * Math.PI * 2;
      const pace = speed * (0.35 + this.random() * 0.65);
      const around = toward === undefined ? 1 : 1 - BLOWN;
      const blown = toward === undefined ? 0 : pace * BLOWN;
      this.all[this.next] = {
        x, y, color, age: 0,
        vx: Math.cos(angle) * pace * around + Math.cos(toward ?? 0) * blown,
        vy: Math.sin(angle) * pace * around + Math.sin(toward ?? 0) * blown,
        size: size * (0.6 + this.random() * 0.6),
        seconds: seconds * (0.5 + this.random() * 0.5),
      };
      this.next = (this.next + 1) % this.all.length;
    }
  }

  step(elapsed: number): void {
    const slowing = Math.exp(-DRAG * elapsed);
    this.all.forEach((s, i) => {
      if (!s) return;
      s.age += elapsed;
      if (s.age >= s.seconds) return void (this.all[i] = null);
      s.x += s.vx * elapsed;
      s.y += s.vy * elapsed;
      s.vx *= slowing;
      s.vy *= slowing;
    });
  }
}

/** Seconds of slow motion, and how slow at first. */
export interface SlowMotion {
  seconds: number;
  pace: number;
}

/** How fast time passes this long after slow motion began. It picks up over the second half. */
export function paceAfter(since: number, { seconds, pace }: SlowMotion): number {
  const share = since / seconds;
  return share >= 1 ? 1 : share <= 0.5 ? pace : pace + (1 - pace) * (share - 0.5) * 2;
}
