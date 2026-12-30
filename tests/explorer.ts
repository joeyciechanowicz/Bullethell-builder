import type { Commands } from '../src/sim/combat/arena.ts';
import { Expedition } from '../src/sim/combat/expedition.ts';
import { TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';

export interface Plan {
  /** How many zones to clear before leaving. */
  zones: number;
  /** Leaves at once when health drops to this. */
  careful?: number;
  /** Takes scrap instead of boosts. */
  plain?: boolean;
}

/** Modules this near are worth a detour. */
const DETOUR = 350;

/** Heads for each crate in turn and then for an exit, picking up modules and keeping away from enemies. */
export function explore(run: Expedition, { zones, careful = 40, plain = false }: Plan, maxSeconds = 600): Expedition {
  for (let i = 0; i < maxSeconds * TICKS_PER_SECOND && run.outcome === 'out there'; i++) {
    if (run.offer) run.choose(plain ? null : Math.floor(run.seconds) % run.offer.choices.length);
    run.step(towards(run, run.health <= careful ? null : zones));
  }
  return run;
}

function towards(run: Expedition, zones: number | null): Commands {
  const { player, enemies } = run;
  const far = (p: { x: number; y: number }) => Math.hypot(p.x - player.x, p.y - player.y);
  const crate = zones === null ? undefined : run.crates.filter((c) => !c.open && c.zone < zones).sort((a, b) => b.y - a.y)[0];
  const module = run.pickups.filter((p) => p.kind === 'module' && far(p) < DETOUR).sort((a, b) => far(a) - far(b))[0];
  const goal = (zones === null ? undefined : module) ?? crate ?? [...run.exits].sort((a, b) => far(a) - far(b))[0];
  const distance = far(goal);
  let moveX = distance > 12 ? (goal.x - player.x) / distance : 0;
  let moveY = distance > 12 ? (goal.y - player.y) / distance : 0;
  let crowd = 0;
  for (const e of enemies) {
    const dx = e.x - player.x;
    const dy = e.y - player.y;
    const gap = Math.hypot(dx, dy) - e.radius;
    if (gap > 200 || e.kind === 'shooter') continue;
    const fear = ((e.radius / 10) * (1 - gap / 200) ** 2) / Math.max(1, Math.hypot(dx, dy));
    moveX -= dx * fear;
    moveY -= dy * fear;
    crowd += fear;
  }
  // Circles while under pressure, so the gun has time to work.
  if (crowd > 0.002 && distance > 30) {
    const turn = player.x > run.size.width / 2 ? 1 : -1;
    moveX -= turn * 0.7;
  }
  return { moveX, moveY };
}
