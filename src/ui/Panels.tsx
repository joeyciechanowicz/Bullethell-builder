import { BENCH_SECONDS, type BenchResult } from '../sim/bench.ts';
import { DEFAULT_GATE_THRESHOLD, MODULES, type ModuleId } from '../sim/content/modules.ts';
import { placeShape, type LayoutWarning } from '../sim/pipeline/grid.ts';
import type { Build, ModuleConfig, Placement, Suit } from '../sim/pipeline/types.ts';

const SIDES = ['up', 'right', 'down', 'left'];

export function nameOf(build: Build, id: string): string {
  const placement = build.placements.find((p) => p.id === id);
  return placement ? MODULES[placement.module as ModuleId].name : '';
}

interface BenchPanelProps {
  bench: BenchResult | null;
  build: Build;
  suit: Suit;
  warnings: LayoutWarning[];
  onSelect(id: string): void;
  /** Opens the debugger. */
  onWatch(): void;
  onFight(): void;
}

export function BenchPanel({ bench, build, suit, warnings, onSelect, onWatch, onFight }: BenchPanelProps) {
  if (!bench) return null;
  const module = (id: string) => (
    <button type="button" class="link" onClick={() => onSelect(id)}>
      {nameOf(build, id)}
    </button>
  );
  const hot = bench.hottest;
  return (
    <section class="bench" aria-label="Bench test">
      <h2>Bench test</h2>
      <p class="bench-main">
        <strong data-testid="dps">{Math.round(bench.damagePerSecond)}</strong> <span class="roomy-only">damage per second</span>
        <span class="phone-only">damage/s</span>
      </p>
      {build.placements.length > 0 && (
        <div class="bench-actions">
          <button type="button" aria-label="Watch it run" onClick={onWatch}>
            Watch<span class="roomy-only"> it run</span>
          </button>
          <button type="button" aria-label="Fight a horde" onClick={onFight}>
            Fight<span class="roomy-only"> a horde</span>
          </button>
        </div>
      )}
      <dl>
        {bench.burnPerSecond > 0 && (
          <>
            <dt>Burn</dt>
            <dd>+{bench.burnPerSecond.toFixed(0)}/s</dd>
          </>
        )}
        <dt>Each shot</dt>
        <dd class="figure">
          {bench.damagePerShot.toFixed(0)} × {bench.shotsPerSecond.toFixed(1)}/s
        </dd>
        <dt>Power used</dt>
        <dd class={bench.batteryEmptyAt === null ? '' : 'bad'}>
          <span class="figure">
            {bench.energyPerSecond.toFixed(0)} of {suit.recharge}/s
          </span>
          {bench.batteryEmptyAt !== null && `, battery empty after ${bench.batteryEmptyAt.toFixed(0)}s`}
        </dd>
        {hot && (
          <>
            <dt>
              Hottest <b class={hot.temperature > 0.75 ? 'bad' : ''}>{Math.round(hot.temperature * 100)}%</b>
            </dt>
            <dd>{module(hot.placementId)}</dd>
          </>
        )}
        {bench.busiest && (
          <>
            <dt>
              Busiest <b>{Math.round(bench.busiest.share * 100)}%</b>
            </dt>
            <dd>{module(bench.busiest.placementId)}</dd>
          </>
        )}
        {bench.overheats > 0 && (
          <>
            <dt>Overheated</dt>
            <dd class="bad">{times(bench.overheats)}</dd>
          </>
        )}
        {bench.jams > 0 && (
          <>
            <dt>Jammed</dt>
            <dd class="bad">{times(bench.jams)}</dd>
          </>
        )}
      </dl>
      <p class="quiet bench-note">Trigger held for {BENCH_SECONDS} seconds</p>
      {warnings.length > 0 && (
        <ul class="warnings" aria-label="Problems">
          {warnings.map(({ placementId, message }) => (
            <li key={`${placementId}${message}`}>
              {placementId === null ? (
                message
              ) : (
                <button type="button" class="link" onClick={() => onSelect(placementId)}>
                  {message}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function times(n: number): string {
  return n === 1 ? 'once' : `${n} times`;
}

interface InspectorProps {
  placement: Placement;
  onConfigure(config: ModuleConfig): void;
}

export function Inspector({ placement, onConfigure }: InspectorProps) {
  const def = MODULES[placement.module as ModuleId];
  return (
    <section class="inspector" aria-label="Selected module">
      <h2>{def.name}</h2>
      <p>{def.description}</p>
      <p class="quiet">Press it twice to turn it</p>
      {def.id === 'gate' && <GateSettings placement={placement} onConfigure={onConfigure} />}
      <p class="quiet">
        Weight {def.weight} · Power {def.idlePower} · Sheds {def.venting} heat per second
      </p>
    </section>
  );
}

function GateSettings({ placement, onConfigure }: InspectorProps) {
  const threshold = placement.config?.threshold ?? DEFAULT_GATE_THRESHOLD;
  const swapped = placement.config?.swapped ?? false;
  const sides = placeShape(MODULES.gate, placement).outputs.map((o) => SIDES[o.dir]);
  const [released, heldBack] = swapped ? [sides[1], sides[0]] : sides;
  return (
    <div class="gate-settings">
      <label>
        Release at charge
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={9999}
          value={threshold}
          onChange={(e) => {
            const value = Math.round(Number(e.currentTarget.value));
            if (value >= 1 && value <= 9999) onConfigure({ threshold: value, swapped });
            else e.currentTarget.value = String(threshold);
          }}
        />
      </label>
      <p>
        Released packets go {released}; the rest go {heldBack}.
      </p>
      <button type="button" onClick={() => onConfigure({ threshold, swapped: !swapped })}>
        Swap exits
      </button>
    </div>
  );
}
