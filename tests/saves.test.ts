import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { startingLoot } from '../src/sim/collection.ts';
import { STARTER_SHIELDS, STARTERS } from '../src/sim/content/starters.ts';
import { SUITS } from '../src/sim/content/tuning.ts';
import { LocalStore } from '../src/storage/local-store.ts';
import { previewOf, temporaryStore } from '../src/storage/preview.ts';
import { keepSavesIn, loadLoot, loadMode, loadPlace, loadSaved, loadWork, saveLoot, saveMode, savePlace, saveWork, storeSaved } from '../src/storage/saves.ts';
import type { Store } from '../src/storage/store.ts';

/** Keeps text, like any real one would. */
class MemoryStore implements Store {
  readonly kept = new Map<string, string>();
  get(key: string): unknown {
    return JSON.parse(this.kept.get(key) ?? 'null');
  }
  set(key: string, value: unknown): boolean {
    this.kept.set(key, JSON.stringify(value));
    return true;
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('saves', () => {
  let store: MemoryStore;
  beforeEach(() => keepSavesIn((store = new MemoryStore())));

  test('come back from any store, without touching the browser', () => {
    // There is no local storage in these tests, so using it would lose them.
    expect(typeof localStorage).toBe('undefined');
    const loot = { ...startingLoot(), scrap: 321, cores: 4, hunted: 'feeder' as const, beaten: { plain: 2 } };
    const builds = { gun: STARTERS[0].build, shield: STARTER_SHIELDS[0].build };
    expect(saveLoot(loot)).toBe(true);
    saveMode('lab');
    savePlace({ level: 'nests', threat: 3 });
    storeSaved([{ name: 'Mine', code: 'GUN1-x' }]);
    saveWork('gear', builds, SUITS.mid);

    expect(loadLoot()).toEqual(loot);
    expect(loadMode()).toBe('lab');
    expect(loadPlace()).toEqual({ level: 'nests', threat: 3 });
    expect(loadSaved()).toEqual([{ name: 'Mine', code: 'GUN1-x' }]);
    const work = loadWork('gear')!;
    expect(work.suit).toEqual(SUITS.mid);
    expect(work.builds.gun.placements.map((p) => p.module)).toEqual(builds.gun.placements.map((p) => p.module));
  });

  test('that are missing or broken start afresh', () => {
    expect(loadLoot()).toEqual(startingLoot());
    for (const key of ['loot', 'mode', 'level', 'saved', 'gear']) store.set(key, 'nonsense');
    expect(loadLoot()).toEqual(startingLoot());
    expect(loadMode()).toBe('gear');
    expect(loadPlace()).toBeNull();
    expect(loadSaved()).toEqual([]);
    expect(loadWork('gear')).toBeNull();
  });
});

describe('local storage', () => {
  const browser = (setItem?: () => void) => {
    const kept = new Map<string, string>();
    // Like the real one, it lists its names as properties.
    const methods = { getItem: (key: string) => kept.get(key) ?? null, setItem: setItem ?? ((key: string, value: string) => kept.set(key, value)), removeItem: (key: string) => kept.delete(key) };
    vi.stubGlobal('localStorage', new Proxy(methods, { ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
    return kept;
  };

  test('keeps values under names of their own, for the next visit', () => {
    const kept = browser();
    expect(new LocalStore('game.').set('mode', 'lab')).toBe(true);
    expect([...kept]).toEqual([['game.mode', '"lab"']]);
    expect(new LocalStore('game.').get('mode')).toBe('lab');
    expect(new LocalStore('game.').get('loot')).toBeNull();
  });

  test('clears its own values only', () => {
    const kept = browser();
    const [game, preview, other] = [new LocalStore('gun-builder.'), temporaryStore(3), temporaryStore(30)];
    expect(preview.isEmpty()).toBe(true);
    for (const store of [game, preview, other]) store.set('mode', 'lab');
    expect(preview.isEmpty()).toBe(false);
    preview.clear();
    expect(preview.isEmpty()).toBe(true);
    expect([...kept.keys()]).toEqual(['gun-builder.mode', 'gun-builder-pr-30.mode']);
  });

  test('says when it is full or blocked, and remembers until the page is closed', () => {
    browser(() => {
      throw new Error('QuotaExceededError');
    });
    const store = new LocalStore('game.');
    expect(store.set('mode', 'lab')).toBe(false);
    expect(store.get('mode')).toBe('lab');
    expect(new LocalStore('game.').get('mode')).toBeNull();
  });

  test('ignores what it cannot read', () => {
    browser().set('game.mode', '{broken');
    expect(new LocalStore('game.').get('mode')).toBeNull();
  });
});

test('only a page in a preview folder is a preview', () => {
  expect(previewOf('/Bullethell-builder/pr/30/')).toBe(30);
  expect(previewOf('/Bullethell-builder/pr/30/index.html')).toBe(30);
  expect(previewOf('/Bullethell-builder/')).toBeNull();
  expect(previewOf('/')).toBeNull();
});
