import type { Covered } from '../render/battle-view.ts';
import { PROJECTILE_LIMIT } from '../sim/content/tuning.ts';
import type { Pipeline } from '../sim/pipeline/pipeline.ts';
import type { Suit } from '../sim/pipeline/types.ts';

const usesTouch = matchMedia('(pointer: coarse)').matches;

export const projectileLimit = usesTouch ? PROJECTILE_LIMIT.phone : PROJECTILE_LIMIT.laptop;

export const CONTROLS_HELP = usesTouch
  ? 'Hold anywhere and push to move. Your gun fires at the nearest enemy by itself'
  : 'Move with WASD, or hold and drag the mouse. Your gun fires at the nearest enemy by itself';

/** How much of the arena the gauges and the phone's own bars cover. */
export function coveredBy(gauges: HTMLElement): Covered {
  const { bottom, left, right } = gauges.getBoundingClientRect();
  const reserved = parseFloat(getComputedStyle(gauges.closest('.range')!).paddingBottom);
  return { top: bottom, right: innerWidth - right, bottom: reserved, left };
}

export interface GunReading {
  /** All from 0 to 1. */
  battery: number;
  hottest: number;
  overheated: boolean;
}

export const NO_READING: GunReading = { battery: 1, hottest: 0, overheated: false };

export function readGun(gun: Pipeline, suit: Suit): GunReading {
  const modules = gun.status();
  return {
    battery: gun.battery / suit.batteryCapacity,
    hottest: Math.max(0, ...modules.map((m) => m.temperature)),
    overheated: modules.some((m) => m.overheated),
  };
}

export function GunGauges({ reading: { battery, hottest, overheated } }: { reading: GunReading }) {
  return (
    <>
      <Gauge label="Battery" value={battery} bad={battery < 0.1} />
      <Gauge label={overheated ? 'Overheated' : 'Heat'} value={hottest} bad={overheated || hottest > 0.75} />
    </>
  );
}

export function Gauge({ label, value, bad = false }: { label: string; value: number; bad?: boolean }) {
  const percent = Math.round(Math.min(1, value) * 100);
  return (
    <div class={`meter ${bad ? 'over' : ''}`} role="group" aria-label={`${label}: ${percent}%`}>
      <span>{label}</span>
      <i style={{ width: `${percent}%` }} />
    </div>
  );
}
