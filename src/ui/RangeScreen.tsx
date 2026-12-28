import { useEffect, useRef, useState } from 'preact/hooks';
import { Controls } from '../app/controls.ts';
import { FixedStep } from '../app/fixed-step.ts';
import type { BenchResult } from '../sim/bench.ts';
import { FiringRange } from '../sim/combat/firing-range.ts';
import { MODULES } from '../sim/content/modules.ts';
import { PROJECTILE_LIMIT } from '../sim/content/tuning.ts';
import type { Build, Suit } from '../sim/pipeline/types.ts';

const HUD_INTERVAL = 100;
const usesTouch = matchMedia('(pointer: coarse)').matches;

interface Hud {
  damagePerSecond: number;
  battery: number;
  hottest: number;
  overheated: boolean;
}

interface RangeScreenProps {
  build: Build;
  suit: Suit;
  bench: BenchResult | null;
  onLeave(): void;
}

export function RangeScreen({ build, suit, bench, onLeave }: RangeScreenProps) {
  const arena = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const [hud, setHud] = useState<Hud>({ damagePerSecond: 0, battery: 1, hottest: 0, overheated: false });
  const [hasFired, setHasFired] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    const parent = arena.current!;
    const limit = usesTouch ? PROJECTILE_LIMIT.phone : PROJECTILE_LIMIT.laptop;
    const range = new FiringRange(build, MODULES, suit, limit);
    const controls = new Controls(parent);
    let stopped = false;
    let cleanUp = () => {};

    // Graphics load only when needed, so the builder itself opens quickly.
    const start = async () => {
      const { RangeView } = await import('../render/range-view.ts');
      if (stopped) return;
      const view = await RangeView.create(parent, range);
      if (stopped) return view.destroy();

      const clock = new FixedStep();
      let last = performance.now();
      let hudAt = 0;
      let request = 0;
      const frame = (now: number) => {
        request = requestAnimationFrame(frame);
        const elapsed = now - last;
        last = now;
        const commands = controls.read(view.playerOnScreen());
        if (commands.fire) setHasFired(true);
        const ahead = clock.advance(elapsed, () => view.record(range.step(commands)));
        view.draw(ahead, elapsed / 1000);
        if (now - hudAt < HUD_INTERVAL) return;
        hudAt = now;
        const modules = range.gun.status();
        setHud({
          damagePerSecond: range.damagePerSecond,
          battery: range.gun.battery / suit.batteryCapacity,
          hottest: Math.max(0, ...modules.map((m) => m.temperature)),
          overheated: modules.some((m) => m.overheated),
        });
        const wait = range.forecast.next;
        parent.dataset.charge = wait ? (wait.elapsedTicks / wait.totalTicks).toFixed(2) : '';
        parent.dataset.player = `${Math.round(range.player.x)},${Math.round(range.player.y)}`;
      };
      request = requestAnimationFrame(frame);
      cleanUp = () => {
        cancelAnimationFrame(request);
        view.destroy();
      };
    };
    start().catch((error: unknown) => {
      console.error(error);
      setProblem('This browser could not start the range. It needs WebGL.');
    });

    return () => {
      stopped = true;
      controls.destroy();
      cleanUp();
    };
  }, [round]);

  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && onLeave();
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, []);

  const expected = bench ? bench.damagePerSecond + bench.burnPerSecond : 0;
  const help = usesTouch
    ? 'Left thumb moves. Right thumb aims and fires'
    : 'WASD to move, mouse to aim, hold the button to fire';
  return (
    <section class="range" aria-label="Firing range">
      <div class="range-arena" ref={arena} data-testid="arena" />
      <div class="range-top">
        <button type="button" onClick={onLeave}>
          Back to builder
        </button>
        <button type="button" onClick={() => setRound(round + 1)}>
          Reset
        </button>
        <div class="range-damage">
          <strong data-testid="range-dps">{Math.round(hud.damagePerSecond)}</strong> damage per second
          <small>Bench test: {Math.round(expected)}</small>
        </div>
        <Gauge label="Battery" value={hud.battery} low />
        <Gauge label={hud.overheated ? 'Overheated' : 'Heat'} value={hud.hottest} bad={hud.overheated || hud.hottest > 0.75} />
      </div>
      {(problem || !hasFired) && (
        <p class="range-help" role="status">
          {problem || help}
        </p>
      )}
    </section>
  );
}

function Gauge({ label, value, bad = false, low = false }: { label: string; value: number; bad?: boolean; low?: boolean }) {
  const percent = Math.round(Math.min(1, value) * 100);
  return (
    <div class={`meter ${bad || (low && value < 0.1) ? 'over' : ''}`} role="group" aria-label={`${label}: ${percent}%`}>
      <span>{label}</span>
      <i style={{ width: `${percent}%` }} />
    </div>
  );
}
