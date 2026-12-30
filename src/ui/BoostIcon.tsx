import { BOOSTS, type BoostId, type Family } from '../sim/content/boosts.ts';

/** One picture for each family, as its name says the rest. */
const PICTURES: Record<Family, string> = {
  gun: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 11v2M11 12h2',
  fire: 'M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 1-5 0-8',
  frost: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5',
  blast: 'M12 3l2 5 5-2-2 5 4 3-5 1 0 5-4-3-4 3 0-5-5-1 4-3-2-5 5 2z',
  shock: 'M13 2L5 13.5h6L10 22l9-12.5h-6.5z',
  pair: 'M14.5 12a5.5 5.5 0 1 1-11 0a5.5 5.5 0 1 1 11 0M20.5 12a5.5 5.5 0 1 1-11 0a5.5 5.5 0 1 1 11 0',
  body: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',
};

export function BoostIcon({ boost }: { boost: BoostId }) {
  const { family } = BOOSTS[boost];
  return (
    <svg class={`boost-icon family-${family}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PICTURES[family]} />
    </svg>
  );
}
