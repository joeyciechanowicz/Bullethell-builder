import { TICKS_PER_SECOND } from './content/tuning.ts';
import { Pipeline } from './pipeline/pipeline.ts';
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
    peaks,
  };
}

function highest(values: ReadonlyMap<string, number>): [string, number] | null {
  let best: [string, number] | null = null;
  for (const entry of values) if (entry[1] > (best?.[1] ?? 0)) best = entry;
  return best;
}
