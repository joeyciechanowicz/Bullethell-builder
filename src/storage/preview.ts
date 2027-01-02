import { LocalStore } from './local-store.ts';

/** The pull request this page previews, or null in the real game. `pages.yml` puts previews in `pr/<number>/`. */
export function previewOf(path: string): number | null {
  const number = /\/pr\/(\d+)\//.exec(path)?.[1];
  return number ? Number(number) : null;
}

/** Saves of this preview alone. The real game and other previews never read them. */
export const temporaryStore = (preview: number): LocalStore => new LocalStore(`gun-builder-pr-${preview}.`);
