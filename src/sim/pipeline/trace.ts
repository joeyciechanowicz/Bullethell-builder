import type { PipelineObserver } from './pipeline.ts';
import type { Packet, Shot, Work } from './types.ts';

export interface TraceStep {
  placementId: string;
  arrivedAt: number;
  /** When the module finished with it. Any time after that was spent waiting to leave. */
  finishedAt: number | null;
  leftAt: number | null;
  /** Null for the feeder that made it. */
  before: Packet | null;
  /** Null if it was fired, or held to join later packets. */
  after: Packet | null;
  /** Set where temperature changed how much the module added. */
  efficiency: number | null;
  /** How many packets joined it here. */
  joined: number;
  split: boolean;
}

export type TraceEnd =
  | { type: 'fired'; tick: number; shot: Shot }
  | { type: 'burst'; tick: number }
  | { type: 'joined'; tick: number; into: number };

/** The life of one packet. After a split, each part has its own. */
export interface Trace {
  id: number;
  steps: TraceStep[];
  end: TraceEnd | null;
}

/** Writes down what happens to every packet. */
export class PacketTracer implements PipelineObserver {
  readonly traces = new Map<number, Trace>();
  /** The step being simulated. */
  tick = 0;
  private readonly byPacket = new WeakMap<Packet, Trace>();
  private readonly held = new Map<string, Trace[]>();
  private readonly working = new Map<string, { traces: Trace[]; steps: TraceStep[] }>();

  traceOf(packet: Packet): Trace | undefined {
    return this.byPacket.get(packet);
  }

  fed(placementId: string, packet: Packet): void {
    const trace = this.create(packet, []);
    trace.steps.push({ ...this.newStep(placementId, null), after: packet, finishedAt: this.tick });
  }

  entered(placementId: string, packet: Packet, work: Work, efficiency: number): void {
    const trace = this.byPacket.get(packet)!;
    const step = this.newStep(placementId, { ...packet });
    if (work.nominalDamage) step.efficiency = efficiency;
    const outputs = (work.outputs ?? []).filter((p) => p !== null);
    const earlier = this.held.get(placementId) ?? [];

    if (outputs.length === 0 && !work.shot) {
      this.held.set(placementId, [...earlier, trace]);
    } else {
      this.held.delete(placementId);
      step.joined = earlier.length;
      for (const other of earlier) other.end = { type: 'joined', tick: this.tick, into: trace.id };
    }

    const past = [...trace.steps];
    step.split = outputs.length > 1;
    step.after = outputs[0] ?? null;
    trace.steps.push(step);
    const active = { traces: [trace], steps: [step] };
    outputs.forEach((output, i) => {
      if (i === 0) {
        this.byPacket.set(output, trace);
        return;
      }
      const part = { ...step, after: output };
      active.traces.push(this.create(output, [...past, part]));
      active.steps.push(part);
    });
    this.working.set(placementId, active);
  }

  finished(placementId: string, work: Work): void {
    const active = this.working.get(placementId)!;
    this.working.delete(placementId);
    for (const step of active.steps) step.finishedAt = this.tick;
    if (work.shot) active.traces[0].end = { type: 'fired', tick: this.tick, shot: work.shot };
  }

  stored(placementId: string, packet: Packet): void {
    this.byPacket.get(packet)!.steps.push({ ...this.newStep(placementId, { ...packet }), after: packet });
  }

  released(_placementId: string, packet: Packet): void {
    this.byPacket.get(packet)!.steps.at(-1)!.finishedAt = this.tick;
  }

  left(_placementId: string, packet: Packet): void {
    this.byPacket.get(packet)!.steps.at(-1)!.leftAt = this.tick;
  }

  burst(_placementId: string, packets: Packet[]): void {
    for (const packet of packets) this.byPacket.get(packet)!.end = { type: 'burst', tick: this.tick };
  }

  private create(packet: Packet, steps: TraceStep[]): Trace {
    const trace: Trace = { id: this.traces.size + 1, steps, end: null };
    this.traces.set(trace.id, trace);
    this.byPacket.set(packet, trace);
    return trace;
  }

  private newStep(placementId: string, before: Packet | null): TraceStep {
    return {
      placementId,
      before,
      after: null,
      arrivedAt: this.tick,
      finishedAt: null,
      leftAt: null,
      efficiency: null,
      joined: 0,
      split: false,
    };
  }
}
