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

/** What the stars have done for a module so far. */
export function gainText(module: ModuleId, grade: number): string {
  const gain = `${Math.round((MODULES[module].gains ? gainAt(grade) : reliefAt(grade)) * 100)}%`;
  const { gains, idlePower } = MODULES[module];
  if (gains === 'damage') return `${gain} more damage`;
  if (gains === 'effect') return `${gain} stronger effect`;
  if (gains === 'blocking') return `blocks ${gain} more`;
  if (gains === 'cooling') return `cools ${gain} better`;
  return idlePower > 0 ? `${gain} less weight and power` : `${gain} lighter`;
}

/** What a module learns at a tier. Dim until it gets there. */
export function Learns({ tier, breakthrough: { name, text }, reached }: { tier: Tier; breakthrough: Breakthrough; reached: boolean }) {
  return (
    <p class={`learns ${reached ? '' : 'is-locked'}`}>
      <b class={`tier-${tier}`}>
        {TIER_NAMES[tier]}: {name}.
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
  const each = most > 1 ? 'Each end ' : '';
  const start = (text: string) => (each ? each + text : text[0].toUpperCase() + text.slice(1));
  switch (trait) {
    case 'power':
      return empowers!.does(times);
    case 'cooling':
      return start(`sheds ${share(TRAIT_VENTING)} more heat/s`);
    case 'lightness':
      return start(`weighs ${share(TRAIT_WEIGHT)} less, even below 0`);
    case 'speed':
      return `It and all it touches work ${Math.round(TRAIT_HASTE * times * 100)}% faster`;
    case 'thrift':
      return start(`uses ${share(TRAIT_IDLE_POWER)} less${each ? '' : ' power'}, even below 0`);
  }
}

export const scrapText = (scrap: number): string => `${scrap.toLocaleString('en')} scrap`;
export const coresText = (cores: number): string => `${cores} ${cores === 1 ? 'core' : 'cores'}`;
