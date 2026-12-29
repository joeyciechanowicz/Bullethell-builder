import { STARS, starsOf, type Tier, tierOf } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { gainAt } from '../sim/pipeline/graded.ts';

export const TIER_NAMES: Record<Tier, string> = { common: 'Common', rare: 'Rare', epic: 'Epic' };

/** Short enough for a line of text, such as "Rare 3★". */
export const gradeName = (grade: number): string => `${TIER_NAMES[tierOf(grade)]} ${starsOf(grade)}★`;

export function TierName({ tier }: { tier: Tier }) {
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

/** What upgrades have done for a module so far. */
export function gainText(module: ModuleId, grade: number): string {
  const gain = `${Math.round(gainAt(grade) * 100)}%`;
  const { gains, idlePower } = MODULES[module];
  if (gains === 'damage') return `${gain} more damage`;
  if (gains === 'blocking') return `blocks ${gain} more`;
  return idlePower > 0 ? `${gain} less weight and power` : `${gain} lighter`;
}
