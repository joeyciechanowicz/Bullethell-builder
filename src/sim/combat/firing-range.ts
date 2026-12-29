import { TICKS_PER_SECOND } from '../content/tuning.ts';
import type { ModuleCatalog, Suit } from '../pipeline/types.ts';
import { Arena, burnOff, pace, thaw, type Commands, type DamageEvent, type Loadout, type StepResult } from './arena.ts';
import type { Target } from './projectiles.ts';

const WINDOW_SECONDS = 5;

export interface Dummy extends Target {
  /** Where it is based; moving dummies travel around this point. */
  readonly home: { x: number; y: number };
  readonly path?: { x: number; y: number; seconds: number };
  /** Burn damage still to come. */
  burning: number;
  damageTaken: number;
  chilled: number;
  /** How far along its path it is, in seconds at full speed. */
  travelled: number;
}

export const PLAYER_START = { x: 320, y: 600 };

function dummy(x: number, y: number, radius: number, path?: Dummy['path']): Dummy {
  return { x, y, radius, home: { x, y }, path, burning: 0, damageTaken: 0, chilled: 0, travelled: 0 };
}

/** Lone dummies at growing distances, a few that move, and a tight group. */
export function createDummies(): Dummy[] {
  const dummies = [
    dummy(480, 600, 24),
    dummy(660, 470, 24),
    dummy(860, 730, 24),
    dummy(1100, 600, 24),
    dummy(700, 200, 20, { x: 220, y: 0, seconds: 5 }),
    dummy(700, 1010, 20, { x: 320, y: 0, seconds: 4 }),
    dummy(1330, 600, 20, { x: 0, y: 320, seconds: 6 }),
  ];
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 4; column++) dummies.push(dummy(1600 + column * 50, 250 + row * 50, 18));
  }
  return dummies;
}

/** A place to try a gun: unbreakable dummies, and the same pipeline the bench test uses. */
export class FiringRange extends Arena {
  readonly dummies: Dummy[];
  /** Damage dealt to dummies so far, burn included. */
  totalDamage = 0;

  private readonly recent = new Float64Array(WINDOW_SECONDS * TICKS_PER_SECOND);
  private tick = 0;
  private firstHitAt = -1;

  constructor(loadout: Loadout, catalog: ModuleCatalog, suit: Suit, projectileLimit: number, dummies = createDummies()) {
    super(loadout, catalog, suit, projectileLimit, PLAYER_START);
    this.dummies = dummies;
  }

  /** Average over the last 5 seconds, or since the first hit if that was more recent. */
  get damagePerSecond(): number {
    if (this.firstHitAt === -1) return 0;
    const ticks = Math.min(this.recent.length, Math.max(TICKS_PER_SECOND, this.tick - this.firstHitAt));
    return (this.recent.reduce((a, b) => a + b, 0) / ticks) * TICKS_PER_SECOND;
  }

  step(commands: Commands): StepResult {
    this.recent[this.tick % this.recent.length] = 0;
    this.moveDummies();
    this.movePlayer(commands, this.dummies);
    const fired = this.runGun(this.dummies);

    const damage: DamageEvent[] = [];
    const deal = (target: Dummy, amount: number, burn: boolean) => {
      if (this.firstHitAt === -1) this.firstHitAt = this.tick;
      target.damageTaken += amount;
      this.totalDamage += amount;
      this.recent[this.tick % this.recent.length] += amount;
      damage.push({ target, damage: amount, burn });
    };
    this.projectiles.step(this.dummies, (hit) => {
      hit.target.burning += hit.burn;
      hit.target.chilled += hit.chill;
      deal(hit.target, hit.damage, false);
    });
    for (const d of this.dummies) if (d.burning > 0) deal(d, burnOff(d), true);

    this.tick++;
    return { fired, damage };
  }

  private moveDummies(): void {
    for (const d of this.dummies) {
      const speed = pace(d);
      thaw(d);
      if (!d.path) continue;
      d.travelled += speed / TICKS_PER_SECOND;
      const turn = (Math.PI * 2) / d.path.seconds;
      const angle = d.travelled * turn;
      const swing = Math.sin(angle);
      d.x = d.home.x + d.path.x * swing;
      d.y = d.home.y + d.path.y * swing;
      d.vx = d.path.x * Math.cos(angle) * turn * speed;
      d.vy = d.path.y * Math.cos(angle) * turn * speed;
    }
  }
}
