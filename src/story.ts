import type { BossKind } from './sim/content/bosses.ts';
import type { ClusterId, LevelId } from './sim/content/levels.ts';

/**
 * Every name, and any line of story. Change anything here without touching the game: its rules only
 * know the ids, which are never shown and are what saves remember.
 */
interface Story {
  clusters: Readonly<Record<ClusterId, string>>;
  levels: Readonly<Record<LevelId, {
    name: string;
    /** On the star map, before setting out. Nothing shows without it. */
    before?: string;
    /** Once you are home, the first time you beat it. Nothing shows without it. */
    after?: string;
  }>>;
  bosses: Readonly<Record<BossKind, string>>;
}

export const STORY: Story = {
  clusters: {
    swarms: 'Rim',
    heat: 'Furnaces',
    iron: 'Ironworks',
    deep: 'Deep',
  },
  levels: {
    plain: { name: 'Landing' },
    nests: { name: 'Nests' },
    swarm: { name: 'Hive' },
    ash: { name: 'Ash Fields' },
    pipes: { name: 'Pipeworks' },
    forge: { name: 'Kiln' },
    yard: { name: 'Scrapyard' },
    belts: { name: 'Assembly Line' },
    press: { name: 'Ram' },
    ice: { name: 'Frozen Sea' },
    dark: { name: 'Blackout' },
    heart: { name: 'Heart' },
  },
  bosses: {
    sentry: 'Sentry',
    brood: 'Broodmother',
    hive: 'Hive',
    bellows: 'Bellows',
    governor: 'Governor',
    kiln: 'Kiln',
    crane: 'Crane',
    foreman: 'Foreman',
    ram: 'Ram',
    glacier: 'Glacier',
    lantern: 'Lantern',
    heart: 'Heart',
  },
};
