import { type Application, BitmapText, Container, Graphics } from 'pixi.js';
import type { Expedition } from '../sim/combat/expedition.ts';
import type { EnemyKind } from '../sim/content/enemies.ts';
import { CRATE_REACH, CRATE_SECONDS, EXIT_REACH, EXIT_SECONDS, LAIR_HEIGHT } from '../sim/content/expedition.ts';
import type { LevelId } from '../sim/content/levels.ts';
import type { Prize } from '../sim/content/loot.ts';
import { createRandom } from '../sim/random.ts';
import { STORY } from '../story.ts';
import { createApp } from './app.ts';
import { GROUND } from './arena-view.ts';
import { BattleView } from './battle-view.ts';

/** One for each stretch. */
const COLORS: Readonly<Record<LevelId, readonly [number, number, number]>> = {
  plain: [0x5cf2d6, 0x6fd4ff, 0x9d9bff],
  nests: [0xffd08a, 0xff9a5c, 0xff6f5c],
  swarm: [0xffe45c, 0xffb03c, 0xff7ab8],
  old: [0x5cf2d6, 0xffb066, 0xff5c8a],
};
const LAIR = 0xff4a4a;
const CRATE = 0xffe45c;
const EXIT = 0x5cf2d6;
const SCRAP = 0xb9b2c9;
const CORE = 0xff5c8a;
export const TIER_COLORS: Readonly<Record<Prize['tier'], number>> = { common: 0xd8d2e6, rare: 0x6fb4ff, epic: 0xd58cff, legendary: 0xffb02e };
/** Crates further than this are left for you to find. */
const CRATE_SIGHT = 1300;
/** More than any screen shows from the player to its edge. */
const PICKUP_SIGHT = 900;
const MOST_ALIVE: Record<EnemyKind, number> = { swarmer: 400, shooter: 120, brute: 60, carrier: 120, nest: 12 };

export class ExpeditionView extends BattleView<Expedition> {
  private time = 0;

  static async create(parent: HTMLElement, run: Expedition): Promise<ExpeditionView> {
    return new ExpeditionView(await createApp(parent, GROUND), run, MOST_ALIVE);
  }

  protected constructor(app: Application, run: Expedition, numbers: Readonly<Partial<Record<EnemyKind, number>>>) {
    super(app, run, numbers);
    this.world.addChildAt(ground(run), 0);
  }

  override draw(ahead: number, elapsed: number): void {
    this.time += elapsed;
    super.draw(ahead, elapsed);
  }

  protected override drawGround(): void {
    super.drawGround();
    const { crates, exits, pickups, player, size, nestsLeft } = this.arena;
    const g = this.ground;
    const beat = (Math.sin(this.time * 4) + 1) / 2;
    // The way into the lair, for as long as it is shut.
    if (nestsLeft.length > 0) {
      for (const [y, alpha] of [[LAIR_HEIGHT - 14, 0.5], [LAIR_HEIGHT, 0.9]]) g.moveTo(0, y).lineTo(size.width, y).stroke({ width: 10, color: LAIR, alpha });
      for (let x = 40; x < size.width; x += 80) g.moveTo(x - 18, LAIR_HEIGHT + 6).lineTo(x + 18, LAIR_HEIGHT - 20).stroke({ width: 6, color: LAIR, alpha: 0.9 });
    }
    for (const { x, y, open, progress } of crates) {
      const color = open ? 0x4a4159 : CRATE;
      g.rect(x - 22, y - 16, 44, 32).fill({ color, alpha: 0.12 }).stroke({ width: 3, color });
      g.moveTo(x - 22, y - 4).lineTo(x + 22, y - 4).stroke({ width: 3, color });
      if (!open) this.dial(x, y, CRATE_REACH, progress / CRATE_SECONDS, CRATE);
    }
    for (const { x, y, progress } of exits) {
      g.circle(x, y, EXIT_REACH - 8).fill({ color: EXIT, alpha: 0.06 + beat * 0.06 });
      this.dial(x, y, EXIT_REACH, progress / EXIT_SECONDS, EXIT);
      // An arrow out of the ground.
      g.poly([x, y - 26, x + 20, y - 2, x + 8, y - 2, x + 8, y + 24, x - 8, y + 24, x - 8, y - 2, x - 20, y - 2]).stroke({ width: 3, color: EXIT });
    }
    for (const p of pickups) {
      // Hundreds can be left behind, all of them out of sight.
      if (Math.abs(p.y - player.y) > PICKUP_SIGHT) continue;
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
    const { crates, exits, pickups, player, zone, boss, nestsLeft } = this.arena;
    if (boss) this.pointAtEnemy(boss.body, 1.8);
    const far = (p: { x: number; y: number }) => Math.hypot(p.x - player.x, p.y - player.y);
    if (nestsLeft.length > 0) this.pointAtEnemy(nestsLeft.reduce((a, b) => (far(b) < far(a) ? b : a)), 1.5);
    for (const crate of crates) if (!crate.open && far(crate) < CRATE_SIGHT) this.pointAt({ ...crate, radius: 0 }, CRATE);
    for (const p of pickups) if (p.kind === 'module' && p.found.tier === 'legendary') this.pointAt({ ...p, radius: 0 }, TIER_COLORS.legendary, 1.5);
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
function scenery(g: Graphics, { size, haul, nestsLeft }: Expedition, colorAt: (y: number) => number): void {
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
