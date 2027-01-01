import { type Application, BitmapText, Container, Graphics } from 'pixi.js';
import { channelState, type Expedition, type ExpeditionStep, type Pickup } from '../sim/combat/expedition.ts';
import type { EnemyKind } from '../sim/content/enemies.ts';
import { BELT, CART, CHANNEL, CRATE_REACH, CRATE_SECONDS, DARK, EXIT_REACH, EXIT_SECONDS, LAIR_HEIGHT, PULSE, VALVE, VENT } from '../sim/content/expedition.ts';
import type { LevelId } from '../sim/content/levels.ts';
import type { Prize } from '../sim/content/loot.ts';
import { createRandom } from '../sim/random.ts';
import { STORY } from '../story.ts';
import { createApp } from './app.ts';
import { GROUND } from './arena-view.ts';
import { BattleView } from './battle-view.ts';
import { Darkness, type Light } from './darkness.ts';

/** One for each stretch. */
const COLORS: Readonly<Record<LevelId, readonly [number, number, number]>> = {
  plain: [0x5cf2d6, 0x6fd4ff, 0x9d9bff],
  nests: [0xffd08a, 0xff9a5c, 0xff6f5c],
  swarm: [0xffe45c, 0xffb03c, 0xff7ab8],
  ash: [0xb9b2c9, 0xffa07a, 0xff7a4a],
  pipes: [0x7fe0c8, 0x8fc8ff, 0xffb066],
  forge: [0xffb066, 0xff8a3c, 0xff5c3c],
  yard: [0xb0a8c8, 0x8fb0d8, 0xc9a08f],
  belts: [0x8fb0d8, 0xffd24f, 0xff9a5c],
  press: [0xc9b8ff, 0x9db4ff, 0xff8a9a],
  ice: [0xbfeaff, 0x8fd0ff, 0x7fa8ff],
  dark: [0x8f86c8, 0x7a6fb8, 0x6a5aa8],
  heart: [0xc88aff, 0xff7ab8, 0xff5c8a],
};
const LAIR = 0xff4a4a;
const CRATE = 0xffe45c;
const EXIT = 0x5cf2d6;
const MOLTEN = 0xff6a2c;
const BELT_COLOR = 0x8fb0d8;
const CART_COLOR = 0xffd24f;
const PRESS = 0xffa03c;
const SNOW = 0xe8f6ff;
const WAVE = 0xffa03c;
/** Shots in the air that light up what is around them. More would look no brighter. */
const MOST_LIGHTS = 90;
const VALVE_COLOR = 0x8fe8ff;
const SCRAP = 0xb9b2c9;
const CORE = 0xff5c8a;
export const TIER_COLORS: Readonly<Record<Prize['tier'], number>> = { common: 0xd8d2e6, rare: 0x6fb4ff, epic: 0xd58cff, legendary: 0xffb02e };
/** How a find shows from afar: a beam of light this high and wide. */
const BEAMS: Readonly<Record<Exclude<Prize['tier'], 'common'>, { height: number; width: number; wave: number; sparks: number }>> = {
  rare: { height: 110, width: 7, wave: 90, sparks: 12 },
  epic: { height: 210, width: 11, wave: 160, sparks: 28 },
  legendary: { height: 340, width: 18, wave: 260, sparks: 60 },
};
const BEAM_PARTS = 8;
/** Arrows to rare finds, the nearest first. Better ones always get one. */
const MOST_RARE_MARKERS = 2;
/** What a beaten boss leaves stays hidden this far around it until it blows up. */
const BOSS_HIDES = 260;
/** Crates further than this are left for you to find. */
const CRATE_SIGHT = 1300;
/** More than any screen shows from the player to its edge. */
const PICKUP_SIGHT = 900;
const MOST_ALIVE: Record<EnemyKind, number> = { swarmer: 400, shooter: 120, brute: 60, carrier: 120, nest: 12, cinder: 160, bulwark: 80, stalker: 120 };

export class ExpeditionView extends BattleView<Expedition> {
  private readonly darkness: Darkness | null = null;
  private readonly beams = new Graphics({ blendMode: 'add' });
  private readonly known = new WeakSet<Pickup>();
  /** Good finds that have just dropped. */
  private fresh: (Pickup & { kind: 'module' })[] = [];

  static async create(parent: HTMLElement, run: Expedition): Promise<ExpeditionView> {
    return new ExpeditionView(await createApp(parent, GROUND), run, MOST_ALIVE);
  }

  protected constructor(app: Application, run: Expedition, numbers: Readonly<Partial<Record<EnemyKind, number>>>) {
    super(app, run, numbers);
    this.world.addChildAt(ground(run), 0);
    this.world.addChildAt(this.beams, this.world.getChildIndex(this.targets) + 1);
    if (!run.level.dark) return;
    this.darkness = new Darkness();
    // Shots and the player are above it.
    this.world.addChildAt(this.darkness.sprite, this.world.getChildIndex(this.targets) + 1);
  }

  override draw(ahead: number, elapsed: number): void {
    this.darkness?.draw(this.arena.player, this.lights());
    if (!this.comingApart) for (const { x, y, found } of this.fresh.splice(0)) this.celebrate(found.tier, { x, y });
    this.drawBeams();
    super.draw(ahead, elapsed);
  }

  override record(result: ExpeditionStep): void {
    super.record(result);
    for (const { tier } of result.found) this.celebrate(tier, this.arena.player);
    if (result.killed.length === 0) return;
    for (const p of this.arena.pickups) {
      if (p.kind !== 'module' || this.known.has(p)) continue;
      this.known.add(p);
      if (p.found.tier !== 'common') this.fresh.push(p);
    }
  }

  /** Rings and sparks for a good find, as it drops and as you take it. */
  private celebrate(tier: Prize['tier'], { x, y }: { x: number; y: number }): void {
    const color = TIER_COLORS[tier];
    const { wave, sparks } = tier === 'common' ? { wave: 50, sparks: 6 } : BEAMS[tier];
    this.addWave(wave, color, { x, y });
    this.burst({ x, y, count: sparks, color, speed: 200 + wave * 2, seconds: 0.7, size: 1 });
  }

  /** Whether it is still inside a boss that is coming apart. */
  private hidden({ x, y }: { x: number; y: number }): boolean {
    const boss = this.comingApart;
    return boss !== null && Math.hypot(x - boss.x, y - boss.y) < BOSS_HIDES;
  }

  /** Light standing on every good find, so it can be seen over a crowd. */
  private drawBeams(): void {
    this.beams.clear();
    for (const p of this.arena.pickups) {
      if (p.kind !== 'module' || p.found.tier === 'common' || Math.abs(p.y - this.arena.player.y) > PICKUP_SIGHT || this.hidden(p)) continue;
      const { height, width } = BEAMS[p.found.tier];
      const color = TIER_COLORS[p.found.tier];
      const shine = 0.85 + 0.15 * Math.sin(this.time * 5 + p.x);
      const part = height / BEAM_PARTS;
      for (let i = 0; i < BEAM_PARTS; i++) {
        const alpha = (1 - i / BEAM_PARTS) * shine;
        this.beams.rect(p.x - width, p.y - part * (i + 1), width * 2, part).fill({ color, alpha: alpha * 0.32 });
        this.beams.rect(p.x - width * 0.3, p.y - part * (i + 1), width * 0.6, part).fill({ color, alpha: alpha * 0.85 });
      }
    }
  }

  override destroy(): void {
    super.destroy();
    this.darkness?.destroy();
  }

  /** Everything that can be seen in the dark: the same as what the gun can aim at, and whatever could hurt you. */
  private lights(): Light[] {
    const { player, enemies, enemyShots, marks, crates, exits, pickups, projectiles, boss } = this.arena;
    const lights: Light[] = [{ x: player.x, y: player.y, radius: DARK.sight * 1.35 }];
    const add = ({ x, y }: { x: number; y: number }, radius: number) => {
      if (Math.abs(y - player.y) < PICKUP_SIGHT) lights.push({ x, y, radius });
    };
    for (const e of enemies) if (e.seen > 0) add(e, e.radius * 2 + 34);
    for (const shot of enemyShots) add(shot, 34);
    for (const mark of marks) add(mark, mark.radius * 1.4);
    for (const spot of [...crates.filter((c) => !c.open), ...exits]) add(spot, 95);
    for (const p of pickups) if (p.kind !== 'scrap') add(p, 40);
    for (const blast of projectiles.blasts) add(blast, blast.radius * 1.5);
    for (const mine of projectiles.mines) add(mine, 60);
    if (boss && !boss.veil) add(boss.body, 190);
    const step = Math.max(1, Math.ceil(projectiles.count / MOST_LIGHTS));
    for (let i = 0; i < projectiles.count; i += step) add({ x: projectiles.x[i], y: projectiles.y[i] }, 62);
    return lights;
  }

  protected override drawGround(): void {
    super.drawGround();
    const { crates, exits, pickups, player, size, lairShut, channels, valves, belts, carts, waves } = this.arena;
    const g = this.ground;
    const beat = (Math.sin(this.time * 4) + 1) / 2;
    // The way into the lair, for as long as it is shut.
    if (lairShut) {
      for (const [y, alpha] of [[LAIR_HEIGHT - 14, 0.5], [LAIR_HEIGHT, 0.9]]) g.moveTo(0, y).lineTo(size.width, y).stroke({ width: 10, color: LAIR, alpha });
      for (let x = 40; x < size.width; x += 80) g.moveTo(x - 18, LAIR_HEIGHT + 6).lineTo(x + 18, LAIR_HEIGHT - 20).stroke({ width: 6, color: LAIR, alpha: 0.9 });
    }
    for (const channel of channels) {
      if (Math.abs(channel.y - player.y) > PICKUP_SIGHT) continue;
      const state = channelState(channel);
      const top = channel.y - CHANNEL.height / 2;
      const alpha = state === 'hot' ? 0.5 + beat * 0.08 : state === 'warning' ? 0.12 + 0.14 * ((Math.sin(this.time * 14) + 1) / 2) : 0.07;
      g.rect(0, top, size.width, CHANNEL.height).fill({ color: MOLTEN, alpha });
      for (const y of [top, top + CHANNEL.height]) g.moveTo(0, y).lineTo(size.width, y).stroke({ width: 3, color: MOLTEN, alpha: state === 'safe' ? 0.45 : 1 });
      // Fills up from the middle until it flares.
      if (state !== 'hot') {
        const half = (CHANNEL.height / 2) * (channel.clock / CHANNEL.safe);
        g.rect(0, channel.y - half, size.width, half * 2).fill({ color: MOLTEN, alpha: 0.08 });
      }
    }
    for (const { y, way } of belts) {
      if (Math.abs(y - player.y) > PICKUP_SIGHT) continue;
      const top = y - BELT.height / 2;
      g.rect(0, top, size.width, BELT.height).fill({ color: BELT_COLOR, alpha: 0.09 });
      for (const edge of [top, top + BELT.height]) g.moveTo(0, edge).lineTo(size.width, edge).stroke({ width: 4, color: BELT_COLOR, alpha: 0.5 });
      const shift = (((this.time * BELT.speed * way) % 90) + 90) % 90;
      for (let x = shift; x < size.width; x += 90) this.chevron(x, y, way, 22, BELT_COLOR, 0.38);
      // The press, with its jaws.
      const at = way > 0 ? size.width - BELT.press : BELT.press;
      g.rect(at - BELT.radius, top, BELT.radius * 2, BELT.height).fill({ color: PRESS, alpha: 0.12 }).stroke({ width: 4, color: PRESS, alpha: 0.8 });
      for (const side of [-1, 1]) {
        for (let i = -1; i <= 1; i++) {
          const x = at + i * 48;
          g.poly([x - 18, y + side * 74, x + 18, y + side * 74, x, y + side * 48]).fill({ color: PRESS, alpha: 0.6 });
        }
      }
    }
    for (const { x, y } of waves) {
      const half = PULSE.height / 2;
      const [left, right] = [x - PULSE.gap / 2, x + PULSE.gap / 2];
      for (const [from, to] of [[0, left], [right, size.width]]) {
        if (to <= from) continue;
        g.rect(from, y - half, to - from, PULSE.height).fill({ color: WAVE, alpha: 0.4 + beat * 0.1 });
        g.moveTo(from, y + half).lineTo(to, y + half).stroke({ width: 4, color: WAVE });
        // What it leaves behind fades.
        for (let i = 1; i <= 3; i++) g.rect(from, y - half - i * 26, to - from, 26).fill({ color: WAVE, alpha: 0.14 / i });
      }
      // Where the gap will pass.
      g.rect(left, y + half, PULSE.gap, PULSE.from).fill({ color: EXIT, alpha: 0.05 });
      for (const edge of [left, right]) g.moveTo(edge, y - half).lineTo(edge, y + half + PULSE.from).stroke({ width: 2.5, color: EXIT, alpha: 0.4 });
    }
    for (const { x, y, angle, aim, way } of carts) {
      const [toX, toY] = [Math.cos(angle), Math.sin(angle)];
      const corner = (ahead: number, aside: number) => [x + toX * ahead - toY * aside, y + toY * ahead + toX * aside];
      const r = CART.radius;
      g.poly([...corner(0, r), ...corner(way, r), ...corner(way, -r), ...corner(0, -r)]).fill({ color: CART_COLOR, alpha: 0.05 + 0.1 * (1 - Math.max(0, aim) / CART.aim) }).stroke({ width: 2.5, color: CART_COLOR, alpha: 0.6 });
      if (aim > 0) {
        // Arrows run ahead of it.
        for (let ahead = (this.time * 500) % 160; ahead < way; ahead += 160) g.moveTo(...(corner(ahead - 16, 16) as [number, number])).lineTo(...(corner(ahead, 0) as [number, number])).lineTo(...(corner(ahead - 16, -16) as [number, number])).stroke({ width: 4, color: CART_COLOR, alpha: 0.7 });
        continue;
      }
      g.poly([...corner(r * 1.2, 0), ...corner(r * 0.6, r), ...corner(-r, r), ...corner(-r, -r), ...corner(r * 0.6, -r)]).fill({ color: 0x3a3020 }).stroke({ width: 5, color: CART_COLOR });
    }
    for (const { x, y, open, progress } of valves) {
      const color = open ? 0x4a4159 : VALVE_COLOR;
      const turn = (progress / VALVE.seconds) * Math.PI * 4;
      g.circle(x, y, 30).fill({ color, alpha: 0.12 }).stroke({ width: 5, color });
      for (let i = 0; i < 4; i++) {
        const angle = turn + (i * Math.PI) / 2;
        g.moveTo(x, y).lineTo(x + Math.cos(angle) * 30, y + Math.sin(angle) * 30).stroke({ width: 4, color });
      }
      if (!open) this.dial(x, y, VALVE.reach, progress / VALVE.seconds, VALVE_COLOR);
    }
    for (const { x, y, open, progress } of crates) {
      const color = open ? 0x4a4159 : CRATE;
      g.rect(x - 22, y - 16, 44, 32).fill({ color, alpha: 0.12 }).stroke({ width: 3, color });
      g.moveTo(x - 22, y - 4).lineTo(x + 22, y - 4).stroke({ width: 3, color });
      if (!open) this.dial(x, y, CRATE_REACH, progress / CRATE_SECONDS, CRATE);
    }
    for (const { x, y, progress } of exits) {
      if (this.hidden({ x, y })) continue;
      g.circle(x, y, EXIT_REACH - 8).fill({ color: EXIT, alpha: 0.06 + beat * 0.06 });
      this.dial(x, y, EXIT_REACH, progress / EXIT_SECONDS, EXIT);
      // An arrow out of the ground.
      g.poly([x, y - 26, x + 20, y - 2, x + 8, y - 2, x + 8, y + 24, x - 8, y + 24, x - 8, y - 2, x - 20, y - 2]).stroke({ width: 3, color: EXIT });
    }
    for (const p of pickups) {
      // Hundreds can be left behind, all of them out of sight.
      if (Math.abs(p.y - player.y) > PICKUP_SIGHT || this.hidden(p)) continue;
      if (p.kind === 'scrap') {
        g.rect(p.x - 3, p.y - 3, 6, 6).fill({ color: SCRAP });
        continue;
      }
      if (p.kind === 'core') {
        g.circle(p.x, p.y, 8 + beat * 2).fill({ color: CORE, alpha: 0.4 }).stroke({ width: 2.5, color: CORE });
        continue;
      }
      const color = TIER_COLORS[p.found.tier];
      if (p.found.tier === 'legendary') {
        g.circle(p.x, p.y, 34 + beat * 8).fill({ color, alpha: 0.12 });
        g.star(p.x, p.y, 5, 22 + beat * 3, 10 + beat, this.time).fill({ color, alpha: 0.4 }).stroke({ width: 3, color });
        continue;
      }
      const size = 13 + beat * 2;
      g.poly([p.x, p.y - size, p.x + size, p.y, p.x, p.y + size, p.x - size, p.y]).fill({ color, alpha: 0.25 }).stroke({ width: 2.5, color });
    }
  }

  protected drawMarkers(): void {
    const { crates, exits, pickups, player, zone, boss, nestsLeft, valvesLeft } = this.arena;
    if (boss && !boss.veil) this.pointAtEnemy(boss.body, 1.8);
    const far = (p: { x: number; y: number }) => Math.hypot(p.x - player.x, p.y - player.y);
    if (nestsLeft.length > 0) this.pointAtEnemy(nestsLeft.reduce((a, b) => (far(b) < far(a) ? b : a)), 1.5);
    if (valvesLeft.length > 0) this.pointAt({ ...valvesLeft.reduce((a, b) => (far(b) < far(a) ? b : a)), radius: 0 }, VALVE_COLOR, 1.5);
    for (const crate of crates) if (!crate.open && far(crate) < CRATE_SIGHT) this.pointAt({ ...crate, radius: 0 }, CRATE);
    const rare: Pickup[] = [];
    for (const p of pickups) {
      if (p.kind !== 'module' || this.hidden(p)) continue;
      const { tier } = p.found;
      if (tier === 'rare' && far(p) < CRATE_SIGHT) rare.push(p);
      if (tier === 'epic' || tier === 'legendary') this.pointAt({ ...p, radius: 0 }, TIER_COLORS[tier], tier === 'epic' ? 1.25 : 1.5);
    }
    for (const p of rare.sort((a, b) => far(a) - far(b)).slice(0, MOST_RARE_MARKERS)) this.pointAt({ ...p, radius: 0 }, TIER_COLORS.rare);
    const exit = exits.reduce((a, b) => (far(b) < far(a) ? b : a), exits[zone]);
    this.pointAt({ ...exit, radius: 0 }, EXIT, 1.5);
  }

  /** A faint circle showing where to stand, filling up as you wait. */
  private dial(x: number, y: number, radius: number, share: number, color: number): void {
    this.ground.circle(x, y, radius).stroke({ width: 2, color, alpha: 0.35 });
    if (share <= 0) return;
    const top = -Math.PI / 2;
    this.ground.moveTo(x, y - radius).arc(x, y, radius, top, top + share * Math.PI * 2).stroke({ width: 6, color });
  }
}

/** Everything about a level that never changes: its colors, its borders, and what lies on the floor. */
function ground(run: Expedition): Container {
  const { size, level, haul } = run;
  const all = new Container();
  const g = new Graphics();
  all.addChild(g);
  const colors = COLORS[haul.level];
  const { parts } = STORY.levels[haul.level];
  const border = (name: string, line: number, color: number) => {
    g.moveTo(0, line).lineTo(size.width, line).stroke({ width: 5, color, alpha: 0.6 });
    for (const x of [0.2, 0.5, 0.8]) {
      const text = new BitmapText({ text: name, style: { fontFamily: 'sans-serif', fontSize: 34, fill: '#ffffff' } });
      text.tint = color;
      text.alpha = 0.7;
      text.anchor.set(0.5, 1);
      text.position.set(size.width * x, line - 10);
      all.addChild(text);
    }
  };
  level.stretches.forEach((_, zone) => {
    const line = size.height - zone * level.length;
    g.rect(0, line - level.length, size.width, level.length).fill({ color: colors[zone], alpha: 0.05 });
  });
  scenery(g, run, (y) => colors[run.zoneAt(y)]);
  for (const zone of [1, 2]) border(parts[zone], size.height - zone * level.length, colors[zone]);
  g.rect(0, 0, size.width, LAIR_HEIGHT).fill({ color: LAIR, alpha: 0.06 });
  border('The lair', LAIR_HEIGHT, LAIR);
  return all;
}

const hexagon = (x: number, y: number, radius: number) =>
  Array.from({ length: 6 }, (_, i) => [x + Math.cos((i * Math.PI) / 3) * radius, y + Math.sin((i * Math.PI) / 3) * radius]).flat();

/** Faint shapes on the floor that make each level look its own. Nothing here gets in anyone's way. */
function scenery(g: Graphics, { size, haul, nestsLeft, vents, valves, snow }: Expedition, colorAt: (y: number) => number): void {
  const random = createRandom(5);
  switch (haul.level) {
    case 'plain':
      // Craters.
      for (let y = 200; y < size.height; y += 130) {
        const [x, radius, color] = [random() * size.width, 40 + random() * 120, colorAt(y)];
        g.circle(x, y, radius).fill({ color, alpha: 0.03 }).stroke({ width: 3, color, alpha: 0.2 });
        g.circle(x + radius * 0.12, y + radius * 0.12, radius * 0.72).stroke({ width: 2, color, alpha: 0.12 });
      }
      return;
    case 'nests':
      // Threads around each nest, and holes in the ground.
      for (const { x, y } of nestsLeft) {
        const color = colorAt(y);
        for (let i = 0; i < 12; i++) {
          const angle = (i / 12) * Math.PI * 2 + random() * 0.3;
          const reach = 240 + random() * 160;
          g.moveTo(x, y).lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach).stroke({ width: 3, color, alpha: 0.22 });
        }
        for (const reach of [90, 160, 230]) g.circle(x, y, reach).stroke({ width: 2, color, alpha: 0.2 });
      }
      for (let y = 150; y < size.height; y += 160) {
        const x = random() * size.width;
        g.ellipse(x, y, 26 + random() * 30, 14 + random() * 14).fill({ color: 0x000000, alpha: 0.5 }).stroke({ width: 3, color: colorAt(y), alpha: 0.28 });
      }
      return;
    case 'ash':
      // Drifts of ash, and a cracked mound around each vent.
      for (let y = 120; y < size.height; y += 85) {
        const [x, width] = [random() * size.width, 120 + random() * 260];
        g.moveTo(x - width / 2, y).quadraticCurveTo(x, y - 20 - random() * 34, x + width / 2, y).stroke({ width: 3, color: colorAt(y), alpha: 0.2 });
      }
      for (const { x, y } of vents) {
        g.circle(x, y, VENT.radius).stroke({ width: 2, color: MOLTEN, alpha: 0.4 });
        g.circle(x, y, 20).fill({ color: 0x000000, alpha: 0.6 }).stroke({ width: 4, color: MOLTEN, alpha: 0.75 });
        for (let i = 0; i < 6; i++) {
          const angle = (i + random() * 0.6) * (Math.PI / 3);
          const [toX, toY] = [Math.cos(angle), Math.sin(angle)];
          const reach = 44 + random() * 32;
          g.moveTo(x + toX * 22, y + toY * 22).lineTo(x + toX * reach, y + toY * reach).stroke({ width: 3, color: MOLTEN, alpha: 0.45 });
        }
      }
      return;
    case 'pipes': {
      // Pipes running the whole way, with a branch to every valve.
      const mains = [0.08, 0.3, 0.7, 0.92].map((share) => share * size.width);
      const pipe = (fromX: number, fromY: number, toX: number, toY: number, color: number) => {
        g.moveTo(fromX, fromY).lineTo(toX, toY).stroke({ width: 26, color, alpha: 0.07 });
        const [aside, down] = fromX === toX ? [13, 0] : [0, 13];
        for (const side of [-1, 1]) g.moveTo(fromX + aside * side, fromY + down * side).lineTo(toX + aside * side, toY + down * side).stroke({ width: 2, color, alpha: 0.24 });
      };
      for (let y = LAIR_HEIGHT; y < size.height; y += 260) {
        const color = colorAt(y + 1);
        mains.forEach((x) => {
          pipe(x, y, x, Math.min(size.height, y + 260), color);
          g.rect(x - 19, y - 8, 38, 16).fill({ color, alpha: 0.1 }).stroke({ width: 2, color, alpha: 0.3 });
        });
        const first = Math.floor(random() * 3);
        pipe(mains[first] + 13, y + 130, mains[first + 1] - 13, y + 130, color);
      }
      for (const { x, y } of valves) {
        const nearest = mains.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
        pipe(x, y, nearest, y, VALVE_COLOR);
      }
      return;
    }
    case 'forge':
      // Plates of the casting floor.
      for (let y = LAIR_HEIGHT, row = 0; y < size.height; y += 150, row++) {
        const color = colorAt(y + 1);
        g.moveTo(0, y).lineTo(size.width, y).stroke({ width: 2, color, alpha: 0.18 });
        for (let x = row % 2 ? 100 : 0; x < size.width; x += 200) {
          g.moveTo(x, y).lineTo(x, y + 150).stroke({ width: 2, color, alpha: 0.18 });
          if (random() < 0.16) g.rect(x + 8, y + 8, 184, 134).fill({ color, alpha: 0.07 });
          for (const [dx, dy] of [[14, 14], [186, 136]]) g.circle(x + dx, y + dy, 4).fill({ color, alpha: 0.25 });
        }
      }
      return;
    case 'yard':
      // Scattered plates.
      for (let y = LAIR_HEIGHT; y < size.height; y += 70) {
        const [x, w, h] = [random() * size.width, 30 + random() * 90, 14 + random() * 40];
        g.rect(x, y, w, h).fill({ color: colorAt(y + 1), alpha: 0.05 }).stroke({ width: 2, color: colorAt(y + 1), alpha: 0.2 });
      }
      return;
    case 'belts':
      // Columns of the hall.
      for (let y = LAIR_HEIGHT + 80; y < size.height; y += 240) {
        const color = colorAt(y);
        for (const share of [0.04, 0.35, 0.65, 0.96]) g.rect(share * size.width - 20, y - 20, 40, 40).fill({ color, alpha: 0.06 }).stroke({ width: 3, color, alpha: 0.24 });
      }
      return;
    case 'press':
      // Rails, with their sleepers.
      for (const share of [0.14, 0.38, 0.62, 0.86]) {
        const x = share * size.width;
        for (let y = LAIR_HEIGHT; y < size.height; y += 48) {
          const color = colorAt(y + 1);
          g.moveTo(x - 34, y).lineTo(x + 34, y).stroke({ width: 6, color, alpha: 0.12 });
          for (const side of [-22, 22]) g.moveTo(x + side, y).lineTo(x + side, y + 48).stroke({ width: 3, color, alpha: 0.24 });
        }
      }
      return;
    case 'ice':
      // Cracks, with snow over them wherever there is grip.
      for (let y = 60; y < size.height; y += 95) {
        const color = colorAt(y);
        let [x, atY] = [random() * size.width, y];
        g.moveTo(x, atY);
        for (let i = 0; i < 4; i++) g.lineTo((x += (random() - 0.5) * 220), (atY += (random() - 0.3) * 70));
        g.stroke({ width: 2, color, alpha: 0.3 });
        const shine = random() * size.width;
        for (const aside of [0, 16]) g.moveTo(shine + aside, y + 40).lineTo(shine + aside + 46, y - 6).stroke({ width: 3, color, alpha: 0.1 });
      }
      for (const { x, y, radius } of snow) {
        g.circle(x, y, radius).fill({ color: 0x20293a }).stroke({ width: 3, color: SNOW, alpha: 0.35 });
        for (let i = 0; i < radius / 7; i++) {
          const [angle, out] = [random() * Math.PI * 2, Math.sqrt(random()) * (radius - 8)];
          g.circle(x + Math.cos(angle) * out, y + Math.sin(angle) * out, 2 + random() * 2).fill({ color: SNOW, alpha: 0.4 });
        }
      }
      return;
    case 'dark':
      // Dead lamps along both sides of a road.
      for (let y = LAIR_HEIGHT + 100; y < size.height; y += 210) {
        const color = colorAt(y);
        for (const share of [0.14, 0.38, 0.62, 0.86]) {
          const x = share * size.width;
          g.circle(x, y, 13).fill({ color: 0x000000, alpha: 0.5 }).stroke({ width: 4, color, alpha: 0.6 });
          g.moveTo(x, y + 13).lineTo(x, y + 58).stroke({ width: 5, color, alpha: 0.4 });
        }
      }
      return;
    case 'heart':
      // Veins, all running up to it.
      for (const share of [0.08, 0.29, 0.5, 0.71, 0.92]) {
        let x = share * size.width;
        for (let y = LAIR_HEIGHT; y < size.height; y += 120) {
          const color = colorAt(y + 1);
          const next = share * size.width + (random() - 0.5) * 130;
          g.moveTo(x, y).bezierCurveTo(x, y + 60, next, y + 60, next, y + 120).stroke({ width: 13, color, alpha: 0.13, cap: 'round' });
          if (random() < 0.5) {
            const side = random() < 0.5 ? -1 : 1;
            g.moveTo(next, y + 120).quadraticCurveTo(next + side * 40, y + 90, next + side * (70 + random() * 60), y + 150).stroke({ width: 6, color, alpha: 0.15, cap: 'round' });
          }
          x = next;
        }
      }
      return;
    case 'swarm':
      // Comb growing in from both walls.
      for (let y = 60; y < size.height; y += 104) {
        const depth = [0, 1].map(() => 1 + Math.floor(random() * 5));
        for (const side of [0, 1]) {
          for (let i = 0; i < depth[side]; i++) {
            const x = side ? size.width - i * 90 : i * 90;
            const color = colorAt(y);
            g.poly(hexagon(x, y + (i % 2) * 52, 54)).fill({ color, alpha: random() < 0.3 ? 0.12 : 0.03 }).stroke({ width: 3, color, alpha: 0.24 });
          }
        }
      }
  }
}
