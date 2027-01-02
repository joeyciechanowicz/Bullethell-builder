import type { GridKind, GridSize, Suit } from '../pipeline/types.ts';
import { GRID_SIZES, SUITS } from './tuning.ts';

/** Everything about the suit that can be upgraded, each by itself. */
export type SuitPart = 'weight' | 'power' | 'battery' | GridKind;
/** How many times each part has been upgraded. */
export type SuitLevels = Readonly<Record<SuitPart, number>>;

export interface Price {
  scrap: number;
  cores: number;
}

const price = (scrap: number, cores = 0): Price => ({ scrap, cores });

/** What each upgrade costs, from the first to the last. The early ones take no cores, as those come from the deepest zone. */
export const SUIT_PRICES: Readonly<Record<SuitPart, readonly Price[]>> = {
  weight: [
    price(80), price(160), price(300), price(500), price(800, 1),
    price(1200, 1), price(1800, 2), price(2500, 2), price(3500, 3), price(5000, 4),
  ],
  power: [price(100), price(250), price(500), price(1000, 1), price(1800, 2), price(3000, 3), price(4500, 4)],
  battery: [price(100), price(300), price(700, 1), price(1500, 2), price(2500, 2), price(4000, 3)],
  gun: [price(600), price(2500, 3), price(6000, 8)],
  shield: [price(400), price(3000, 4)],
};

export const SUIT_PARTS = Object.keys(SUIT_PRICES) as SuitPart[];

export const FIRST_SUIT: SuitLevels = { weight: 0, power: 0, battery: 0, gun: 0, shield: 0 };

/** What one upgrade adds. */
/** What each upgrade adds to the weight and power limits. */
export const SUIT_STEP = 10;
const STEP: Suit = { weightCap: SUIT_STEP, idlePowerCap: SUIT_STEP, batteryCapacity: 30, recharge: 15 };

export function suitAt({ weight, power, battery }: SuitLevels): Suit {
  const { early } = SUITS;
  return {
    weightCap: early.weightCap + weight * STEP.weightCap,
    idlePowerCap: early.idlePowerCap + power * STEP.idlePowerCap,
    batteryCapacity: early.batteryCapacity + battery * STEP.batteryCapacity,
    recharge: early.recharge + battery * STEP.recharge,
  };
}

export const gridAt = (levels: SuitLevels, kind: GridKind): GridSize => GRID_SIZES[kind][levels[kind]];
