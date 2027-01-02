import { type Prize, STARS, starsOf, type Tier, tierOf } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { TRAIT_HASTE, TRAIT_IDLE_POWER, TRAIT_VENTING, TRAIT_WEIGHT } from '../sim/content/traits.ts';
import { gainAt, reliefAt } from '../sim/pipeline/graded.ts';
import type { Breakthrough, Trait } from '../sim/pipeline/types.ts';

export const TIER_NAMES: Record<Prize['tier'], string> = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };

/** Short enough for a line of text, such as "Rare 3★". */
export const gradeName = (grade: number): string => `${TIER_NAMES[tierOf(grade)]} ${starsOf(grade)}★`;

export function TierName({ tier }: Pick<Prize, 'tier'>) {
  return <b class={`tier-${tier}`}> {TIER_NAMES[tier]}</b>;
}

export function Grade({ grade }: { grade: number }) {
  const stars = starsOf(grade);
  return (
    <b class={`grade tier-${tierOf(grade)}`} role="img" aria-label={gradeName(grade)}>
      {TIER_NAMES[tierOf(grade)]} {'★'.repeat(stars)}
      {'☆'.repeat(STARS - stars)}
    </b>
  );
}

/** What stars do for a module at this grade, or what the next one changes. */
export function gainText(module: ModuleId, grade: number, next?: number): string {
  const { gains = 'weight', idlePower } = MODULES[module];
  const gain = (at: number) => (gains === 'weight' ? `−${Math.round(reliefAt(at) * 100)}%` : `+${Math.round(gainAt(at) * 100)}%`);
  const what = gains === 'weight' ? (idlePower > 0 ? 'weight, power' : 'weight') : gains === 'blocking' ? 'blocked' : gains;
  return `${next === undefined || grade === 0 ? '' : `${gain(grade)} → `}${gain(next ?? grade)} ${what}`;
}

/** What a module learns at a tier. Dim until it gets there. */
export function Learns({ tier, breakthrough: { name, text }, reached }: { tier: Tier; breakthrough: Breakthrough; reached: boolean }) {
  return (
    <p class={`learns ${reached ? '' : 'is-locked'}`}>
      <b class={`tier-${tier}`}>
        {TIER_NAMES[tier]}: {name}
      </b>{' '}
      {text}
      {!reached && <span class="unseen"> (not reached yet)</span>}
    </p>
  );
}

export const countTraits = (traits: readonly Trait[], trait: Trait): number => traits.filter((t) => t === trait).length;

/** What choosing this for a legendary so many times does. */
export function traitText(module: ModuleId, trait: Trait, times: number): string {
  const { empowers, most = 1 } = MODULES[module];
  const share = (amount: number) => (amount * times) / most;
  const each = most > 1 ? ' per end' : '';
  switch (trait) {
    case 'power':
      return empowers!.does(times);
    case 'cooling':
      return `+${share(TRAIT_VENTING)} cooling/s${each}`;
    case 'lightness':
      return `−${share(TRAIT_WEIGHT)} weight${each}`;
    case 'speed':
      return `+${Math.round(TRAIT_HASTE * times * 100)}% speed, neighbours too`;
    case 'thrift':
      return `−${share(TRAIT_IDLE_POWER)} power${each}`;
  }
}
