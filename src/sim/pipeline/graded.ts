import { BEST_GAIN, BEST_GRADE } from '../content/tuning.ts';
import type { ModuleDef } from './types.ts';

/** Adding up small numbers like these leaves tiny errors, which could put a build over a limit it meets. */
export const hundredths = (value: number): number => Math.round(value * 100) / 100;

/** How much better than new a module is after this many upgrades, as a share. */
export const gainAt = (grade: number): number => (BEST_GAIN * grade) / BEST_GRADE;

/** Made once each, as simulations look them up a lot. */
const made = new WeakMap<ModuleDef, ModuleDef[]>();

/**
 * A module after a number of upgrades. It does more for the same heat and power, or weighs less and
 * uses less power, so an upgrade never makes a module hotter or harder to carry.
 */
export function graded(def: ModuleDef, grade = 0): ModuleDef {
  if (grade === 0) return def;
  let grades = made.get(def);
  if (!grades) made.set(def, (grades = []));
  return (grades[grade] ??= upgrade(def, gainAt(grade)));
}

function upgrade(def: ModuleDef, gain: number): ModuleDef {
  if (!def.gains) return { ...def, weight: hundredths(def.weight * (1 - gain)), idlePower: hundredths(def.idlePower * (1 - gain)) };
  const bonus = 1 + gain;
  return { ...def, bonus, feeder: def.feeder && { ...def.feeder, charge: def.feeder.charge * bonus } };
}
