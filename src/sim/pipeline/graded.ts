import { TRAIT_HASTE, TRAIT_IDLE_POWER, TRAIT_VENTING, TRAIT_WEIGHT, traitName } from '../content/traits.ts';
import { GAIN_PER_STAR, LIGHTER_PER_STAR, STARS } from '../content/tuning.ts';
import type { Breakthrough, ModuleDef, Trait } from './types.ts';

/** Adding up small numbers like these leaves tiny errors, which could put a build over a limit it meets. */
export const hundredths = (value: number): number => Math.round(value * 100) / 100;

/** How much better than new the stars make a module after this many upgrades, as a share. */
export const gainAt = (grade: number): number => GAIN_PER_STAR * grade;
/** How much lighter and thriftier they make one that has nothing else to gain. */
export const reliefAt = (grade: number): number => LIGHTER_PER_STAR * grade;

/** What a module has learned by this grade. */
export const learned = ({ breakthroughs }: Pick<ModuleDef, 'breakthroughs'>, grade: number): readonly Breakthrough[] =>
  breakthroughs?.slice(0, Math.floor(grade / STARS)) ?? [];

/** Made once each, as simulations look them up a lot. */
const made = new WeakMap<ModuleDef, ModuleDef[]>();

/**
 * A module after a number of upgrades, and with the breakthroughs of its tier. Stars do more for the same heat
 * and power, or make it lighter and thriftier, so an upgrade never makes a module hotter or harder to carry.
 */
export function graded(def: ModuleDef, grade = 0): ModuleDef {
  if (grade === 0) return def;
  let grades = made.get(def);
  if (!grades) made.set(def, (grades = []));
  return (grades[grade] ??= upgrade(learned(def, grade).reduce(changed, def), grade));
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

/** Any faster, and heat would overshoot within one step. */
const MOST_CONDUCTION = 12;

const isGroup = (value: unknown): value is object => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Groups of settings keep whatever the change doesn't name. */
function changed(def: ModuleDef, { change }: Breakthrough): ModuleDef {
  const result: Record<string, unknown> = { ...def };
  for (const [key, value] of Object.entries(change)) result[key] = isGroup(value) ? { ...(result[key] as object | undefined), ...value } : value;
  return result as unknown as ModuleDef;
}

function upgrade(def: ModuleDef, grade: number): ModuleDef {
  if (!def.gains) {
    const share = 1 - reliefAt(grade);
    return { ...def, weight: hundredths(def.weight * share), idlePower: hundredths(def.idlePower * share) };
  }
  const bonus = 1 + gainAt(grade);
  const { feeder, coolant } = def;
  if (def.gains === 'cooling') return { ...def, bonus, venting: def.venting * bonus, conducts: Math.min(MOST_CONDUCTION, (def.conducts ?? 1) * bonus), coolant: coolant && { ...coolant, heatPerSecond: coolant.heatPerSecond * bonus } };
  return { ...def, bonus, feeder: feeder && { ...feeder, charge: feeder.charge * bonus, cost: feeder.cost ?? feeder.charge } };
}
