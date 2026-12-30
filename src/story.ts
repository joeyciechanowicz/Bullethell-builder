import type { BossKind } from './sim/content/bosses.ts';
import type { ClusterId, LevelId } from './sim/content/levels.ts';

/**
 * Every name and line of the story, and nothing else. Change anything here without touching the game:
 * its rules only know the ids, which are never shown and are what saves remember.
 */
interface Story {
  /** Shown on the star map until the first level is beaten. */
  opening: string;
  clusters: Readonly<Record<ClusterId, string>>;
  levels: Readonly<Record<LevelId, {
    name: string;
    /** Its three parts, from where you set out to just before the lair. */
    parts: readonly [string, string, string];
    /** On the star map, before setting out. Two lines on a phone at most. */
    before: string;
    /** Once you are home, the first time you beat it. */
    after: string;
  }>>;
  bosses: Readonly<Record<BossKind, string>>;
}

export const STORY: Story = {
  opening: 'The Works outlived its makers, and still takes stars apart. You are stranded at its edge.',
  clusters: {
    swarms: 'The Rim',
    drift: 'The Drift',
  },
  levels: {
    plain: {
      name: 'Landing',
      parts: ['Crash site', 'Salt flats', 'The gate'],
      before: 'Your ship is scrap. Something at the far gate is still guarding it.',
      after: 'The sentry carried a map. The Works is far bigger than this rock.',
    },
    nests: {
      name: 'The Nests',
      parts: ['Shallow burrows', 'The warrens', 'Brood halls'],
      before: 'The Works grows its own workers here, and it has noticed you.',
      after: 'With the nests gone, one signal is left. It is calling the rest home.',
    },
    swarm: {
      name: 'The Hive',
      parts: ['Outer comb', 'Inner comb', 'The throat'],
      before: 'Every swarm on the Rim answers to one warden. It is waiting in the comb.',
      after: 'The Rim falls silent. Deeper in, something starts to build a new warden.',
    },
    old: {
      name: 'Wreckage',
      parts: ['Outskirts', 'Foundry', 'The core'],
      before: 'A broken piece of the Works, adrift between clusters. Its wardens never left.',
      after: 'The wreck will drift on. There is always more to salvage.',
    },
  },
  bosses: {
    sentry: 'The Sentry',
    brood: 'The Broodmother',
    hive: 'The Hive',
    kiln: 'The Kiln',
    ram: 'The Ram',
  },
};
