import type { Commands } from '../sim/combat/arena.ts';
import { PROJECTILE_LIMIT } from '../sim/content/tuning.ts';
import type { Pipeline } from '../sim/pipeline/pipeline.ts';
import type { Suit } from '../sim/pipeline/types.ts';

const usesTouch = matchMedia('(pointer: coarse)').matches;

export const projectileLimit = usesTouch ? PROJECTILE_LIMIT.phone : PROJECTILE_LIMIT.laptop;

export const CONTROLS_HELP = usesTouch
  ? 'Hold the left side to move. Your gun fires at the nearest enemy. Hold and push on the right to aim yourself'
  : 'WASD to move, mouse to aim, hold the button to fire';

/** Whether the player has got the hang of it, so the help can go. */
export function usedControls({ moveX, moveY, aim, fire }: Commands): boolean {
  return aim === null ? moveX !== 0 || moveY !== 0 : fire;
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
