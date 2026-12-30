import { type Application, BitmapText, Container, Graphics } from 'pixi.js';
import type { Expedition } from '../sim/combat/expedition.ts';
import type { EnemyKind } from '../sim/content/enemies.ts';
import { CRATE_REACH, CRATE_SECONDS, EXIT_REACH, EXIT_SECONDS, LAIR_HEIGHT, MAP_SIZE, ZONE_HEIGHT, ZONES } from '../sim/content/expedition.ts';
import type { Prize } from '../sim/content/loot.ts';
import { createApp } from './app.ts';
import { GROUND } from './arena-view.ts';
import { BattleView } from './battle-view.ts';

const ZONE_COLORS = [0x5cf2d6, 0xffb066, 0xff5c8a];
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
const MOST_ALIVE: Record<EnemyKind, number> = { swarmer: 400, shooter: 120, brute: 60 };

export class ExpeditionView extends BattleView<Expedition> {
  private time = 0;

  static async create(parent: HTMLElement, run: Expedition): Promise<ExpeditionView> {
    return new ExpeditionView(await createApp(parent, GROUND), run, MOST_ALIVE);
  }

  protected constructor(app: Application, run: Expedition, numbers: Readonly<Record<EnemyKind, number>>) {
    super(app, run, numbers);
    this.world.addChildAt(zones(), 0);
  }

  override draw(ahead: number, elapsed: number): void {
    this.time += elapsed;
    super.draw(ahead, elapsed);
  }

  protected override drawGround(): void {
    super.drawGround();
    const { crates, exits, pickups, player } = this.arena;
    const g = this.ground;
    const beat = (Math.sin(this.time * 4) + 1) / 2;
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
    const { crates, exits, pickups, player, zone, boss } = this.arena;
    if (boss) this.pointAtEnemy(boss.body, 1.8);
    const far = (p: { x: number; y: number }) => Math.hypot(p.x - player.x, p.y - player.y);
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

function zones(): Container {
  const all = new Container();
  const g = new Graphics();
  all.addChild(g);
  const border = (name: string, line: number, color: number) => {
    g.moveTo(0, line).lineTo(MAP_SIZE.width, line).stroke({ width: 5, color, alpha: 0.6 });
    for (const x of [MAP_SIZE.width * 0.2, MAP_SIZE.width * 0.5, MAP_SIZE.width * 0.8]) {
      const text = new BitmapText({ text: name, style: { fontFamily: 'sans-serif', fontSize: 34, fill: '#ffffff' } });
      text.tint = color;
      text.alpha = 0.7;
      text.anchor.set(0.5, 1);
      text.position.set(x, line - 10);
      all.addChild(text);
    }
  };
  ZONES.forEach(({ name }, zone) => {
    const line = MAP_SIZE.height - zone * ZONE_HEIGHT;
    const color = ZONE_COLORS[zone];
    g.rect(0, line - ZONE_HEIGHT, MAP_SIZE.width, ZONE_HEIGHT).fill({ color, alpha: 0.025 });
    if (zone > 0) border(name, line, color);
  });
  g.rect(0, 0, MAP_SIZE.width, LAIR_HEIGHT).fill({ color: LAIR, alpha: 0.06 });
  border('The lair', LAIR_HEIGHT, LAIR);
  return all;
}
