import {
  BROWNOUT_SPEED,
  BURN_PER_HEAT,
  BURST_HEAT_PER_DAMAGE,
  CONDUCTION,
  COOL_BELOW,
  COOL_EFFICIENCY,
  ENERGY_PER_DAMAGE,
  HEAT_PER_DAMAGE,
  HOT_ABOVE,
  HOT_EFFICIENCY,
  JAM_TICKS,
  MOST_GUARD,
  MOST_STRIDE,
  RESTART_BELOW,
  TICKS_PER_SECOND,
  TWIN_ANGLE,
} from '../content/tuning.ts';
import { Battery } from './battery.ts';
import { carries, combined, plainPacket, scaled } from './packet.ts';
import { compileGrid, type GridNode, type Help, helpFor, reinforced } from './grid.ts';
import type { Build, ModuleCatalog, Packet, Shot, Suit, Work } from './types.ts';

const DT = 1 / TICKS_PER_SECOND;
const EPSILON = 1e-9;
const NO_STATS = {};
/** Pumps leave modules alone once they are this cool, to save power. */
const COOLANT_TARGET = COOL_BELOW / 2;

export type PipelineEvent =
  | { type: 'shot'; placementId: string; shot: Shot }
  | { type: 'burst'; placementId: string; heat: number }
  /** Shield: damage that got to the end of the grid. */
  | { type: 'leaked'; placementId: string; charge: number }
  /** Shield: shoves away enemies this near. */
  | { type: 'pulse'; placementId: string; radius: number; share: number }
  | { type: 'overheated'; placementId: string }
  | { type: 'restarted'; placementId: string };

export interface PipelineOptions {
  /** Set false to hold every module at working temperature. */
  thermal?: boolean;
  /** Packets that leave by an unconnected output, or get stuck, reach the player. */
  shield?: boolean;
  /** Another grid's battery to draw from. That grid keeps it filled, so it must step first. */
  battery?: Battery;
  /** Told about every packet's movements. */
  observer?: PipelineObserver;
}

export interface PipelineObserver {
  /** A feeder or an echo made a new packet. */
  fed(placementId: string, packet: Packet): void;
  entered(placementId: string, packet: Packet, work: Work, efficiency: number): void;
  finished(placementId: string, work: Work): void;
  left(placementId: string, packet: Packet): void;
  /** Put away for a while in a module that holds several at once, then ready to leave. */
  stored(placementId: string, packet: Packet): void;
  released(placementId: string, packet: Packet): void;
  burst(placementId: string, packets: Packet[]): void;
}

export interface CarriedPacket {
  packet: Packet;
  /** The port it came in by, or null for a feeder's own packets. */
  input: number | null;
  /** The port it will leave by, or null if it is being held or fired. */
  output: number | null;
  stage: 'working' | 'waiting' | 'held';
}

export interface PipelineTotals {
  /** Damage that feeders put in for free. */
  slugDamage: number;
  /** Damage and burn that an echo chamber put in for free. */
  echoedDamage: number;
  echoedBurn: number;
  shots: number;
  damageFired: number;
  burnFired: number;
  energyUsed: number;
  /** Made from heat, and from blocked hits. */
  energyMade: number;
  /** Heat from adding damage and from bursts. */
  heatMade: number;
  bursts: number;
  /** Shield: damage caught, and where it went. What was sent back counts as fired. */
  caught: number;
  absorbed: number;
  leaked: number;
}

export interface ModuleStatus {
  placementId: string;
  module: string;
  /** 0 is cold, 1 is overheated. */
  temperature: number;
  overheated: boolean;
  state: 'idle' | 'working' | 'blocked';
  /** 0 to 1 through the current packet. */
  progress: number;
  packets: CarriedPacket[];
  /** Whether nothing that came through had what it needs. */
  useless: boolean;
}

interface Runtime {
  grid: GridNode;
  /** Touches something that keeps it from shutting down. */
  sheltered: boolean;
  help: Help;
  heat: number;
  /** Heat made this step, applied once every module has acted. */
  newHeat: number;
  overheated: boolean;
  work: Work | null;
  /** The packet being worked on, as it arrived. */
  arrived: Packet | null;
  progress: number;
  outbox: (Packet | null)[];
  held: Packet[];
  /** Steps since the packets in the outbox became ready to leave. */
  blockedTicks: number;
  lastInput: number;
  /** The step its newest packet arrived on. */
  lastArrival: number;
  /** Until a feeder or collector can send its next packet. */
  cooldown: number;
  /** Collector: hits waiting to become packets. */
  queue: number[];
  /** Delay: when each held packet is due. */
  due: number[];
  /** Pulse: damage stored so far. */
  stored: number;
  /** Packets that came without what it needs, and those it could use. */
  wasted: number;
  used: number;
  /** Echo: packets since the last copy. */
  passed: number;
  /** Echo: a copy waiting for the packet it was made from to leave. */
  copy: Packet | null;
}

/** What a suit does for whoever wears it, besides handling hits. */
export interface Perks {
  /** How much faster you walk, as a share. */
  stride: number;
  /** The share of whatever gets past the shield that is kept off you. */
  guard: number;
  /** Health you get back at each crate. */
  mends: number;
}

interface Move {
  from: number;
  output: number;
  to: number;
  input: number;
}

/**
 * Runs one grid at a fixed 60 steps per second. Within a step every module first acts on
 * its own state, then heat moves, then packets move, so no module gets to go "first".
 */
export class Pipeline {
  readonly totals: PipelineTotals = {
    slugDamage: 0,
    echoedDamage: 0,
    echoedBurn: 0,
    shots: 0,
    damageFired: 0,
    burnFired: 0,
    energyUsed: 0,
    energyMade: 0,
    heatMade: 0,
    bursts: 0,
    caught: 0,
    absorbed: 0,
    leaked: 0,
  };
  /** Steps completed so far. */
  tick = 0;
  /** Multiplies the heat every module sheds. */
  cooling = 1;
  /** 1 normally; lower while the battery cannot keep up. */
  poweredSpeed = 1;
  perks: Readonly<Perks>;

  private nodes: Runtime[];
  private readonly thermal: boolean;
  private readonly shield: boolean;
  private power: Battery;
  private sharesBattery: boolean;
  private observer?: PipelineObserver;
  private events: PipelineEvent[] = [];

  constructor(build: Build, catalog: ModuleCatalog, suit: Suit, options: PipelineOptions = {}) {
    this.thermal = options.thermal ?? true;
    this.shield = options.shield ?? false;
    this.power = options.battery ?? new Battery(suit);
    this.sharesBattery = options.battery !== undefined;
    this.observer = options.observer;
    this.nodes = compileGrid(build, catalog).map((grid, _, all) => ({
      grid,
      sheltered: grid.neighbours.some((nb) => all[nb.index].def.shelters),
      help: helpFor(grid, all.map(({ def }) => def)),
      heat: 0,
      newHeat: 0,
      overheated: false,
      work: null,
      arrived: null,
      progress: 0,
      outbox: new Array<Packet | null>(grid.def.outputs.length).fill(null),
      held: [],
      blockedTicks: 0,
      lastInput: -1,
      lastArrival: -Infinity,
      cooldown: 0,
      queue: [],
      due: [],
      stored: 0,
      wasted: 0,
      used: 0,
      passed: 0,
      copy: null,
    }));
    this.perks = this.addUp();
  }

  private addUp(): Perks {
    const defs = this.nodes.map((n) => n.grid.def);
    return {
      stride: Math.min(MOST_STRIDE, defs.reduce((sum, { stride = 0 }) => sum + stride, 0)),
      // Each takes its share of what the others let through.
      guard: Math.min(MOST_GUARD, 1 - defs.reduce((left, { guard = 0 }) => left * Math.max(0, 1 - guard), 1)),
      mends: defs.reduce((sum, { mends = 0 }) => sum + mends, 0),
    };
  }

  /** Makes some kinds of modules stronger than they were built, each by a share. Replaces what was set before. */
  strengthen(extra: (module: string) => number): void {
    const defs = reinforced(this.nodes.map((n) => n.grid), extra);
    // Copies made for looking ahead share the old ones.
    this.nodes.forEach((n, i) => (n.grid = { ...n.grid, def: defs[i] }));
    for (const n of this.nodes) n.help = helpFor(n.grid, defs);
    this.perks = this.addUp();
  }

  /** An independent copy in the same state, for looking ahead. */
  clone(): Pipeline {
    const copy: Pipeline = Object.create(Pipeline.prototype);
    Object.assign(copy, this, {
      totals: { ...this.totals },
      events: [],
      observer: undefined,
      power: this.power.clone(),
      sharesBattery: false,
    });
    copy.nodes = this.nodes.map((n) => ({
      ...n,
      work: n.work && { ...n.work, outputs: n.work.outputs?.map(copyPacket) },
      outbox: n.outbox.map(copyPacket),
      held: n.held.map((p) => ({ ...p })),
      queue: [...n.queue],
      due: [...n.due],
      copy: copyPacket(n.copy),
    }));
    return copy;
  }

  /** Energy left. */
  get battery(): number {
    return this.power.charge;
  }

  /** The battery itself, for another grid to share. */
  get supply(): Battery {
    return this.power;
  }

  /** Charge still somewhere in the grid. */
  get holding(): number {
    let charge = 0;
    for (const n of this.nodes) {
      for (const hit of n.queue) charge += hit;
      // A module holding packets to fuse keeps the newest in both places.
      for (const p of n.held) if (p !== n.arrived) charge += p.charge;
      if (n.arrived) charge += n.arrived.charge;
      for (const p of [...n.outbox, n.copy]) charge += p?.charge ?? 0;
    }
    return charge;
  }

  /** How much more its collectors could catch right now, from 0 to 1. */
  get room(): number {
    let free = 0;
    let total = 0;
    for (const { grid, overheated, queue } of this.nodes) {
      if (!grid.def.collector) continue;
      total += grid.def.collector.queue;
      if (!overheated) free += grid.def.collector.queue - queue.length;
    }
    return total === 0 ? 0 : free / total;
  }

  /** How near the fullest pulse emitter is to going off, from 0 to 1. */
  get pulseCharge(): number {
    let most = 0;
    for (const { grid, stored } of this.nodes) if (grid.def.pulse) most = Math.max(most, stored / grid.def.pulse.capacity);
    return Math.min(1, most);
  }

  /** Takes a hit into the collector with the most room. Returns false if none has any. */
  receive(damage: number): boolean {
    let best: Runtime | null = null;
    let most = 0;
    for (const n of this.nodes) {
      const { collector } = n.grid.def;
      if (!collector || n.overheated || collector.queue - n.queue.length <= most) continue;
      best = n;
      most = collector.queue - n.queue.length;
    }
    if (!best) return false;
    best.queue.push(damage);
    this.totals.caught += damage;
    return true;
  }

  /** Whether any module is shut down by heat. */
  get overheated(): boolean {
    return this.nodes.some((n) => n.overheated);
  }

  /** Advances one step and returns what happened during it. */
  step(triggerHeld: boolean): PipelineEvent[] {
    this.events = [];
    this.updatePower();
    const heatDraws = this.runModules(triggerHeld);
    if (this.thermal) {
      this.applyNewHeat();
      this.pullHeat(heatDraws);
      this.spreadHeat();
    }
    this.movePackets();
    this.burstJams();
    if (this.thermal) {
      this.applyNewHeat();
      this.updateOverheating();
    }
    this.tick++;
    return this.events;
  }

  status(): ModuleStatus[] {
    return this.nodes.map((n) => {
      return {
        placementId: n.grid.placement.id,
        module: n.grid.def.id,
        temperature: temperature(n),
        overheated: n.overheated,
        state: n.work ? 'working' : isEmpty(n) ? 'idle' : 'blocked',
        progress: n.work ? n.progress / n.work.ticks : 0,
        packets: carried(n),
        useless: n.wasted > 0 && n.used === 0,
      };
    });
  }

  private updatePower(): void {
    if (!this.sharesBattery) this.power.refill();
    let demand = 0;
    for (const n of this.nodes) demand += this.energyDemand(n);
    // Slowing to match the supply, not just to half, means an empty battery can never
    // hand out free damage however large the packet is.
    this.poweredSpeed = demand <= this.battery ? 1 : Math.min(BROWNOUT_SPEED, this.battery / demand);
  }

  /** Energy this module wants in one step at full speed. */
  private energyDemand(n: Runtime): number {
    if (n.overheated) return 0;
    if (n.work) return ((n.work.nominalDamage ?? 0) * ENERGY_PER_DAMAGE * n.help.pace) / n.work.ticks;
    if (n.grid.def.coolant && this.thermal && this.coolable(n).length > 0) {
      return n.grid.def.coolant.energyPerSecond * DT;
    }
    return 0;
  }

  private coolable(n: Runtime): Runtime[] {
    return this.hotterThan(COOLANT_TARGET, n);
  }

  /** Neighbours above a temperature. */
  private hotterThan(limit: number, n: Runtime): Runtime[] {
    return n.grid.neighbours.map((nb) => this.nodes[nb.index]).filter((nb) => temperature(nb) > limit);
  }

  private spend(energy: number): void {
    this.power.spend(energy);
    this.totals.energyUsed += energy;
  }

  private addHeat(n: Runtime, heat: number): void {
    this.totals.heatMade += heat;
    if (this.thermal) n.newHeat += heat;
  }

  private applyNewHeat(): void {
    for (const n of this.nodes) {
      n.heat += n.newHeat;
      n.newHeat = 0;
    }
  }

  private runModules(triggerHeld: boolean): HeatDraw[] {
    const draws: HeatDraw[] = [];
    for (const n of this.nodes) {
      const { def } = n.grid;
      if (n.overheated) continue;

      if (def.feeder) {
        n.cooldown = Math.max(0, n.cooldown - n.help.pace);
        if (triggerHeld && n.cooldown === 0 && isEmpty(n)) {
          const { charge, cost = charge, intervalTicks, velocity } = def.feeder;
          const slug = plainPacket(charge, cost);
          slug.momentum *= velocity?.(temperature(n)) ?? 1;
          n.outbox[0] = slug;
          n.cooldown = intervalTicks;
          this.observer?.fed(n.grid.placement.id, slug);
          this.totals.slugDamage += slug.momentum;
        }
      }

      if (def.collector) {
        n.cooldown = Math.max(0, n.cooldown - n.help.pace);
        if (n.cooldown === 0 && n.queue.length > 0 && isEmpty(n)) {
          const hit = n.queue.shift()!;
          const cushioned = Math.min(hit, def.collector.cushion ?? 0);
          n.cooldown = def.collector.intervalTicks;
          if (cushioned > 0) this.recordAbsorbed(n, cushioned);
          if (hit > cushioned) {
            n.outbox[0] = plainPacket(hit - cushioned);
            this.observer?.fed(n.grid.placement.id, n.outbox[0]);
          }
        }
      }

      if (def.delay && n.held.length > 0 && this.tick >= n.due[0] && isEmpty(n)) {
        const packet = this.soaked(n, n.held.shift()!, def.delay.soak ?? 0);
        n.due.shift();
        n.blockedTicks = 0;
        if (packet) {
          n.outbox[0] = packet;
          this.observer?.released(n.grid.placement.id, packet);
        }
      }

      if (n.copy && !n.work && isEmpty(n)) {
        n.outbox[0] = n.copy;
        n.copy = null;
        n.blockedTicks = 0;
      }

      if (def.coolant) {
        const energy = this.energyDemand(n) * this.poweredSpeed;
        this.spend(energy);
        // One that needs no power keeps going with an empty battery.
        const speed = def.coolant.energyPerSecond > 0 ? this.poweredSpeed : 1;
        draws.push({ amount: def.coolant.heatPerSecond * DT * speed, sources: this.coolable(n), packet: null });
      }

      if (def.heatEngine) {
        const { heatPerSecond, energyPerHeat, above } = def.heatEngine;
        draws.push({ amount: heatPerSecond * DT, sources: this.hotterThan(above, n), packet: null, energyPerHeat });
      }

      if (def.pulse && n.stored >= def.pulse.capacity && this.battery >= def.pulse.energy) {
        n.stored = 0;
        this.spend(def.pulse.energy);
        this.addHeat(n, def.pulse.heat);
        this.events.push({ type: 'pulse', placementId: n.grid.placement.id, radius: def.pulse.radius, share: def.pulse.share ?? 0 });
      }

      if (def.overflowTicks && n.blockedTicks >= def.overflowTicks) this.turnAside(n, def.overflowTicks);

      if (n.work) {
        const nominal = n.work.nominalDamage ?? 0;
        const wanted = (nominal > 0 ? this.poweredSpeed : 1) * n.help.pace;
        const progress = Math.min(wanted, n.work.ticks - n.progress);
        n.progress += progress;
        const damageShare = (nominal * progress) / n.work.ticks;
        this.spend(damageShare * ENERGY_PER_DAMAGE);
        this.addHeat(n, damageShare * HEAT_PER_DAMAGE + ((n.work.heat ?? 0) * progress) / n.work.ticks);
        if (n.progress >= n.work.ticks - EPSILON) this.finishWork(n, n.work, draws);
      }
    }
    return draws;
  }

  /** Moves a waiting packet to the other output, over and over until one of them takes it. */
  private turnAside(n: Runtime, every: number): void {
    if (n.blockedTicks % every !== 0) return;
    const from = n.outbox.findIndex((p) => p !== null);
    const to = 1 - from;
    if (from === -1 || (!n.grid.links[to] && !this.shield)) return;
    const packet = n.outbox[from]!;
    const { bypass } = n.grid.def;
    if (bypass && to === 1) packet.tricks = combined(packet.tricks, { bypass });
    n.outbox[to] = packet;
    n.outbox[from] = null;
  }

  /** What a packet has become by waiting. A hit can be gone by then. */
  private soaked(n: Runtime, packet: Packet, soak: number): Packet | null {
    if (soak === 0) return packet;
    if (!this.shield) return { ...packet, charge: packet.charge + soak, momentum: packet.momentum + soak };
    const taken = Math.min(packet.charge, soak);
    this.recordAbsorbed(n, taken);
    return taken < packet.charge ? scaled(packet, 1 - taken / packet.charge) : null;
  }

  private finishWork(n: Runtime, work: Work, draws: HeatDraw[]): void {
    n.work = null;
    n.arrived = null;
    n.progress = 0;
    n.blockedTicks = 0;
    n.outbox = n.grid.def.outputs.map((_, i) => work.outputs?.[i] ?? null);
    this.observer?.finished(n.grid.placement.id, work);
    if (work.drawHeat) {
      const packet = n.outbox.find((p) => p !== null) ?? null;
      const sources = n.grid.neighbours.map((nb) => this.nodes[nb.index]);
      draws.push({ amount: work.drawHeat, sources, packet, burnPerHeat: work.burnPerHeat });
    }
    if (work.shedHeat) draws.push({ amount: work.shedHeat, sources: n.grid.neighbours.map((nb) => this.nodes[nb.index]), packet: null });
    if (work.pushHeat) {
      const { neighbours } = n.grid;
      const into = neighbours.length > 0 ? neighbours.map((nb) => this.nodes[nb.index]) : [n];
      for (const other of into) this.addHeat(other, work.pushHeat / into.length);
    }
    if (work.absorbed) this.recordAbsorbed(n, work.absorbed);
    if (work.shot) {
      const { twins, drills } = n.help;
      const shot = drills > 0 ? { ...work.shot, pierce: work.shot.pierce + drills } : work.shot;
      this.fire(n, shot);
      // To either side in turn.
      if (twins > 0) this.fire(n, { ...weaker(shot, twins), turn: this.totals.shots % 4 === 1 ? TWIN_ANGLE : -TWIN_ANGLE });
    }
  }

  private fire(n: Runtime, shot: Shot): void {
    this.totals.shots++;
    this.totals.damageFired += shot.damage;
    this.totals.burnFired += shot.burn;
    this.events.push({ type: 'shot', placementId: n.grid.placement.id, shot });
  }

  private recordAbsorbed(n: Runtime, damage: number): void {
    this.totals.absorbed += damage;
    const emitters = n.grid.neighbours.map((nb) => this.nodes[nb.index]).filter((nb) => nb.grid.def.pulse);
    for (const e of emitters) e.stored += damage / emitters.length;
    for (const { index } of n.grid.neighbours) {
      const { siphon, bonus = 1 } = this.nodes[index].grid.def;
      const energy = damage * (siphon?.energyPerDamage ?? 0) * bonus;
      this.power.gain(energy);
      this.totals.energyMade += energy;
    }
  }

  /** Igniters and pumps take heat together, sharing fairly when they compete for a module. */
  private pullHeat(draws: HeatDraw[]): void {
    const requested = new Map<Runtime, number>();
    const requests: { draw: HeatDraw; source: Runtime; amount: number }[] = [];
    for (const draw of draws) {
      let available = 0;
      for (const s of draw.sources) available += s.heat;
      if (available <= 0) continue;
      const take = Math.min(draw.amount, available);
      for (const source of draw.sources) {
        const amount = (take * source.heat) / available;
        requests.push({ draw, source, amount });
        requested.set(source, (requested.get(source) ?? 0) + amount);
      }
    }
    const granted = requests.map((r) => r.amount * Math.min(1, r.source.heat / (requested.get(r.source) || 1)));
    requests.forEach((r, i) => {
      r.source.heat = Math.max(0, r.source.heat - granted[i]);
      if (r.draw.packet) r.draw.packet.burn += granted[i] * (r.draw.burnPerHeat ?? BURN_PER_HEAT);
      if (r.draw.energyPerHeat) {
        this.power.gain(granted[i] * r.draw.energyPerHeat);
        this.totals.energyMade += granted[i] * r.draw.energyPerHeat;
      }
    });
  }

  private spreadHeat(): void {
    const change = new Float64Array(this.nodes.length);
    this.nodes.forEach((n, i) => {
      const t = temperature(n);
      change[i] -= Math.min(n.heat, n.grid.def.venting * this.cooling * t * DT);
      for (const nb of n.grid.neighbours) {
        if (nb.index <= i) continue;
        const other = this.nodes[nb.index];
        const conducts = Math.max(n.grid.def.conducts ?? 1, other.grid.def.conducts ?? 1);
        const flow = CONDUCTION * conducts * nb.edges * (t - temperature(other)) * DT;
        change[i] -= flow;
        change[nb.index] += flow;
      }
    });
    this.nodes.forEach((n, i) => (n.heat = Math.max(0, n.heat + change[i])));
  }

  private updateOverheating(): void {
    for (const n of this.nodes) {
      const { valve } = n.grid.def;
      if (valve || n.sheltered) n.heat = Math.min(n.heat, n.grid.def.heatCapacity * (valve ?? 1));
      const t = temperature(n);
      if (!n.overheated && !n.sheltered && t >= 1 && !n.grid.def.fireproof) {
        n.overheated = true;
        this.events.push({ type: 'overheated', placementId: n.grid.placement.id });
      } else if (n.overheated && t < RESTART_BELOW) {
        n.overheated = false;
        this.events.push({ type: 'restarted', placementId: n.grid.placement.id });
      }
    }
  }

  /**
   * All packets that can move do so at once. A module counts as free if its own packet is
   * leaving in the same step, which lets a completely full loop keep turning.
   */
  private movePackets(): void {
    if (this.shield) this.letThrough();
    const candidates = new Map<number, Move[]>();
    this.nodes.forEach((n, from) => {
      n.outbox.forEach((p, output) => {
        const link = n.grid.links[output];
        if (!p || !link || this.nodes[link.to].overheated) return;
        const move = { from, output, ...link };
        const rivals = candidates.get(link.to);
        if (rivals) rivals.push(move);
        else candidates.set(link.to, [move]);
      });
    });
    if (candidates.size === 0) return;

    // Where several lines compete for one module, the line that went last waits.
    const chosen = new Map<number, Move>();
    for (const [to, moves] of candidates) {
      moves.sort((a, b) => a.input - b.input);
      const last = this.nodes[to].lastInput;
      chosen.set(to, moves.find((m) => m.input > last) ?? moves[0]);
    }

    let moves = this.possibleMoves(chosen);
    for (const [to, rivals] of [...candidates].sort((a, b) => a[0] - b[0])) {
      if (rivals.length < 2 || moves.some((m) => m.to === to)) continue;
      // Its turn, but it can't be let in. Let another line through if that unblocks things.
      const preferred = chosen.get(to)!;
      for (const rival of rivals) {
        if (rival === preferred) continue;
        chosen.set(to, rival);
        const attempt = this.possibleMoves(chosen);
        if (attempt.length > moves.length) {
          moves = attempt;
          break;
        }
        chosen.set(to, preferred);
      }
    }

    const packets = moves.map((m) => {
      const from = this.nodes[m.from];
      const packet = from.outbox[m.output]!;
      from.outbox[m.output] = null;
      this.observer?.left(from.grid.placement.id, packet);
      return packet;
    });
    moves.forEach((m, i) => this.accept(this.nodes[m.to], packets[i], m.input));
  }

  /** Starts by assuming every chosen move works, then removes those that can't until it settles. */
  private possibleMoves(chosen: ReadonlyMap<number, Move>): Move[] {
    let moves = [...chosen.values()];
    for (;;) {
      const leaving = new Map<number, number>();
      for (const m of moves) leaving.set(m.from, (leaving.get(m.from) ?? 0) + 1);
      const possible = moves.filter((m) => {
        const target = this.nodes[m.to];
        const { delay } = target.grid.def;
        if (delay) return target.held.length < delay.capacity;
        const waiting = target.outbox.reduce((count, p) => count + (p ? 1 : 0), 0);
        return !target.work && !target.copy && (leaving.get(m.to) ?? 0) === waiting;
      });
      if (possible.length === moves.length) return moves;
      moves = possible;
    }
  }

  private accept(n: Runtime, packet: Packet, input: number): void {
    n.lastInput = input;
    n.progress = 0;
    if (n.grid.def.delay) {
      n.held.push(packet);
      n.due.push(this.tick + n.grid.def.delay.ticks);
      this.observer?.stored(n.grid.placement.id, packet);
      return;
    }
    n.arrived = packet;
    const sinceLast = this.tick - n.lastArrival;
    n.lastArrival = this.tick;
    const { echo, fireproof } = n.grid.def;
    if (echo && !packet.echoed && ++n.passed >= echo.every) this.copy(n, packet);
    const output = Math.max(this.thermal ? efficiency(temperature(n)) : 1, fireproof ? 1 : 0);
    const { needs } = n.grid.def;
    if (needs && !needs.every((element) => carries(packet, element))) {
      n.wasted++;
      n.work = { ticks: 2, outputs: [packet] };
      this.observer?.entered(n.grid.placement.id, packet, n.work, output);
      return;
    }
    n.used++;
    n.work = n.grid.def.process!(packet, {
      efficiency: output,
      temperature: temperature(n),
      sinceLast,
      input,
      config: n.grid.placement.config ?? {},
      bonus: n.grid.def.bonus ?? 1,
      stats: n.grid.def.stats ?? NO_STATS,
      shield: this.shield,
      held: n.held,
    });
    this.observer?.entered(n.grid.placement.id, packet, n.work, output);
  }

  /** Neither the packet nor its copy can be copied again, or a loop would make damage without end. */
  private copy(n: Runtime, packet: Packet): void {
    n.passed = 0;
    packet.echoed = true;
    n.copy = scaled(packet, n.grid.def.bonus ?? 1);
    this.observer?.fed(n.grid.placement.id, n.copy);
    this.totals.echoedDamage += n.copy.momentum;
    this.totals.echoedBurn += n.copy.burn;
    this.addHeat(n, n.copy.momentum * HEAT_PER_DAMAGE);
  }

  /** Whatever reaches an open end of a shield gets to the player. */
  private letThrough(): void {
    for (const n of this.nodes) {
      n.outbox.forEach((p, output) => {
        if (!p || n.grid.links[output]) return;
        n.outbox[output] = null;
        this.leak(n, p);
      });
    }
  }

  private leak(n: Runtime, { charge }: Packet): void {
    this.totals.leaked += charge;
    this.events.push({ type: 'leaked', placementId: n.grid.placement.id, charge });
  }

  private burstJams(): void {
    for (const n of this.nodes) {
      // Feeders and collectors with nowhere to send a packet simply wait.
      if (n.grid.def.feeder || n.grid.def.collector || isEmpty(n)) continue;
      if (++n.blockedTicks < JAM_TICKS) continue;
      let heat = 0;
      const stuck = [...n.outbox, n.copy].filter((p) => p !== null);
      for (const p of stuck) {
        // A jam must never be a free way to get rid of a hit.
        if (this.shield) this.leak(n, p);
        else heat += p.momentum * BURST_HEAT_PER_DAMAGE + p.burn;
      }
      this.observer?.burst(n.grid.placement.id, stuck);
      n.outbox.fill(null);
      n.copy = null;
      n.blockedTicks = 0;
      this.addHeat(n, heat);
      this.totals.bursts++;
      this.events.push({ type: 'burst', placementId: n.grid.placement.id, heat });
    }
  }
}

interface HeatDraw {
  amount: number;
  sources: Runtime[];
  /** Receives the heat as burn; null when it is simply removed. */
  packet: Packet | null;
  /** If not the usual. */
  burnPerHeat?: number;
  /** Set when the heat charges the battery. */
  energyPerHeat?: number;
}

function carried(n: Runtime): CarriedPacket[] {
  const input = n.lastInput === -1 ? null : n.lastInput;
  const list: CarriedPacket[] = [];
  for (const packet of n.held) if (packet !== n.arrived) list.push({ packet, input, output: null, stage: 'held' });
  if (n.copy) list.push({ packet: n.copy, input, output: null, stage: 'held' });
  const leaving = n.work ? (n.work.outputs ?? []) : n.outbox;
  const stage = n.work ? 'working' : 'waiting';
  leaving.forEach((packet, output) => packet && list.push({ packet, input, output, stage }));
  if (n.work && n.arrived && !leaving.some((p) => p)) list.push({ packet: n.arrived, input, output: null, stage });
  return list;
}

/** The same shot with a share of everything it deals. */
function weaker(shot: Shot, share: number): Shot {
  const { damage, charge, burn, blast, chill, arc } = shot;
  return { ...shot, damage: damage * share, charge: charge * share, burn: burn * share, blast: blast * share, chill: chill * share, arc: arc * share };
}

function copyPacket(p: Packet | null): Packet | null {
  return p && { ...p };
}

function isEmpty(n: Runtime): boolean {
  return !n.outbox.some((p) => p !== null);
}

function temperature(n: Runtime): number {
  return n.heat / n.grid.def.heatCapacity;
}

function efficiency(t: number): number {
  if (t < COOL_BELOW) return COOL_EFFICIENCY;
  if (t > HOT_ABOVE) return HOT_EFFICIENCY;
  return 1;
}
