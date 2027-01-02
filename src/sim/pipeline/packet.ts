import { EDGES, type Element, type Trick } from '../content/effects.ts';
import type { Packet, Shot, Tricks } from './types.ts';

/** A packet with nothing added to it yet. */
export function plainPacket(charge: number, cost = charge): Packet {
  return { charge, momentum: charge, cost, burn: 0, blast: 0, chill: 0, arc: 0 };
}

export function scaled(p: Packet, by: number): Packet {
  return { ...p, charge: p.charge * by, momentum: p.momentum * by, cost: p.cost * by, burn: p.burn * by, blast: p.blast * by, chill: p.chill * by, arc: p.arc * by };
}

export function sum(packets: readonly Packet[]): Packet {
  const total = plainPacket(0);
  for (const p of packets) {
    total.charge += p.charge;
    total.momentum += p.momentum;
    total.cost += p.cost;
    total.burn += p.burn;
    total.blast += p.blast;
    total.chill += p.chill;
    total.arc += p.arc;
    total.tricks = combined(total.tricks, p.tricks);
    if (p.echoed) total.echoed = true;
  }
  return total;
}

/** The stronger of each. They never add up, or going around a loop would make them endless. */
export function combined(one: Tricks | undefined, other: Tricks | undefined): Tricks | undefined {
  if (!one || !other || one === other) return one ?? other;
  const all: Partial<Record<Trick, number>> = { ...one };
  for (const key of Object.keys(other) as Trick[]) all[key] = Math.max(all[key] ?? 0, other[key]!);
  return all;
}

/** How much harder a shot hits for what the modules that routed it have learned. */
export const edge = (tricks: Tricks | undefined): number => (tricks ? EDGES.reduce((sum, key) => sum + (tricks[key] ?? 0), 1) : 1);

/** What is still neither blast nor lightning. */
export const direct = (p: Packet): number => p.momentum - p.blast - p.arc;

const AMOUNT: Readonly<Record<Element, 'burn' | 'chill' | 'blast' | 'arc'>> = { fire: 'burn', cold: 'chill', blast: 'blast', shock: 'arc' };

export const carries = (p: Pick<Packet | Shot, 'burn' | 'chill' | 'blast' | 'arc'>, element: Element): boolean => p[AMOUNT[element]] > 0;
