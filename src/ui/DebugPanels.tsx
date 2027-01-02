import type { ComponentChildren } from 'preact';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { COOL_BELOW, COOL_EFFICIENCY, HOT_ABOVE, HOT_EFFICIENCY, RESTART_BELOW } from '../sim/content/tuning.ts';
import type { Cause, DebugRun, Problem } from '../sim/pipeline/debug-run.ts';
import type { ModuleStatus } from '../sim/pipeline/pipeline.ts';
import type { Trace, TraceStep } from '../sim/pipeline/trace.ts';
import { ELEMENT_NAMES, type Trick } from '../sim/content/effects.ts';
import { carries, plainPacket } from '../sim/pipeline/packet.ts';
import type { Build, ModuleDef, Packet, Shot } from '../sim/pipeline/types.ts';
import { heatBand } from './DebugGrid.tsx';
import { nameOf } from './Panels.tsx';

const TRICK_NAMES: Readonly<Record<Trick, string>> = {
  plasma: 'plasma', shatter: 'shatter', napalm: 'napalm', storm: 'storm',
  superconductor: 'superconductor', thermal: 'thermal shock', wildfire: 'wildfire', brittle: 'brittle',
  surge: 'surge', dense: 'dense', charged: 'charged', bypass: 'turned aside', forked: 'forked', wide: 'wide blasts',
};
/** Shorter waits are just packets taking turns. */
const NOTABLE_WAIT = 6;
const percent = (share: number) => `${Math.round(share * 100)}%`;
const BONUS = `${percent(COOL_EFFICIENCY - 1)} more damage`;
const PENALTY = `${percent(1 - HOT_EFFICIENCY)} less damage`;

/** Only some modules do more when cool and less when hot. */
function dependsOnEfficiency(module: string): boolean {
  const at = (efficiency: number) =>
    MODULES[module as ModuleId].process?.(plainPacket(100), { efficiency, temperature: 0.5, sinceLast: 1, input: 0, config: {}, bonus: 1, held: [], stats: (MODULES[module as ModuleId] as ModuleDef).stats ?? {}, shield: false });
  return JSON.stringify(at(1)) !== JSON.stringify(at(0.5));
}

export function HeatKey() {
  return (
    <p class="quiet key">
      <span style={{ '--swatch': '#2f6fb0' }}>
        Under {percent(COOL_BELOW)} heat: adds {BONUS}
      </span>
      <span style={{ '--swatch': '#b06a1c' }}>Normal</span>
      <span style={{ '--swatch': '#d2362c' }}>
        Over {percent(HOT_ABOVE)}: adds {PENALTY}
      </span>
    </p>
  );
}

export function seconds(tick: number): string {
  return (tick / 60).toFixed(2);
}

function causeText(build: Build, cause: Cause): string {
  if (cause.type === 'full-loop') return 'the loop is full';
  const name = nameOf(build, cause.placementId);
  if (cause.type === 'unconnected') return `${name} has an exit that leads nowhere`;
  return cause.type === 'overheated' ? `${name} is overheated` : `${name} is busy`;
}

function problemText(build: Build, problem: Problem): string {
  if (problem.type === 'battery') return 'The battery ran out';
  const name = nameOf(build, problem.placementId);
  return problem.type === 'overheated' ? `${name} overheated` : `Jam: ${causeText(build, problem.cause)}`;
}

interface ProblemListProps {
  build: Build;
  problems: Problem[];
  onOpen(problem: Problem): void;
}

export function ProblemList({ build, problems, onOpen }: ProblemListProps) {
  if (problems.length === 0) return <p class="quiet">Nothing goes wrong in these 30 seconds.</p>;
  return (
    <section aria-label="What goes wrong">
      <h2>What goes wrong</h2>
      <ul>
        {problems.map((p) => (
          <li key={`${p.type}${p.firstTick}`}>
            <button type="button" class="problem" onClick={() => onOpen(p)}>
              {problemText(build, p)}
              <small>
                {p.count > 1 ? `${p.count} times, first at` : 'At'} {seconds(p.firstTick)} s
              </small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface ModulePanelProps {
  run: DebugRun;
  build: Build;
  status: ModuleStatus;
  followed: number | undefined;
  onFollow(id: number): void;
}

export function ModulePanel({ run, build, status, followed, onFollow }: ModulePanelProps) {
  const stuck = run.whyStuck(status.placementId);
  let doing = { idle: 'Waiting for work', working: 'Working', blocked: '' }[status.state];
  if (stuck) doing = `Can't pass its packet on: ${causeText(build, stuck)}`;
  if (status.overheated) doing = `Shut down until it cools to ${percent(RESTART_BELOW)}`;
  const band = heatBand(status.temperature);
  const effect = status.overheated || band === 'warm' || !dependsOnEfficiency(status.module) ? '' : `, adds ${band === 'cool' ? BONUS : PENALTY}`;
  return (
    <section aria-label="Selected module">
      <h2>{nameOf(build, status.placementId)}</h2>
      <p class={stuck || status.overheated ? 'bad' : ''}>{doing}</p>
      <p>
        Heat {percent(status.temperature)}
        {effect}
      </p>
      {status.packets.map(({ packet }) => {
        const id = run.tracer.traceOf(packet)!.id;
        if (id === followed) return null;
        return (
          <button key={id} type="button" onClick={() => onFollow(id)}>
            Follow packet {id} ({describe(packet)})
          </button>
        );
      })}
    </section>
  );
}

function describe({ momentum, burn, blast, chill, arc, tricks }: Packet): string {
  const parts = [`${tidy(momentum)} damage`];
  if (blast > 0) parts.push(`${tidy(blast)} of it blast`);
  if (arc > 0) parts.push(`${tidy(arc)} of it lightning`);
  if (burn > 0) parts.push(`${tidy(burn)} burn`);
  if (chill > 0) parts.push(`${tidy(chill)} chill`);
  if (tricks) parts.push(...(Object.keys(tricks) as Trick[]).map((trick) => TRICK_NAMES[trick]));
  return parts.join(', ');
}

function asPacket({ damage, ...rest }: Shot): Packet {
  return { ...rest, cost: 0, momentum: damage };
}

/** One decimal at most, and none when it adds nothing. */
function tidy(value: number): string {
  return String(Math.round(value * 10) / 10);
}

interface PacketPanelProps {
  run: DebugRun;
  build: Build;
  trace: Trace | undefined;
  onNextStop(): void;
  onFollowNext(): void;
}

export function PacketPanel({ run, build, trace, onNextStop, onFollowNext }: PacketPanelProps) {
  if (!trace) {
    return (
      <section aria-label="Followed packet">
        <h2>Packet</h2>
        <p class="quiet">Not made yet at this point.</p>
      </section>
    );
  }
  const { end } = trace;
  return (
    <section aria-label="Followed packet">
      <h2>Packet {trace.id}</h2>
      {end ? (
        <button type="button" onClick={onFollowNext} disabled={run.finished}>
          Follow a new packet
        </button>
      ) : (
        <button type="button" onClick={onNextStop} disabled={run.finished}>
          Run to its next module
        </button>
      )}
      <ol class="history" aria-label="History, newest first">
        {end?.type === 'fired' && (
          <li>
            <strong>Fired</strong>
            <strong>{describe(asPacket(end.shot))}</strong>
          </li>
        )}
        {end?.type === 'burst' && (
          <li class="bad">
            <strong>Jammed and burst into heat</strong>
          </li>
        )}
        {historyRows(build, trace.steps)}
      </ol>
    </section>
  );
}

/** Newest first. Modules that just passed the packet along share a line. */
function historyRows(build: Build, steps: TraceStep[]): ComponentChildren[] {
  const rows: ComponentChildren[] = [];
  let passed: TraceStep[] = [];
  const closePassed = () => {
    if (passed.length === 0) return;
    const text = passed.length === 1 ? nameOf(build, passed[0].placementId) : `Passed through ${passed.length} modules`;
    rows.push(
      <li key={`pass${passed[0].arrivedAt}`} class="unchanged">
        {text}
      </li>,
    );
    passed = [];
  };
  steps.forEach((step, i) => {
    const notes = notesFor(build, step);
    // Barrels say nothing new, as the shot itself has its own line.
    if (notes.length === 0) return void passed.push(step);
    closePassed();
    const { before, after } = step;
    rows.push(
      <li key={i}>
        <span>{nameOf(build, step.placementId)}</span>
        <span>
          {before && after && before.momentum !== after.momentum ? `${tidy(before.momentum)} → ` : ''}
          {tidy((after ?? before)!.momentum)}
        </span>
        <small>{notes.join(', ')}</small>
      </li>,
    );
  });
  closePassed();
  return rows.reverse();
}

function notesFor(build: Build, step: TraceStep): string[] {
  const { before, after } = step;
  const notes: string[] = [];
  if (step.split) notes.push('split in two');
  if (step.joined > 0) notes.push(`joined ${step.joined} others`);
  if (before && after && !step.split && step.joined === 0) {
    if (after.charge !== before.charge) notes.push(`+${tidy(after.charge - before.charge)} charge`);
    const speed = (p: Packet) => Math.round((p.momentum / p.charge) * 100) / 100;
    if (speed(after) !== speed(before)) notes.push(`speed ${speed(before)} → ${speed(after)}`);
    if (after.burn !== before.burn) notes.push(`+${tidy(after.burn - before.burn)} burn`);
    if (after.blast !== before.blast) notes.push(`+${tidy(after.blast - before.blast)} blast`);
    if (after.arc !== before.arc) notes.push(`+${tidy(after.arc - before.arc)} lightning`);
    if (after.chill !== before.chill) notes.push(`+${tidy(after.chill - before.chill)} chill`);
  }
  const module = build.placements.find((p) => p.id === step.placementId)?.module;
  const needs = module ? (MODULES[module as ModuleId] as ModuleDef).needs : undefined;
  if (needs && before && after) {
    const lacking = needs.filter((element) => !carries(before, element)).map((element) => ELEMENT_NAMES[element]);
    notes.push(lacking.length > 0 ? `does nothing without ${lacking.join(' or ')}` : 'at work');
  }
  if (!before) notes.unshift(module && MODULES[module as ModuleId].echo ? 'an echo' : 'new slug');
  if (step.efficiency !== null && module && dependsOnEfficiency(module)) {
    if (step.efficiency > 1) notes.push(`cool: ${BONUS}`);
    if (step.efficiency < 1) notes.push(`too hot: ${PENALTY}`);
  }
  if (module && MODULES[module as ModuleId].delay && step.finishedAt !== null) {
    notes.push(`held for ${((step.finishedAt - step.arrivedAt) / 60).toFixed(1)} s`);
  }
  const waited = step.leftAt !== null && step.finishedAt !== null ? step.leftAt - step.finishedAt : 0;
  if (waited >= NOTABLE_WAIT) notes.push(`waited ${(waited / 60).toFixed(1)} s to leave`);
  return notes;
}
