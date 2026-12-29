import type { Application, Sprite, Texture } from 'pixi.js';
import type { StepResult } from '../sim/combat/arena.ts';
import type { FiringRange } from '../sim/combat/firing-range.ts';
import type { Target } from '../sim/combat/projectiles.ts';
import { createApp } from './app.ts';
import { ArenaView, centered, CHILLED, GROUND, polygon } from './arena-view.ts';
import { glowShape, TEXTURE_SCALE } from './textures.ts';

const DUMMY = '#ff4f7b';

export class RangeView extends ArenaView<FiringRange> {
  private readonly dummies: Sprite[];
  /** Fades from 1 after each hit. */
  private readonly struck = new Map<Target, number>();

  private constructor(app: Application, range: FiringRange) {
    super(app, range);
    const sized = new Map<number, Texture>();
    this.dummies = range.dummies.map(({ radius }) => {
      let texture = sized.get(radius);
      if (!texture) sized.set(radius, (texture = this.keep(glowShape(DUMMY, radius, polygon(8)))));
      return centered(texture);
    });
    this.targets.addChild(...this.dummies);
  }

  static async create(parent: HTMLElement, range: FiringRange): Promise<RangeView> {
    return new RangeView(await createApp(parent, GROUND), range);
  }

  override record(result: StepResult): void {
    super.record(result);
    for (const { target, burn } of result.damage) if (!burn) this.struck.set(target, 1);
  }

  protected drawTargets(_ahead: number, elapsed: number): void {
    this.dummies.forEach((sprite, i) => {
      const dummy = this.arena.dummies[i];
      const struck = Math.max(0, (this.struck.get(dummy) ?? 0) - elapsed * 7);
      this.struck.set(dummy, struck);
      sprite.position.set(dummy.x, dummy.y);
      sprite.scale.set((1 + struck * 0.12) / TEXTURE_SCALE);
      sprite.tint = dummy.burning > 0.5 ? 0xffb066 : dummy.chilled > 0.5 ? CHILLED : 0xffffff;
    });
  }
}
