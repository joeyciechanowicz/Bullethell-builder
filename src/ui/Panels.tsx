import type { ComponentChildren } from 'preact';
import { BENCH_SECONDS, type BenchResult, type ShieldBenchResult } from '../sim/bench.ts';
import { DEFAULT_GATE_THRESHOLD, isLegendary, MODULES, type ModuleId } from '../sim/content/modules.ts';
import { ELEMENT_NAMES } from '../sim/content/effects.ts';
import { moduleDef, placeShape, type LayoutWarning } from '../sim/pipeline/grid.ts';
import type { Build, ModuleConfig, Placement, Suit } from '../sim/pipeline/types.ts';
import { tierOf, TIERS } from '../sim/content/loot.ts';
import { learned } from '../sim/pipeline/graded.ts';
import { countTraits, gainText, Grade, Learns, TierName, traitText } from './grades.tsx';

const SIDES = ['up', 'right', 'down', 'left'];

export function nameOf(build: Build, id: string): string {
  const placement = build.placements.find((p) => p.id === id);
  return placement ? moduleDef(MODULES, placement).name : '';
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
  const module = (id: string) => <Link onPress={() => onSelect(id)}>{nameOf(build, id)}</Link>;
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
      <Warnings warnings={[...warnings, ...bench.useless.map((id) => ({ placementId: id, message: uselessText(build, id) }))]} onSelect={onSelect} />
    </section>
  );
}

/** Why a module that needs an effect or two did nothing. */
function uselessText(build: Build, id: string): string {
  const { name, needs = [] } = moduleDef(MODULES, build.placements.find((p) => p.id === id)!);
  return `${name} does nothing: packets need ${needs.map((n) => ELEMENT_NAMES[n]).join(' and ')} before they reach it`;
}

function Link({ onPress, children }: { onPress(): void; children: ComponentChildren }) {
  return (
    <button type="button" class="link" onClick={onPress}>
      {children}
    </button>
  );
}

function Warnings({ warnings, onSelect }: Pick<BenchPanelProps, 'warnings' | 'onSelect'>) {
  if (warnings.length === 0) return null;
  return (
    <ul class="warnings" aria-label="Problems">
      {warnings.map(({ placementId, message }) => (
        <li key={`${placementId}${message}`}>
          {placementId === null ? message : <Link onPress={() => onSelect(placementId)}>{message}</Link>}
        </li>
      ))}
    </ul>
  );
}

export const percent = (share: number): string => `${Math.round(share * 100)}%`;

interface ShieldPanelProps extends Omit<BenchPanelProps, 'bench' | 'onWatch'> {
  bench: ShieldBenchResult | null;
}

export function ShieldPanel({ bench, build, suit, warnings, onSelect, onFight }: ShieldPanelProps) {
  if (build.placements.length === 0) {
    return (
      <section class="bench" aria-label="Shield test">
        <p class="bench-empty">
          You have no shield, so every hit reaches you. Start with a collector, or load a starter shield from Builds.
        </p>
      </section>
    );
  }
  if (!bench) return null;
  const hot = bench.hottest;
  return (
    <section class="bench" aria-label="Shield test">
      <h2>Shield test</h2>
      <p class="bench-main">
        <strong data-testid="blocked">{percent(bench.stopped)}</strong> <span class="roomy-only">of damage blocked</span>
        <span class="phone-only">blocked</span>
      </p>
      <div class="bench-actions">
        <button type="button" aria-label="Fight a horde" onClick={onFight}>
          Fight<span class="roomy-only"> a horde</span>
        </button>
      </div>
      <dl>
        <dt>Small hits</dt>
        <dd>{percent(bench.swarm)}</dd>
        <dt>Big hits</dt>
        <dd>{percent(bench.brute)}</dd>
        {bench.missed > 0.005 && (
          <>
            <dt>Not caught</dt>
            <dd class="bad">{percent(bench.missed)}</dd>
          </>
        )}
        {bench.sentBackPerSecond > 0 && (
          <>
            <dt>Sent back</dt>
            <dd>{bench.sentBackPerSecond.toFixed(0)}/s</dd>
          </>
        )}
        {bench.pulsesPerMinute > 0 && (
          <>
            <dt>Pulses</dt>
            <dd>{bench.pulsesPerMinute.toFixed(0)}/min</dd>
          </>
        )}
        <dt>Power used</dt>
        <dd class="figure">
          {bench.energyPerSecond.toFixed(0)} of {suit.recharge}/s
        </dd>
        {hot && (
          <>
            <dt>
              Hottest <b class={hot.temperature > 0.75 ? 'bad' : ''}>{percent(hot.temperature)}</b>
            </dt>
            <dd>
              <Link onPress={() => onSelect(hot.placementId)}>{nameOf(build, hot.placementId)}</Link>
            </dd>
          </>
        )}
        {bench.energyMadePerSecond > 0 && (
          <>
            <dt>Power made</dt>
            <dd>{bench.energyMadePerSecond.toFixed(0)}/s</dd>
          </>
        )}
        {bench.overheats > 0 && (
          <>
            <dt>Overheated</dt>
            <dd class="bad">{times(bench.overheats)}</dd>
          </>
        )}
      </dl>
      <p class="quiet bench-note">Under heavy attack for 3 of every 6 seconds, while your gun fires</p>
      <Warnings warnings={warnings} onSelect={onSelect} />
    </section>
  );
}

function times(n: number): string {
  return n === 1 ? 'once' : `${n} times`;
}

interface InspectorProps {
  placement: Placement;
  /** Or only picked from the list so far. */
  placed: boolean;
  onConfigure(config: ModuleConfig): void;
  /** Left out for modules that can't be upgraded. */
  onUpgrade?(): void;
}

export function Inspector({ placement, placed, onConfigure, onUpgrade }: InspectorProps) {
  const { module, grade = 0, traits = [] } = placement;
  const def = moduleDef(MODULES, placement);
  // The rest show in the numbers below.
  const changed = (['power', 'speed'] as const).filter((trait) => traits.includes(trait));
  return (
    <section class="inspector" aria-label="Selected module">
      <header>
        <div>
          <h2>{def.name}</h2>
          {grade > 0 && (
            <p>
              <Grade grade={grade} /> <small class="gained">{gainText(module as ModuleId, grade)}</small>
            </p>
          )}
        </div>
        {onUpgrade && (
          <button type="button" onClick={onUpgrade}>
            Upgrade it
          </button>
        )}
      </header>
      {isLegendary(module as ModuleId) && (
        <p>
          <TierName tier="legendary" /> {traits.length > 0 ? `${MODULES[module as ModuleId].name}, upgraded ${traits.length} times`.replace(' 1 times', ' once') : 'One of a kind'}
        </p>
      )}
      <p>{def.description}</p>
      {learned(def, grade).map((breakthrough, i) => (
        <Learns key={breakthrough.name} tier={TIERS[i + 1]} breakthrough={breakthrough} reached />
      ))}
      {onUpgrade && def.breakthroughs && tierOf(grade) !== 'epic' && (
        <Learns tier={TIERS[TIERS.indexOf(tierOf(grade)) + 1]} breakthrough={def.breakthroughs[TIERS.indexOf(tierOf(grade))]} reached={false} />
      )}
      {changed.map((trait) => (
        <p key={trait}>{traitText(module as ModuleId, trait, countTraits(traits, trait))}</p>
      ))}
      {placed && def.id === 'gate' && <GateSettings placement={placement} onConfigure={onConfigure} />}
      <p class="quiet">
        Weight {def.weight} · Power {def.idlePower} · Sheds {Math.round(def.venting)} heat per second
        {!placed && '. Tap the grid to place it'}
      </p>
    </section>
  );
}

function GateSettings({ placement, onConfigure }: Pick<InspectorProps, 'placement' | 'onConfigure'>) {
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
