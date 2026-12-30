import type { ModuleId } from '../../src/sim/content/modules.ts';
import { ALL_STARTERS } from '../../src/sim/content/starters.ts';
import type { Build } from '../../src/sim/pipeline/types.ts';
import { createRandom } from '../../src/sim/random.ts';
import { Mutator } from './mutate.ts';
import { allowance, gridFor, quickOutput, score, type Trial, without } from './trials.ts';

const SEEDS = [1, 2, 3];
/** A module has to be worth at least this share of the score to count as used. */
const WORTH = 0.03;

export interface Elite {
  score: number;
  build: Build;
}

export interface Report {
  trial: Trial;
  fights: number;
  best: Elite;
  /** The best build in which each module earns its place, and the best without it at all. */
  modules: Record<string, { with: Elite | null; without: Elite | null }>;
}

/**
 * Keeps the best build with, and without, every module, and improves on all of them.
 * With a `focus`, only builds using that module count, which gives a rare one a fair chance.
 */
export function search(trial: Trial, seconds: number, seed: number, now: () => number, focus?: ModuleId): Report {
  const random = createRandom(seed);
  const mutator = new Mutator(trial.kind, allowance(trial), random, focus);
  const cells = new Map<string, Elite>();
  const withKey = (id: ModuleId) => `+${id}`;
  const withoutKey = (id: ModuleId) => `-${id}`;
  let fights = 0;
  const average = (build: Build, first: number, catalog?: Parameters<typeof score>[2]) => {
    fights += SEEDS.length - 1;
    return (first + SEEDS.slice(1).reduce((sum, s) => sum + score(trial, build, catalog, s), 0)) / SEEDS.length;
  };
  const once = (build: Build, catalog?: Parameters<typeof score>[2]) => {
    fights++;
    return score(trial, build, catalog, SEEDS[0]);
  };

  const consider = (build: Build): void => {
    const used = new Set(build.placements.map((p) => p.module));
    if (focus && !used.has(focus) && cells.has(withKey(focus))) return;
    const wanted = mutator.ids.filter((id) => {
      const key = used.has(id) ? withKey(id) : withoutKey(id);
      return !cells.has(key) || cells.get(key)!.score > 0;
    });
    const bar = (id: ModuleId) => cells.get(used.has(id) ? withKey(id) : withoutKey(id))?.score ?? 0;
    const first = once(build);
    // One fight is noisy, so near misses get another chance.
    if (first <= 0 || !wanted.some((id) => first > bar(id) * 0.95)) return;
    const result = average(build, first);
    for (const id of wanted) {
      if (result <= bar(id)) continue;
      if (used.has(id)) {
        const dud = without(build, id);
        const rest = average(dud.build, once(dud.build, dud.catalog), dud.catalog);
        if (rest > result * (1 - WORTH)) continue;
      }
      cells.set(used.has(id) ? withKey(id) : withoutKey(id), { score: result, build });
    }
  };

  const size = gridFor(trial);
  for (const { build } of ALL_STARTERS[trial.kind]) {
    const inside = build.width <= size.width && build.height <= size.height;
    const moved: Build = { ...size, placements: build.placements };
    if (inside && mutator.fits(moved)) consider(moved);
  }
  const end = now() + seconds * 1000;
  while (now() < end) {
    const parents = [...cells.values()];
    const focused = focus && random() < 0.5 && cells.get(withKey(focus));
    const from = focused ? focused.build : parents.length === 0 || random() < 0.05 ? mutator.fresh(size) : mutator.pick(parents).build;
    const child = mutator.mutate(from);
    const output = quickOutput(trial, child);
    if (output === 0 || !mutator.fits(child)) continue;
    // Far weaker than what it came from, so not worth a fight.
    if (parents.length > 0 && output < quickOutput(trial, from) * 0.6) continue;
    consider(child);
  }

  const top = [...cells.values()].reduce((a, b) => (b.score > a.score ? b : a));
  const best = (focus && cells.get(withKey(focus))) || top;
  const modules: Report['modules'] = {};
  for (const id of mutator.ids) modules[id] = { with: cells.get(withKey(id)) ?? null, without: cells.get(withoutKey(id)) ?? null };
  return { trial, fights, best, modules };
}
