import type { Covered } from '../render/battle-view.ts';
import type { Loadout } from '../sim/combat/arena.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { PROJECTILE_LIMIT } from '../sim/content/tuning.ts';
import type { Pipeline } from '../sim/pipeline/pipeline.ts';
import type { Suit } from '../sim/pipeline/types.ts';
import type { IconName } from '../icons.ts';
import { Icon } from './Icon.tsx';

const usesTouch = matchMedia('(pointer: coarse)').matches;

export const projectileLimit = usesTouch ? PROJECTILE_LIMIT.phone : PROJECTILE_LIMIT.laptop;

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

/** Whether anything in your suit catches hits, so that it has room to show. */
export const hasShield = ({ shield }: Loadout): boolean => shield?.placements.some((p) => MODULES[p.module as ModuleId].collector) ?? false;

export function GunGauges({ reading: { battery, hottest, overheated } }: { reading: GunReading }) {
  return (
    <>
      <Gauge icon="battery" label="Battery" value={battery} bad={battery < 0.1} />
      <Gauge icon="heat" label={overheated ? 'Overheated' : 'Heat'} value={hottest} bad={overheated || hottest > 0.75} />
    </>
  );
}

export function Gauge({ icon, label, value, bad = false }: { icon: IconName; label: string; value: number; bad?: boolean }) {
  const percent = Math.round(Math.min(1, value) * 100);
  return (
    <div class={`gauge ${bad ? 'over' : ''}`} role="group" aria-label={`${label}: ${percent}%`}>
      <Icon name={icon} />
      <span class="bar">
        <i style={{ width: `${percent}%` }} />
      </span>
    </div>
  );
}
