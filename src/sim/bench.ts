import { TICKS_PER_SECOND } from './content/tuning.ts';
import { Shield } from './combat/shield.ts';
import { ENEMIES, STRIKE_SECONDS } from './content/enemies.ts';
import { type Perks, Pipeline } from './pipeline/pipeline.ts';
import type { Build, ModuleCatalog, Suit } from './pipeline/types.ts';

/** Long enough for an uncooled gun to overheat, so the result reflects a real fight. */
export const BENCH_SECONDS = 30;

export interface BenchResult {
  damagePerSecond: number;
  burnPerSecond: number;
  shotsPerSecond: number;
  /** Damage of the average shot, not counting burn. */
  damagePerShot: number;
  energyPerSecond: number;
  /** Seconds until the battery first ran out, or null if it never did. */
  batteryEmptyAt: number | null;
  overheats: number;
  jams: number;
  hottest: { placementId: string; temperature: number } | null;
  /** The module that spent the most time occupied, as a share of the test. */
  busiest: { placementId: string; share: number } | null;
  /** Modules that never got a packet with the effects they need. */
  useless: string[];
  /** Highest temperature each module reached. */
  peaks: Map<string, number>;
}

/** Holds the trigger in the real simulation and reports what the gun did. */
export function benchTest(build: Build, catalog: ModuleCatalog, suit: Suit): BenchResult {
  const sim = new Pipeline(build, catalog, suit);
  const ticks = BENCH_SECONDS * TICKS_PER_SECOND;
  const peaks = new Map<string, number>();
  const busy = new Map<string, number>();
  let batteryEmptyAt: number | null = null;
  let overheats = 0;

  for (let tick = 0; tick < ticks; tick++) {
    for (const event of sim.step(true)) if (event.type === 'overheated') overheats++;
    if (batteryEmptyAt === null && sim.poweredSpeed < 1) batteryEmptyAt = tick / TICKS_PER_SECOND;
    for (const s of sim.status()) {
      peaks.set(s.placementId, Math.max(peaks.get(s.placementId) ?? 0, s.temperature));
      if (s.state === 'working' || s.overheated) busy.set(s.placementId, (busy.get(s.placementId) ?? 0) + 1);
    }
  }

  const { totals } = sim;
  const hottest = highest(peaks);
  const busiest = highest(busy);
  return {
    damagePerSecond: totals.damageFired / BENCH_SECONDS,
    burnPerSecond: totals.burnFired / BENCH_SECONDS,
    shotsPerSecond: totals.shots / BENCH_SECONDS,
    damagePerShot: totals.shots === 0 ? 0 : totals.damageFired / totals.shots,
    energyPerSecond: totals.energyUsed / BENCH_SECONDS,
    batteryEmptyAt,
    overheats,
    jams: totals.bursts,
    hottest: hottest && { placementId: hottest[0], temperature: hottest[1] },
    busiest: busiest && { placementId: busiest[0], share: busiest[1] / ticks },
    useless: sim.status().filter((s) => s.useless).map((s) => s.placementId),
    peaks,
  };
}

function highest(values: ReadonlyMap<string, number>): [string, number] | null {
  let best: [string, number] | null = null;
  for (const entry of values) if (entry[1] > (best?.[1] ?? 0)) best = entry;
  return best;
}

/** Attacks come in waves, so a shield gets to cool down as it does in a fight. */
const WAVE_SECONDS = 3;

const ATTACKS = {
  /** As if this many touched you, taking turns. */
  swarm: { damage: ENEMIES.swarmer.touchDamage, everyTicks: Math.round((STRIKE_SECONDS * TICKS_PER_SECOND) / 8) },
  brute: { damage: ENEMIES.brute.touchDamage, everyTicks: Math.round(STRIKE_SECONDS * TICKS_PER_SECOND) },
};

export interface ShieldBenchResult {
  /** Share of the damage kept off you, from 0 to 1. */
  stopped: number;
  swarm: number;
  brute: number;
  /** Share that found no room in a collector. */
  missed: number;
  sentBackPerSecond: number;
  pulsesPerMinute: number;
  energyPerSecond: number;
  /** What blocked hits gave back. */
  energyMadePerSecond: number;
  overheats: number;
  hottest: { placementId: string; temperature: number } | null;
  perks: Readonly<Perks>;
}

/** Attacks a shield with many small hits, then with few big ones, while the gun fires. */
export function shieldTest(shield: Build, gun: Build, catalog: ModuleCatalog, suit: Suit): ShieldBenchResult {
  const swarm = attack(ATTACKS.swarm, shield, gun, catalog, suit);
  const brute = attack(ATTACKS.brute, shield, gun, catalog, suit);
  const both = (of: (run: typeof swarm) => number) => of(swarm) + of(brute);
  const average = (of: (run: typeof swarm) => number) => both(of) / 2;
  const peaks = new Map(swarm.peaks);
  for (const [id, t] of brute.peaks) peaks.set(id, Math.max(t, peaks.get(id) ?? 0));
  const hottest = highest(peaks);
  return {
    stopped: average((r) => r.stopped),
    swarm: swarm.stopped,
    brute: brute.stopped,
    missed: average((r) => r.missed),
    sentBackPerSecond: average((r) => r.sentBack) / BENCH_SECONDS,
    pulsesPerMinute: (average((r) => r.pulses) * 60) / BENCH_SECONDS,
    energyPerSecond: average((r) => r.energy) / BENCH_SECONDS,
    energyMadePerSecond: average((r) => r.energyMade) / BENCH_SECONDS,
    overheats: both((r) => r.overheats),
    perks: swarm.perks,
    hottest: hottest && { placementId: hottest[0], temperature: hottest[1] },
  };
}

function attack(hit: (typeof ATTACKS)['swarm'], build: Build, gunBuild: Build, catalog: ModuleCatalog, suit: Suit) {
  const gun = new Pipeline(gunBuild, catalog, suit);
  const shield = new Shield(build, catalog, suit, gun.supply);
  const wave = WAVE_SECONDS * TICKS_PER_SECOND;
  const peaks = new Map<string, number>();
  let through = 0;
  let pulses = 0;
  let overheats = 0;
  let wasHot = new Set<string>();
  for (let tick = 0; tick < BENCH_SECONDS * TICKS_PER_SECOND; tick++) {
    if (tick % (wave * 2) < wave && tick % hit.everyTicks === 0) shield.hit(hit.damage);
    gun.step(true);
    const result = shield.step();
    through += result.hurt;
    pulses += result.pulses.length;
    const isHot = new Set<string>();
    for (const s of shield.pipeline.status()) {
      peaks.set(s.placementId, Math.max(peaks.get(s.placementId) ?? 0, s.temperature));
      if (s.overheated) isHot.add(s.placementId);
      if (s.overheated && !wasHot.has(s.placementId)) overheats++;
    }
    wasHot = isHot;
  }
  const { totals } = shield.pipeline;
  return {
    stopped: 1 - through / shield.incoming,
    missed: shield.missed / shield.incoming,
    sentBack: totals.damageFired,
    pulses,
    energy: totals.energyUsed,
    energyMade: totals.energyMade,
    perks: shield.pipeline.perks,
    overheats,
    peaks,
  };
}
