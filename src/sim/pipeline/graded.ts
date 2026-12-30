import { TRAIT_HASTE, TRAIT_IDLE_POWER, TRAIT_VENTING, TRAIT_WEIGHT, traitName } from '../content/traits.ts';
import { BEST_GAIN, BEST_GRADE } from '../content/tuning.ts';
import type { ModuleDef, Trait } from './types.ts';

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

const shapes = new WeakMap<ModuleDef, Map<string, ModuleDef>>();

/**
 * A legendary after the upgrades chosen for it. Weight and idle power can drop below nothing, and
 * then make room for other modules.
 */
export function shaped(def: ModuleDef, traits: readonly Trait[] = []): ModuleDef {
  if (traits.length === 0) return def;
  let known = shapes.get(def);
  if (!known) shapes.set(def, (known = new Map()));
  const key = traits.join();
  let result = known.get(key);
  if (!result) known.set(key, (result = shape(def, traits)));
  return result;
}

function shape(def: ModuleDef, traits: readonly Trait[]): ModuleDef {
  const count = (trait: Trait) => traits.filter((t) => t === trait).length;
  const share = 1 / (def.most ?? 1);
  return {
    ...def,
    name: traitName(def, traits),
    bonus: (def.bonus ?? 1) + count('power') * (def.empowers?.by ?? 0),
    venting: def.venting + count('cooling') * TRAIT_VENTING * share,
    weight: hundredths(def.weight - count('lightness') * TRAIT_WEIGHT * share),
    idlePower: hundredths(def.idlePower - count('thrift') * TRAIT_IDLE_POWER * share),
    haste: count('speed') * TRAIT_HASTE,
  };
}

function upgrade(def: ModuleDef, gain: number): ModuleDef {
  if (!def.gains) return { ...def, weight: hundredths(def.weight * (1 - gain)), idlePower: hundredths(def.idlePower * (1 - gain)) };
  const bonus = 1 + gain;
  return { ...def, bonus, feeder: def.feeder && { ...def.feeder, charge: def.feeder.charge * bonus } };
}
