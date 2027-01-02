import type { Commands } from '../sim/combat/arena.ts';
import { Controls } from './controls.ts';
import { FixedStep } from './fixed-step.ts';

/** How often the figures around the arena are refreshed, in milliseconds. */
const REPORT_INTERVAL = 100;

export interface ArenaScene {
  /** How fast time passes, for slow motion. */
  readonly pace?: number;
  draw(ahead: number, elapsed: number): void;
  destroy(): void;
}

interface ArenaRun<Scene extends ArenaScene> {
  /** Loads the graphics. */
  open(): Promise<Scene>;
  step(commands: Commands, scene: Scene): void;
  report(scene: Scene): void;
  fail(): void;
}

/** Runs an arena inside `parent` until the returned function is called. */
export function runArena<Scene extends ArenaScene>(parent: HTMLElement, run: ArenaRun<Scene>): () => void {
  const controls = new Controls(parent);
  let stopped = false;
  let request = 0;
  let scene: Scene | null = null;

  const start = async () => {
    const opened = await run.open();
    if (stopped) return opened.destroy();
    scene = opened;
    const clock = new FixedStep();
    let last = performance.now();
    let reportedAt = 0;
    const frame = (now: number) => {
      request = requestAnimationFrame(frame);
      const elapsed = (now - last) * (opened.pace ?? 1);
      last = now;
      const commands = controls.read();
      const ahead = clock.advance(elapsed, () => run.step(commands, opened));
      opened.draw(ahead, elapsed / 1000);
      if (now - reportedAt < REPORT_INTERVAL) return;
      reportedAt = now;
      run.report(opened);
    };
    request = requestAnimationFrame(frame);
  };
  start().catch((error: unknown) => {
    console.error(error);
    run.fail();
  });

  return () => {
    stopped = true;
    controls.destroy();
    cancelAnimationFrame(request);
    scene?.destroy();
  };
}
