import type { ComponentChildren } from 'preact';
import type { BenchResult, ShieldBenchResult } from '../sim/bench.ts';
import { DEFAULT_GATE_THRESHOLD, isLegendary, MODULES, type ModuleId } from '../sim/content/modules.ts';
import { ELEMENT_NAMES } from '../sim/content/effects.ts';
import { type Help, isBarrel, moduleDef, placeShape, type LayoutWarning } from '../sim/pipeline/grid.ts';
import type { Build, ModuleConfig, ModuleDef, Placement, Suit } from '../sim/pipeline/types.ts';
import { tierOf, TIERS } from '../sim/content/loot.ts';
import { learned } from '../sim/pipeline/graded.ts';
import { Amount } from './Icon.tsx';
import { countTraits, gainText, Grade, Learns, TierName, traitText } from './grades.tsx';

const SIDES = ['up', 'right', 'down', 'left'] as const;
const ARROWS = { up: '↑', right: '→', down: '↓', left: '←' };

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
        <strong data-testid="dps">{Math.round(bench.damagePerSecond)}</strong> damage/s
      </p>
      {build.placements.length > 0 && (
        <div class="bench-actions">
          <button type="button" aria-label="Watch it run" onClick={onWatch}>
            Watch
          </button>
          <button type="button" aria-label="Fight a horde" onClick={onFight}>
            Fight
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
        <dt>Power</dt>
        <dd class={bench.batteryEmptyAt === null ? '' : 'bad'}>
          <span class="figure">
            {bench.energyPerSecond.toFixed(0)} of {suit.recharge}/s
          </span>
          {bench.batteryEmptyAt !== null && `, empty after ${bench.batteryEmptyAt.toFixed(0)} s`}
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
            <dt>Overheats</dt>
            <dd class="bad">{bench.overheats}</dd>
          </>
        )}
        {bench.jams > 0 && (
          <>
            <dt>Jams</dt>
            <dd class="bad">{bench.jams}</dd>
          </>
        )}
      </dl>
      <Warnings warnings={[...warnings, ...bench.useless.map((id) => ({ placementId: id, message: uselessText(build, id) }))]} onSelect={onSelect} />
    </section>
  );
}

/** Why a module that needs an effect or two did nothing. */
function uselessText(build: Build, id: string): string {
  const { name, needs = [] } = moduleDef(MODULES, build.placements.find((p) => p.id === id)!);
  return `${name}: needs ${needs.map((n) => ELEMENT_NAMES[n]).join(' + ')} first`;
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
      <section class="bench" aria-label="Suit test">
        <p class="bench-empty">Empty suit</p>
      </section>
    );
  }
  if (!bench) return null;
  const hot = bench.hottest;
  const { stride, guard, mends } = bench.perks;
  const perks = [stride > 0 && `+${percent(stride)} speed`, guard > 0 && `−${percent(guard)} hurt`, mends > 0 && `+${Math.round(mends)} health a crate`].filter(Boolean).join(', ');
  return (
    <section class="bench" aria-label="Suit test">
      <h2>Suit test</h2>
      <p class="bench-main">
        <strong data-testid="blocked">{percent(bench.stopped)}</strong> blocked
      </p>
      <div class="bench-actions">
        <button type="button" aria-label="Fight a horde" onClick={onFight}>
          Fight
        </button>
      </div>
      <dl>
        {perks && (
          <>
            <dt class="unseen">You</dt>
            <dd class="perks">{perks}</dd>
          </>
        )}
        <dt>Small hits</dt>
        <dd>{percent(bench.swarm)}</dd>
        <dt>Big hits</dt>
        <dd>{percent(bench.brute)}</dd>
        {bench.missed > 0.005 && (
          <>
            <dt>Missed</dt>
            <dd class="bad">{percent(bench.missed)}</dd>
          </>
        )}
        {bench.sentBackPerSecond > 0 && (
          <>
            <dt>Reflected</dt>
            <dd>{bench.sentBackPerSecond.toFixed(0)}/s</dd>
          </>
        )}
        {bench.pulsesPerMinute > 0 && (
          <>
            <dt>Pulses</dt>
            <dd>{bench.pulsesPerMinute.toFixed(0)}/min</dd>
          </>
        )}
        <dt>Power</dt>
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
            <dt>Overheats</dt>
            <dd class="bad">{bench.overheats}</dd>
          </>
        )}
      </dl>
      <Warnings warnings={warnings} onSelect={onSelect} />
    </section>
  );
}

interface InspectorProps {
  placement: Placement;
  /** Or only picked from the list so far. */
  placed: boolean;
  /** What its neighbours do for it. */
  help?: Help;
  onConfigure(config: ModuleConfig): void;
  /** Left out for modules that can't be upgraded. */
  onUpgrade?(): void;
}

export function Inspector({ placement, placed, help, onConfigure, onUpgrade }: InspectorProps) {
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
            Upgrade
          </button>
        )}
      </header>
      {isLegendary(module as ModuleId) && (
        <p>
          <TierName tier="legendary" /> {traits.length > 0 && `${MODULES[module as ModuleId].name} +${traits.length}`}
        </p>
      )}
      <p>{def.description}</p>
      {help && helpText(help, def) && <p class="gained">{helpText(help, def)}</p>}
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
      <p class="chips">
        <Amount icon="weight" value={def.weight} label="weight" />
        <Amount icon="power" value={def.idlePower} label="power" />
        <Amount icon="cooling" value={`${Math.round(def.venting)}/s`} label="cooling" />
      </p>
    </section>
  );
}

/** What its neighbours add to a module, or nothing. */
function helpText({ pace, stronger, twins, drills }: Help, def: ModuleDef): string {
  const barrel = isBarrel(def);
  return [
    pace > 1 && (def.process || def.feeder || def.collector) && `+${percent(pace - 1)} speed`,
    stronger > 0 && `+${percent(stronger)} strength`,
    barrel && twins > 0 && `2nd shot at ${percent(twins)}`,
    barrel && drills > 0 && `pierces +${drills}`,
  ]
    .filter(Boolean)
    .join(', ');
}

function GateSettings({ placement, onConfigure }: Pick<InspectorProps, 'placement' | 'onConfigure'>) {
  const threshold = placement.config?.threshold ?? DEFAULT_GATE_THRESHOLD;
  const swapped = placement.config?.swapped ?? false;
  const sides = placeShape(MODULES.gate, placement).outputs.map((o) => SIDES[o.dir]);
  const [released, heldBack] = swapped ? [sides[1], sides[0]] : sides;
  return (
    <div class="gate-settings">
      <label>
        Charge
        <input
          type="number"
          aria-label="Release at charge"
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
      <p class="gate-ways" role="img" aria-label={`${threshold} or more ${released}, less ${heldBack}`}>
        <span>
          ≥ {threshold} <b>{ARROWS[released]}</b>
        </span>
        <span>
          &lt; {threshold} <b>{ARROWS[heldBack]}</b>
        </span>
      </p>
      <button type="button" onClick={() => onConfigure({ threshold, swapped: !swapped })}>
        Swap exits
      </button>
    </div>
  );
}
