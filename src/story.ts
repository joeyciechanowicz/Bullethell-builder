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
    heat: 'The Furnaces',
    iron: 'The Ironworks',
    deep: 'The Deep',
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
    ash: {
      name: 'Ash Fields',
      parts: ['Grey flats', 'Smoke line', 'Vent fields'],
      before: 'The Works melts stars down here, and breathes the heat out through the ground.',
      after: 'The breathing stops. Below, the pressure begins to climb.',
    },
    pipes: {
      name: 'Pipeworks',
      parts: ['Feed lines', 'The junction', 'High pressure'],
      before: 'Everything molten runs through these pipes. Let it out, before it lets itself out.',
      after: 'The pressure falls. Without it, the Kiln will burn low, and it knows who did it.',
    },
    forge: {
      name: 'The Kiln',
      parts: ['Slag yard', 'Casting floor', 'The hearth'],
      before: 'New wardens are cast here. The first of them never left the fire.',
      after: 'The fire is out. A cold engine wakes in the dark beyond, hungry for plates to press.',
    },
    yard: {
      name: 'Scrapyard',
      parts: ['Broken hulls', 'The stacks', 'The long shadow'],
      before: 'Ships that came before yours. The Works keeps what it can use, and buries the rest.',
      after: 'Under the scrap runs a belt, still moving, still loaded with new plates.',
    },
    belts: {
      name: 'The Line',
      parts: ['Loading', 'Assembly', 'Inspection'],
      before: 'The line never stopped. Nobody is left to ask what it is building.',
      after: 'The line stands still. On the last plate is a drawing of you, with measurements.',
    },
    press: {
      name: 'The Ram',
      parts: ['Sidings', 'Test track', 'The buffers'],
      before: 'They built this one to stop you. It has been practising on everything else.',
      after: 'Past the wreck the lights end. Something below is keeping count of its wardens.',
    },
    ice: {
      name: 'Frozen Sea',
      parts: ['Thin ice', 'The shelf', 'Black water'],
      before: 'Coolant leaked out of the Works for an age, and froze. Something turns under it.',
      after: 'The ice cracks right through. Far below there is a single light, and it moves.',
    },
    dark: {
      name: 'Blackout',
      parts: ['The last lamp', 'No light', 'The silence'],
      before: 'No lamp burns this deep. Whatever you can see can see you.',
      after: 'The light goes out. In the dark you can hear it now: one slow beat.',
    },
    heart: {
      name: 'The Heart',
      parts: ['The vein', 'The chamber', 'The pulse'],
      before: 'Every star the Works took, it took to feed this. It knows you are here.',
      after: 'The beat stops, and the stars stay lit. Then, far out on the Rim, something starts again.',
    },
  },
  bosses: {
    sentry: 'The Sentry',
    brood: 'The Broodmother',
    hive: 'The Hive',
    bellows: 'The Bellows',
    governor: 'The Governor',
    kiln: 'The Kiln',
    crane: 'The Crane',
    foreman: 'The Foreman',
    ram: 'The Ram',
    glacier: 'The Glacier',
    lantern: 'The Lantern',
    heart: 'The Heart',
  },
};
