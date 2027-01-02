import type { Commands } from '../src/sim/combat/arena.ts';
import { channelState, Expedition } from '../src/sim/combat/expedition.ts';
import { FOES } from '../src/sim/content/bosses.ts';
import { CART, CHANNEL, ICE, LAIR_HEIGHT, PULSE, VALVE } from '../src/sim/content/expedition.ts';
import { TICKS_PER_SECOND } from '../src/sim/content/tuning.ts';

export interface Plan {
  /** How many zones to clear before leaving. */
  zones: number;
  /** Leaves at once when health drops to this. */
  careful?: number;
  /** Takes the part from every crate instead of a boost. */
  plain?: boolean;
  /** Takes the part from one crate in every so many. */
  partEvery?: number;
  /** Fights the boss once every crate is open. */
  boss?: boolean;
}

/** Modules this near are worth a detour. */
const DETOUR = 350;

/** Heads for each crate in turn and then for an exit, picking up modules and keeping away from enemies. */
export function explore(run: Expedition, { zones, careful = 40, plain = false, partEvery = Infinity, boss = false }: Plan, maxSeconds = 600): Expedition {
  let opened = 0;
  for (let i = 0; i < maxSeconds * TICKS_PER_SECOND && run.outcome === 'out there'; i++) {
    if (run.offer) run.choose(plain || ++opened % partEvery === 0 ? null : Math.floor(run.seconds) % run.offer.choices.length);
    run.step(run.boss?.awake && boss ? duel(run) : towards(run, run.health <= careful ? null : zones, boss));
  }
  return run;
}

function towards(run: Expedition, zones: number | null, boss: boolean): Commands {
  const { player, enemies } = run;
  const far = (p: { x: number; y: number }) => Math.hypot(p.x - player.x, p.y - player.y);
  const crate = zones === null ? undefined : run.crates.filter((c) => !c.open && c.zone < zones).sort((a, b) => b.y - a.y)[0];
  const module = run.pickups.filter((p) => p.kind === 'module' && far(p) < DETOUR).sort((a, b) => far(a) - far(b))[0];
  // Nests are cleared along the way, from a little distance.
  const nest = zones === null ? undefined : run.nestsLeft.filter((n) => run.zoneAt(n.y) < zones).sort((a, b) => b.y - a.y)[0];
  const valve = zones === null ? undefined : run.valvesLeft.filter((v) => v.zone < zones).sort((a, b) => b.y - a.y)[0];
  const next = [crate, nest, valve].filter((s) => s !== undefined).sort((a, b) => b.y - a.y)[0];
  if (nest && next === nest && far(nest) < 190) return watchOut(run, circle(run, nest));
  const goal = (zones === null ? undefined : module) ?? next ?? (boss && zones !== null && !run.haul.boss ? { x: run.size.width / 2, y: LAIR_HEIGHT - 60 } : null) ?? [...run.exits].sort((a, b) => far(a) - far(b))[0];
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
  // Dodges about while turning a valve, but not away from it.
  if (next && next === valve && distance < VALVE.reach) {
    const back = (distance / VALVE.reach) ** 2 * 2;
    moveX += ((goal.x - player.x) / Math.max(1, distance)) * back;
    moveY += ((goal.y - player.y) / Math.max(1, distance)) * back;
  }
  return watchOut(run, { moveX, moveY });
}

/** Seconds before it notices a mark on the ground, about as long as a person takes. */
const NOTICES = 0.3;

/** The way out of every mark that is about to go off, as close as it can be to where it was going. */
function sidestep(run: Expedition, { moveX, moveY }: Commands): Commands {
  const { player, speed, size } = run;
  const marks = run.marks.filter((m) => m.damage > 0 && m.fuse - m.left > NOTICES && Math.hypot(player.x - m.x, player.y - m.y) < m.radius + speed * m.left + 20);
  if (marks.length === 0) return { moveX, moveY };
  const length = Math.max(1, Math.hypot(moveX, moveY));
  const wanted = { moveX: moveX / length, moveY: moveY / length };
  let best = { cost: Infinity, ...wanted };
  for (let i = -1; i <= DIRECTIONS; i++) {
    const angle = (i / DIRECTIONS) * Math.PI * 2;
    const way = i < 0 ? wanted : i === DIRECTIONS ? { moveX: 0, moveY: 0 } : { moveX: Math.cos(angle), moveY: Math.sin(angle) };
    let cost = Math.hypot(way.moveX - wanted.moveX, way.moveY - wanted.moveY);
    for (const { x, y, radius, left } of marks) {
      // On ice, some of how it was moving is left for a while.
      const slid = run.level.ice ? (1 - Math.exp(-ICE.grip * left)) / ICE.grip : 0;
      const at = {
        x: player.x + way.moveX * speed * left + (run.moving.x - way.moveX * speed) * slid,
        y: player.y + way.moveY * speed * left + (run.moving.y - way.moveY * speed) * slid,
      };
      const inside = radius + 12 - Math.hypot(at.x - x, at.y - y);
      if (inside > 0) cost += 10 + inside / 10;
      if (at.x < 20 || at.x > size.width - 20) cost += 5;
      for (const w of run.wrecks) if (Math.hypot((player.x + at.x) / 2 - w.x, (player.y + at.y) / 2 - w.y) < w.radius + 15) cost += 6;
    }
    if (cost < best.cost) best = { cost, ...way };
  }
  return best;
}

/** Keeps out of whatever is about to blow up, and waits at hot channels. */
function watchOut(run: Expedition, wanted: Commands): Commands {
  const { player, channels, carts, wrecks, waves, speed } = run;
  let { moveX, moveY } = sidestep(run, wanted);
  for (const c of carts) {
    const ahead = (player.x - c.x) * Math.cos(c.angle) + (player.y - c.y) * Math.sin(c.angle);
    const aside = (player.y - c.y) * Math.cos(c.angle) - (player.x - c.x) * Math.sin(c.angle);
    if (ahead < -CART.length - 60 || ahead > c.way + 60 || Math.abs(aside) > CART.radius + 45) continue;
    const side = aside < 0 ? -1 : 1;
    moveX += -Math.sin(c.angle) * side * 4;
    moveY += Math.cos(c.angle) * side * 4;
  }
  for (const w of wrecks) {
    // Around whatever it is about to walk into.
    const [toX, toY] = [w.x - player.x, w.y - player.y];
    const gap = Math.hypot(toX, toY);
    if (gap > w.radius + 40 || toX * moveX + toY * moveY <= 0) continue;
    const side = moveY * toX - moveX * toY > 0 ? 1 : -1;
    moveX += (-toY / gap) * side;
    moveY += (toX / gap) * side;
  }
  for (const { x, y } of waves) {
    // Into the gap before it gets here.
    if (y > player.y + 30 || Math.abs(player.x - x) < PULSE.gap / 2 - 45) continue;
    moveX = Math.sign(x - player.x) * 5;
    moveY = 1;
  }
  for (const c of channels) {
    const gap = c.y - player.y;
    const half = CHANNEL.height / 2;
    if (Math.abs(gap) > half + 40) continue;
    const left = CHANNEL.safe - c.clock;
    const inside = Math.abs(gap) < half;
    // The rest of the way across, or else back the way it came.
    if (inside) moveY = channelState(c) === 'safe' && Math.abs(moveY) > 0.1 ? Math.sign(moveY) : gap > 0 ? -1 : 1;
    else if (left < (CHANNEL.height + 60) / speed && Math.sign(moveY) === Math.sign(gap)) moveY = -Math.sign(gap) * 0.3;
  }
  return { moveX, moveY };
}

/** Walks around something it is shooting at. */
function circle({ player }: Expedition, { x, y }: { x: number; y: number }): Commands {
  const angle = Math.atan2(player.y - y, player.x - x) + 0.4;
  return { moveX: x + Math.cos(angle) * 160 - player.x, moveY: y + Math.sin(angle) * 160 - player.y };
}

/** How far around it looks for a safer spot. */
const DIRECTIONS = 12;
/** Seconds ahead it thinks. */
const LOOK_AHEAD = [0.15, 0.35, 0.6];

/** Keeps its distance from the boss, and goes wherever the least is about to hit it. */
function duel(run: Expedition): Commands {
  const { player, enemies, enemyShots, marks, boss, speed, size } = run;
  const body = boss!.body;
  let best = { cost: Infinity, moveX: 0, moveY: 0 };
  const near = enemyShots.filter((s) => Math.hypot(s.x - player.x, s.y - player.y) < 260);
  const crowd = enemies.filter((e) => e !== body && Math.hypot(e.x - player.x, e.y - player.y) < 260);
  for (let i = 0; i <= DIRECTIONS; i++) {
    const angle = (i / DIRECTIONS) * Math.PI * 2;
    const [moveX, moveY] = i === DIRECTIONS ? [0, 0] : [Math.cos(angle), Math.sin(angle)];
    let cost = 0;
    const toBody = Math.hypot(body.x - player.x, body.y - player.y) || 1;
    const pull = (boss!.breath?.pull ?? 0) / toBody;
    // On ice, some of how it was moving is left for a while.
    const [slideX, slideY] = run.level.ice ? [run.moving.x - moveX * speed, run.moving.y - moveY * speed] : [0, 0];
    for (const t of LOOK_AHEAD) {
      const slid = (1 - Math.exp(-ICE.grip * t)) / ICE.grip;
      const x = slideX * slid + player.x + (moveX * speed + (body.x - player.x) * pull) * t;
      const y = slideY * slid + player.y + (moveY * speed + (body.y - player.y) * pull) * t;
      for (const s of near) if (Math.hypot(s.x + s.vx * t - x, s.y + s.vy * t - y) < 32) cost += 3;
      for (const m of marks) if (m.left > t - 0.1 && Math.hypot(m.x - x, m.y - y) < m.radius + 8) cost += 4 / (0.3 + m.left);
      for (const e of crowd) {
        const gap = Math.hypot(e.x + e.vx * t - x, e.y + e.vy * t - y) - e.radius;
        if (gap < 45) cost += (FOES[e.kind].touchDamage / 4) * (1 - gap / 90);
      }
      if (boss!.beams) {
        const { angle: from, arms, turn, aim, width } = boss!.beams;
        for (let arm = 0; arm < arms; arm++) {
          const way = from + (arm / arms) * Math.PI * 2 + turn * Math.max(0, t - aim);
          const ahead = (x - body.x) * Math.cos(way) + (y - body.y) * Math.sin(way);
          const aside = Math.abs((y - body.y) * Math.cos(way) - (x - body.x) * Math.sin(way));
          if (ahead > 0 && aside < width / 2 + 60) cost += 5 * (1 - aside / 150);
        }
      }
      if (boss!.rush) {
        // Beside the way it is about to go.
        const { angle: way } = boss!.rush;
        const ahead = (x - body.x) * Math.cos(way) + (y - body.y) * Math.sin(way);
        const aside = Math.abs((x - body.x) * -Math.sin(way) + (y - body.y) * Math.cos(way));
        if (ahead > -60 && aside < body.radius + 25) cost += 8 * (1 - aside / 150);
      }
      const away = Math.hypot(body.x - x, body.y - y) - body.radius;
      cost += away < 90 ? 5 : Math.abs(away - 200) / 150;
      // Corners are where runs end.
      const wall = Math.min(x, size.width - x, y);
      if (wall < 90) cost += (90 - wall) / 40;
      if (y > LAIR_HEIGHT - 30) cost += 6;
    }
    if (cost < best.cost) best = { cost, moveX, moveY };
  }
  return best;
}
