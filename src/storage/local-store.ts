import type { Store } from './store.ts';

/** Keeps saves in this browser. */
export class LocalStore implements Store {
  /** What could not be stored, so that it lasts at least until the page is closed. */
  private readonly unsaved = new Map<string, unknown>();
  private readonly prefix: string;

  /** Other pages of the same site share its storage, so every name starts with the prefix. */
  constructor(prefix: string) {
    this.prefix = prefix;
  }

  /** Storage can be blocked or hold anything, so reads fall back. */
  get(key: string): unknown {
    if (this.unsaved.has(key)) return this.unsaved.get(key);
    try {
      return JSON.parse(localStorage.getItem(this.prefix + key) ?? 'null');
    } catch {
      return null;
    }
  }

  set(key: string, value: unknown): boolean {
    try {
      localStorage.setItem(this.prefix + key, JSON.stringify(value));
      this.unsaved.delete(key);
      return true;
    } catch {
      this.unsaved.set(key, value);
      return false;
    }
  }
}
