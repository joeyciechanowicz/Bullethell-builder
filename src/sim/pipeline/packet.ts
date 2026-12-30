import type { Packet } from './types.ts';

/** A packet with nothing added to it yet. */
export function plainPacket(charge: number): Packet {
  return { charge, momentum: charge, burn: 0, blast: 0, chill: 0 };
}

export function scaled(p: Packet, by: number): Packet {
  return { ...p, charge: p.charge * by, momentum: p.momentum * by, burn: p.burn * by, blast: p.blast * by, chill: p.chill * by };
}

export function sum(packets: readonly Packet[]): Packet {
  const total = plainPacket(0);
  for (const p of packets) {
    total.charge += p.charge;
    total.momentum += p.momentum;
    total.burn += p.burn;
    total.blast += p.blast;
    total.chill += p.chill;
    if (p.echoed) total.echoed = true;
  }
  return total;
}
