import type { GridKind } from '../sim/pipeline/types.ts';

/** What players call each grid. */
export const KIND_NAMES: Readonly<Record<GridKind, string>> = { gun: 'gun', shield: 'suit' };
export const GRID_NAMES: Readonly<Record<GridKind, string>> = { gun: 'Gun grid', shield: 'Suit grid' };
