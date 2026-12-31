/**
 * Where saves are kept, as values by name. Everything the game remembers goes through this, so to keep saves
 * somewhere else, write another one and pass it to `keepSavesIn`. It answers at once, so one that has to wait, such as
 * a server, should fetch everything before the game starts and send changes on in the background.
 */
export interface Store {
  /** What was last kept under this name, or null. It can be anything, so check it. */
  get(key: string): unknown;
  /** Returns whether it will still be there next time. Even if not, `get` returns it until the page is closed. */
  set(key: string, value: unknown): boolean;
}
