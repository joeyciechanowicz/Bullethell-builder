import { useEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { FixedStep } from '../app/fixed-step.ts';
import { MODULES } from '../sim/content/modules.ts';
import { DEBUG_TICKS, DebugRun, type Problem } from '../sim/pipeline/debug-run.ts';
import type { Build, Suit } from '../sim/pipeline/types.ts';
import { DebugGrid } from './DebugGrid.tsx';
import { HeatKey, ModulePanel, PacketPanel, ProblemList, seconds } from './DebugPanels.tsx';
import { Tool } from './Tool.tsx';

const SPEEDS = [
  { value: 1, label: 'Full speed' },
  { value: 0.25, label: '¼ speed' },
  { value: 0.05, label: '1/20 speed' },
];

interface DebugScreenProps {
  build: Build;
  suit: Suit;
  onLeave(): void;
}

/** Plays back the bench test, at any speed and in either direction. */
export function DebugScreen({ build, suit, onLeave }: DebugScreenProps) {
  const run = useMemo(() => new DebugRun(build, MODULES, suit), []);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [playing, showPlaying] = useState(true);
  /** Takes effect at once. Waiting for the next render could let one more step through. */
  const running = useRef(true);
  const setPlaying = (next: boolean) => {
    running.current = next;
    showPlaying(next);
  };
  const [speed, setSpeed] = useState(0.25);
  const [selected, setSelected] = useState<string | null>(null);
  const [followed, setFollowed] = useState(1);

  useEffect(() => {
    if (!playing) return;
    const clock = new FixedStep();
    let last = performance.now();
    let request = requestAnimationFrame(function frame(now) {
      if (!running.current) return;
      request = requestAnimationFrame(frame);
      const before = run.tick;
      clock.advance((now - last) * speed, () => run.step());
      last = now;
      if (run.finished) setPlaying(false);
      if (run.tick !== before) redraw(0);
    });
    return () => cancelAnimationFrame(request);
  }, [playing, speed]);

  // Dragging the slider can ask for a new moment faster than one can be worked out.
  const wanted = useRef<number | null>(null);
  const goTo = (tick: number) => {
    setPlaying(false);
    if (wanted.current === null) {
      requestAnimationFrame(() => {
        run.seek(wanted.current!);
        wanted.current = null;
        redraw(0);
      });
    }
    wanted.current = tick;
  };

  /** Counts from the moment already asked for, so quick presses all add up. */
  const stepBy = (ticks: number) => goTo((wanted.current ?? run.tick) + ticks);

  const togglePlay = () => {
    if (!playing && run.finished) run.seek(0);
    setPlaying(!playing);
  };
  const open = (problem: Problem) => {
    if (problem.type === 'battery') setSelected(null);
    else if (problem.type === 'overheated' || problem.cause.type === 'full-loop') setSelected(problem.placementId);
    else setSelected(problem.cause.placementId);
    // A jam has cleared itself by the time it is reported, so show the moment before.
    goTo(problem.type === 'jammed' ? problem.firstTick - 1 : problem.firstTick);
  };
  const followNext = () => {
    const newest = run.tracer.traces.size;
    while (!run.finished && run.tracer.traces.size === newest) run.step();
    setFollowed(Math.min(newest + 1, run.tracer.traces.size));
  };

  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e) => {
    const target = e.target as Element;
    if (e.key === 'Escape') onLeave();
    else if (target.closest?.('input, select')) return;
    else if (e.key === ' ' && !target.closest?.('button')) togglePlay();
    else if (e.key === 'ArrowRight') stepBy(1);
    else if (e.key === 'ArrowLeft') stepBy(-1);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey.current(e);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  const status = run.gun.status();
  const trace = run.trace(followed);
  const module = status.find((s) => s.placementId === selected);
  const battery = Math.round((run.gun.battery / suit.batteryCapacity) * 100);
  return (
    <section class="builder debug" aria-label="Debugger">
      <header class="top">
        <button type="button" onClick={onLeave}>
          Back to builder
        </button>
        <div class="timeline">
          <input
            type="range"
            aria-label="Time"
            aria-valuetext={`${seconds(run.tick)} seconds`}
            min={0}
            max={DEBUG_TICKS}
            value={run.tick}
            onInput={(e) => goTo(Number(e.currentTarget.value))}
          />
          {run.problems.map((p) => (
            <i key={`${p.type}${p.firstTick}`} style={{ '--at': p.firstTick / DEBUG_TICKS }} />
          ))}
        </div>
        <output class="debug-time" data-testid="time">
          {seconds(run.tick)} s
        </output>
        <select aria-label="Speed" value={speed} onChange={(e) => setSpeed(Number(e.currentTarget.value))}>
          {SPEEDS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </header>

      <main>
        <div class="grid-frame" style={{ '--shape': build.width / build.height }}>
          <DebugGrid
            run={run}
            build={build}
            status={status}
            selected={selected}
            followed={trace?.id}
            onSelect={(id) => setSelected(id === selected ? null : id)}
          />
        </div>
        <div class="tools" role="toolbar" aria-label="Playback">
          <Tool label="Step back" icon="M18 6l-8 6 8 6zM6 6v12" disabled={run.tick === 0} onPress={() => stepBy(-1)} />
          <Tool label={playing ? 'Pause' : 'Play'} icon={playing ? 'M8 5v14M16 5v14' : 'M7 5l12 7-12 7z'} onPress={togglePlay} />
          <Tool label="Step" icon="M6 6l8 6-8 6zM18 6v12" disabled={run.finished} onPress={() => stepBy(1)} />
        </div>
      </main>

      <aside>
        {module && <ModulePanel run={run} build={build} status={module} followed={trace?.id} onFollow={setFollowed} />}
        <ProblemList build={build} problems={run.problems} onOpen={open} />
        <PacketPanel
          run={run}
          build={build}
          trace={trace}
          onNextStop={() => {
            setPlaying(false);
            run.toNextStop(followed);
            redraw(0);
          }}
          onFollowNext={followNext}
        />
        <div class={`meter ${run.gun.poweredSpeed < 1 ? 'over' : ''}`} role="group" aria-label={`Battery: ${battery}%`}>
          <span>Battery {battery}%</span>
          <i style={{ width: `${battery}%` }} />
        </div>
        <HeatKey />
      </aside>
    </section>
  );
}
