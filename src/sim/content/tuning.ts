import type { Suit } from '../pipeline/types.ts';

export const TICKS_PER_SECOND = 60;

/** Cost of one point of damage added, before efficiency. */
export const HEAT_PER_DAMAGE = 0.25;
export const ENERGY_PER_DAMAGE = 0.25;

export const COOL_BELOW = 0.3;
export const HOT_ABOVE = 0.75;
export const COOL_EFFICIENCY = 1.2;
export const HOT_EFFICIENCY = 0.7;
/** An overheated module restarts once it is back under this temperature. */
export const RESTART_BELOW = 0.4;

/** Heat moved per second, per shared edge, for a 100% temperature difference. */
export const CONDUCTION = 20;

/** With an empty battery, powered modules run at this speed at most. */
export const BROWNOUT_SPEED = 0.5;

/** A packet that cannot move on for this long bursts inside its module. */
export const JAM_TICKS = 2 * TICKS_PER_SECOND;
export const BURST_HEAT_PER_DAMAGE = 0.5;

export const GUN_GRID = { width: 8, height: 6 } as const;

export const SUITS = {
  early: { weightCap: 40, idlePowerCap: 20, batteryCapacity: 60, recharge: 30 },
  mid: { weightCap: 80, idlePowerCap: 45, batteryCapacity: 120, recharge: 60 },
  late: { weightCap: 140, idlePowerCap: 90, batteryCapacity: 240, recharge: 120 },
} as const satisfies Record<string, Suit>;
