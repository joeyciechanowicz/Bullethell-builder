import type { ModuleDef, Trait } from '../pipeline/types.ts';

/** What each upgrade of a legendary can improve, and what it adds to the name. */
export const TRAITS: Readonly<Record<Trait, { name: string; syllable: string }>> = {
  power: { name: 'Power', syllable: 'ka' },
  cooling: { name: 'Cooling', syllable: 've' },
  lightness: { name: 'Lightness', syllable: 'li' },
  speed: { name: 'Speed', syllable: 'zi' },
  thrift: { name: 'Low power', syllable: 'no' },
};

export const TRAIT_IDS = Object.keys(TRAITS) as Trait[];

/** Cores for each upgrade of a legendary, from the first to the last. */
export const TRAIT_COSTS: readonly number[] = [2, 4, 7, 12, 20];
/** Scrap to start a legendary over. */
export const RESET_SCRAP = 10_000;
/** Share of its cores you get back. */
export const RESET_REFUND = 0.5;

/** What one upgrade adds. Modules that come in two share all of it but speed. */
export const TRAIT_VENTING = 5;
export const TRAIT_WEIGHT = 3;
export const TRAIT_IDLE_POWER = 2;
export const TRAIT_HASTE = 0.1;

/** The same upgrades in the same order always make the same name, such as Echo Kave. */
export function traitName({ name }: Pick<ModuleDef, 'name'>, traits: readonly Trait[]): string {
  if (traits.length === 0) return name;
  const added = traits.map((t) => TRAITS[t].syllable).join('');
  return `${name.split(' ')[0]} ${added[0].toUpperCase()}${added.slice(1)}`;
}
