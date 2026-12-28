import { BENCH_SECONDS } from '../bench.ts';
import { TICKS_PER_SECOND } from '../content/tuning.ts';
import { compileGrid, type GridNode } from './grid.ts';
import { Pipeline, type ModuleStatus, type PipelineEvent } from './pipeline.ts';
import { PacketTracer, type Trace } from './trace.ts';
import type { Build, ModuleCatalog, Suit } from './types.ts';

/** The same length as the bench test, so both show the same run. */
export const DEBUG_TICKS = BENCH_SECONDS * TICKS_PER_SECOND;

/** What a stuck packet is really waiting for, however many full modules lie in between. */
export type Cause =
  | { type: 'overheated' | 'busy'; placementId: string }
  | { type: 'unconnected'; placementId: string }
  | { type: 'full-loop' };

export type Problem = { firstTick: number; count: number } & (
  | { type: 'overheated'; placementId: string }
  | { type: 'jammed'; placementId: string; cause: Cause }
  | { type: 'battery' }
);

/** One held trigger, which can be stepped forwards, backwards or straight to any moment. */
export class DebugRun {
  gun!: Pipeline;
  tracer!: PacketTracer;
  /** Everything that goes wrong in the whole run, repeats counted together. */
  readonly problems: Problem[];
  /** When each barrel last fired. */
  lastShots = new Map<string, number>();

  private readonly build: Build;
  private readonly catalog: ModuleCatalog;
  private readonly suit: Suit;
  private readonly nodes: GridNode[];

  constructor(build: Build, catalog: ModuleCatalog, suit: Suit) {
    this.build = build;
    this.catalog = catalog;
    this.suit = suit;
    this.nodes = compileGrid(build, catalog);
    this.problems = this.findProblems();
    this.restart();
  }

  get tick(): number {
    return this.gun.tick;
  }

  get finished(): boolean {
    return this.tick >= DEBUG_TICKS;
  }

  step(): PipelineEvent[] {
    if (this.finished) return [];
    this.tracer.tick = this.tick + 1;
    const events = this.gun.step(true);
    for (const e of events) if (e.type === 'shot') this.lastShots.set(e.placementId, this.tick);
    return events;
  }

  /** The past can't be undone, but the same run always replays the same way. */
  seek(tick: number): void {
    const target = Math.max(0, Math.min(DEBUG_TICKS, Math.round(tick)));
    if (target < this.tick) this.restart();
    while (this.tick < target) this.step();
  }

  /** A packet's history by number, following it into whatever it joined. */
  trace(id: number): Trace | undefined {
    let trace = this.tracer.traces.get(id);
    while (trace?.end?.type === 'joined') trace = this.tracer.traces.get(trace.end.into);
    return trace;
  }

  /** Runs until a packet reaches its next module or its end. */
  toNextStop(id: number): void {
    const now = () => {
      const trace = this.trace(id);
      return trace && `${trace.id} ${trace.steps.length} ${trace.end?.type}`;
    };
    const from = now();
    while (!this.finished && now() === from) this.step();
  }

  /** Why a module can't pass on what it has, or null if it isn't stuck. */
  whyStuck(placementId: string, status: ModuleStatus[] = this.gun.status()): Cause | null {
    let at = status.findIndex((s) => s.placementId === placementId);
    if (status[at].state !== 'blocked') return null;
    const visited = new Set<number>();
    for (;;) {
      if (visited.has(at)) return { type: 'full-loop' };
      visited.add(at);
      const waiting = status[at].packets.find((p) => p.stage === 'waiting')!;
      const link = this.nodes[at].links[waiting.output!];
      if (!link) return { type: 'unconnected', placementId: status[at].placementId };
      const next = status[link.to];
      if (next.overheated) return { type: 'overheated', placementId: next.placementId };
      if (next.state !== 'blocked') return { type: 'busy', placementId: next.placementId };
      at = link.to;
    }
  }

  private restart(): void {
    this.tracer = new PacketTracer();
    this.gun = new Pipeline(this.build, this.catalog, this.suit, { observer: this.tracer });
    this.lastShots = new Map();
  }

  private findProblems(): Problem[] {
    const gun = new Pipeline(this.build, this.catalog, this.suit);
    const found = new Map<string, Problem>();
    const report = (key: string, problem: Problem) => {
      const known = found.get(key);
      if (known) known.count++;
      else found.set(key, problem);
    };
    let lowPower = false;
    while (gun.tick < DEBUG_TICKS) {
      // A jam clears itself as it happens, so its cause has to be read from just before.
      const before = gun.status();
      const events = gun.step(true);
      const once = { firstTick: gun.tick, count: 1 };
      for (const { type, placementId } of events) {
        if (type === 'overheated') report(`hot ${placementId}`, { ...once, type, placementId });
        if (type !== 'burst') continue;
        const cause = this.whyStuck(placementId, before) ?? { type: 'full-loop' };
        const key = cause.type === 'full-loop' ? 'loop' : `${cause.type} ${cause.placementId}`;
        report(`jam ${key}`, { ...once, type: 'jammed', placementId, cause });
      }
      if (gun.poweredSpeed < 1 && !lowPower) report('battery', { ...once, type: 'battery' });
      lowPower = gun.poweredSpeed < 1;
    }
    return [...found.values()].sort((a, b) => a.firstTick - b.firstTick);
  }
}
