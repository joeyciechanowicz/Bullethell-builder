import { canStrengthen } from '../pipeline/graded.ts';
import type { ModuleDef } from '../pipeline/types.ts';
import { MODULES, type ModuleId } from './modules.ts';

/** How often crates can make the same module stronger. */
export const BOOST_LEVELS = 3;
/**
 * How much stronger each level makes a module, as a share. Small on purpose: crates help a good gun along, and never
 * stand in for one. Like stars, they never make anything hotter.
 */
export const BOOST = 0.2;

/** Chance that a crate offers two levels at once, by zone. */
export const DOUBLE_CHANCE = [0, 0.25, 0.5];

/** Whether crates can do anything for a module. Those that only route packets or speed others up have nothing to make stronger. */
export const isBoostable = (module: ModuleId): boolean => canStrengthen(MODULES[module]);

/** What gets stronger, in as few words as it takes. */
function strongPoint({ gains, swells, stride, guard, mends, twins }: ModuleDef): string {
  if (swells) return swells === 'wide' ? 'blast radius' : 'chill';
  if (stride) return 'speed gain';
  if (guard) return 'armour';
  if (mends) return 'healing';
  if (twins) return '2nd shot';
  return gains === 'blocking' ? 'blocked' : (gains ?? 'effect');
}

/** What a number of levels do for a module. */
export const boostText = (module: ModuleId, level: number): string => `+${Math.round(BOOST * level * 100)}% ${strongPoint(MODULES[module])}`;
