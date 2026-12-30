import type { HordeFight } from '../sim/combat/horde-fight.ts';
import type { HordeKind } from '../sim/content/enemies.ts';
import { createApp } from './app.ts';
import { GROUND } from './arena-view.ts';
import { BattleView } from './battle-view.ts';

/** Once this few are left, all of them get markers, so nobody has to go looking. */
const FEW = 12;

export class HordeView extends BattleView<HordeFight> {
  static async create(parent: HTMLElement, fight: HordeFight, numbers: Readonly<Record<HordeKind, number>>): Promise<HordeView> {
    return new HordeView(await createApp(parent, GROUND), fight, numbers);
  }

  protected drawMarkers(): void {
    const { enemies, left } = this.arena;
    for (const e of enemies) if (e.kind !== 'swarmer' || left <= FEW) this.pointAtEnemy(e);
  }
}
