import { ARENA_SIZE, type Commands } from '../src/sim/combat/arena.ts';
import { HordeFight } from '../src/sim/combat/horde-fight.ts';
import type { HordeSetup } from '../src/sim/content/enemies.ts';
import { MODULES } from '../src/sim/content/modules.ts';
import { PROJECTILE_LIMIT, TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';
import type { Build, Suit } from '../src/sim/pipeline/types.ts';

/** Plays simply but sensibly: backs away from whatever is close, and shoots the nearest. */
export function bot(fight: HordeFight, reach: number): Commands {
  const { player, enemies } = fight;
  let nearest = Infinity;
  let aim = player.aim;
  let moveX = 0;
  let moveY = 0;
  for (const e of enemies) {
    const dx = e.x - player.x;
    const dy = e.y - player.y;
    const gap = Math.hypot(dx, dy) - e.radius;
    if (gap < nearest) {
      nearest = gap;
      aim = Math.atan2(dy, dx);
    }
    if (gap > 260 || e.kind === 'shooter') continue;
    const fear = (e.radius / 10) * (1 - gap / 260) ** 2 / Math.max(1, Math.hypot(dx, dy));
    moveX -= dx * fear;
    moveY -= dy * fear;
  }
  // Closes in on enemies that won't come any nearer.
  if (nearest > reach * 0.8 && nearest < Infinity) {
    moveX += Math.cos(aim);
    moveY += Math.sin(aim);
  }
  // Stays out of corners by circling.
  const outX = (player.x - ARENA_SIZE.width / 2) / (ARENA_SIZE.width / 2);
  const outY = (player.y - ARENA_SIZE.height / 2) / (ARENA_SIZE.height / 2);
  moveX += -outX * Math.abs(outX) * 1.5 - outY * 0.7;
  moveY += -outY * Math.abs(outY) * 1.5 + outX * 0.7;
  return { moveX, moveY, aim, fire: nearest < reach * 1.3 };
}

export function fight(build: Build, suit: Suit, setup: HordeSetup, seed = 1, maxSeconds = 150, play = bot): HordeFight {
  const f = new HordeFight(build, MODULES, suit, PROJECTILE_LIMIT.laptop, setup, seed);
  const long = build.placements.some((p) => p.module === 'long-barrel');
  for (let i = 0; i < maxSeconds * TICKS_PER_SECOND && f.outcome === 'fighting'; i++) f.step(play(f, long ? 480 : 220));
  return f;
}
