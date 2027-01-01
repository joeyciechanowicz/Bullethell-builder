import type { LevelId } from './sim/content/levels.ts';

/** How a level is told apart at a glance, without a word. */
interface Look {
  /** The colour of each stretch, on the ground and on its emblem. */
  colors: readonly [number, number, number];
  /** Drawn in a square of 24. */
  emblem: string;
}

export const LOOKS: Readonly<Record<LevelId, Look>> = {
  plain: {
    colors: [0x5cf2d6, 0x6fd4ff, 0x9d9bff],
    // A ship that has landed.
    emblem: 'M12 3c2.5 2.5 3.5 5 3.5 8v5h-7v-5c0-3 1-5.5 3.5-8zM8.5 12L5 16v4M15.5 12l3.5 4v4M12 16v3M3 21h18',
  },
  nests: {
    colors: [0xffd08a, 0xff9a5c, 0xff6f5c],
    // Three eggs.
    emblem: 'M12 3c2 0 3.5 3 3.5 5a3.5 3.5 0 0 1-7 0c0-2 1.5-5 3.5-5zM7 12c2 0 3.5 3 3.5 5a3.5 3.5 0 0 1-7 0c0-2 1.5-5 3.5-5zM17 12c2 0 3.5 3 3.5 5a3.5 3.5 0 0 1-7 0c0-2 1.5-5 3.5-5z',
  },
  swarm: {
    colors: [0xffe45c, 0xffb03c, 0xff7ab8],
    // Comb.
    emblem: 'M12 2.5l4 2.3v4.6l-4 2.3-4-2.3V4.8zM8 9.4l-4 2.3v4.6l4 2.3 4-2.3v-4.6M16 9.4l4 2.3v4.6l-4 2.3-4-2.3',
  },
  ash: {
    colors: [0xb9b2c9, 0xffa07a, 0xff7a4a],
    // A smoking vent.
    emblem: 'M3 21h18M6 21l3-7h6l3 7M9 11c-2-2 2-3 0-5s1-3 1-3M14 11c-2-2 2-3 0-5s1-3 1-3',
  },
  pipes: {
    colors: [0x7fe0c8, 0x8fc8ff, 0xffb066],
    // A valve wheel on a pipe.
    emblem: 'M18 9a6 6 0 1 1-12 0a6 6 0 1 1 12 0M12 3v12M6 9h12M12 15v4M3 19h18M3 16.5v5M21 16.5v5',
  },
  forge: {
    colors: [0xffb066, 0xff8a3c, 0xff5c3c],
    // A fire under an arch.
    emblem: 'M4 21V11a8 8 0 0 1 16 0v10zM12 9c.5 2.5 3.5 3.5 3.5 7a3.5 3.5 0 0 1-7 0c0-2 1.3-2.5 1.3-4.5 1 .5 1.7 1 2.2 2 .5-1.5.5-3 0-4.5',
  },
  yard: {
    colors: [0xb0a8c8, 0x8fb0d8, 0xc9a08f],
    // A ship, nose down in the scrap.
    emblem: 'M2 20h20M8 20L5.5 9.5l6.5-2L16.5 20M5.5 9.5L3 4l5 1.5M12 7.5l2-5-4.5 2.5M17.5 16.5l2-2.5 1.5 6M9 13.5l4-1.2',
  },
  belts: {
    colors: [0x8fb0d8, 0xffd24f, 0xff9a5c],
    // A plate on a belt.
    emblem: 'M6 14h12a3.5 3.5 0 0 1 0 7H6a3.5 3.5 0 0 1 0-7zM7 17.5h.01M12 17.5h.01M17 17.5h.01M8 5h8v6H8zM18.5 8H22M20.5 6l2 2-2 2',
  },
  press: {
    colors: [0xc9b8ff, 0x9db4ff, 0xff8a9a],
    // A cart with a ram.
    emblem: 'M3 7h10v9H3zM13 9l6 2.5-6 2.5M22 5v13M7.5 19a2 2 0 1 1-4 0a2 2 0 1 1 4 0M13 19a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  },
  ice: {
    colors: [0xbfeaff, 0x8fd0ff, 0x7fa8ff],
    // The tip of an iceberg.
    emblem: 'M5 12l5-9 3 4 2-2 4 7M2 12h20M6 12l2 5 3 1 2 3 3-5 2-4',
  },
  dark: {
    colors: [0x8f86c8, 0x7a6fb8, 0x6a5aa8],
    // Eyes shut.
    emblem: 'M2 10c3 4 6.5 6 10 6s7-2 10-6M12 16v4M6.5 14.5l-2 3.5M17.5 14.5l2 3.5',
  },
  heart: {
    colors: [0xc88aff, 0xff7ab8, 0xff5c8a],
    // A beat.
    emblem: 'M12 20.5C6 16 3 12.5 3 8.8A4.8 4.8 0 0 1 12 6.5a4.8 4.8 0 0 1 9 2.3c0 3.7-3 7.2-9 11.7zM3.5 11.5H8l2-3.5 3 6 1.5-2.5h6',
  },
};
