import type { Layer } from './synth.ts';

/** Everything you can hear. Change a sound here, and nowhere else. Phone speakers play little below 250 Hz, so no boom is only deep. */
export interface Sound {
  /** From 0 to 1. What plays all the time has to be quiet. */
  volume: number;
  /** The least seconds from one to the next, so a crowd doesn't turn into noise. */
  gap: number;
  layers: readonly Layer[];
}

const sound = (volume: number, gap: number, ...layers: Layer[]): Sound => ({ volume, gap, layers });

/** Notes one after another, in the key everything shares, so sounds never clash. */
const notes = (hz: readonly number[], apart: number, seconds: number, volume = 1): Layer[] =>
  hz.flatMap((pitch, i): Layer[] => [
    { wave: 'triangle', hz: pitch, at: i * apart, seconds, volume },
    { wave: 'sine', hz: pitch * 2, at: i * apart, seconds: seconds * 0.6, volume: volume * 0.35 },
  ]);

const [G4, C5, D5, E5, G5, A5, C6, D6, E6, G6, C7] = [392, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 2093];

/** Seconds from beating a boss to it blowing up. */
const COMING_APART = 0.9;

export const SOUNDS = {
  // In a fight.
  shot: sound(0.22, 0.055,
    { wave: 'triangle', hz: [920, 170], seconds: 0.12 },
    { wave: 'square', hz: [460, 110], seconds: 0.08, volume: 0.35, filter: { keep: 'low', hz: 1800 } },
    { wave: 'noise', seconds: 0.03, volume: 0.35, filter: { keep: 'high', hz: 2500 } }),
  hit: sound(0.06, 0.05, { wave: 'noise', seconds: 0.03, filter: { keep: 'band', hz: 2600 } }, { wave: 'sine', hz: [1400, 900], seconds: 0.035, volume: 0.6 }),
  pop: sound(0.24, 0.035, { wave: 'sine', hz: [540, 130], seconds: 0.14 }, { wave: 'noise', seconds: 0.1, volume: 0.5, filter: { keep: 'low', hz: [3000, 400] } }),
  crunch: sound(0.45, 0.08, { wave: 'sine', hz: [170, 48], seconds: 0.36 }, { wave: 'triangle', hz: [420, 110], seconds: 0.16, volume: 0.6 }, { wave: 'noise', seconds: 0.3, volume: 0.8, filter: { keep: 'low', hz: [1500, 160] } }),
  blast: sound(0.34, 0.09, { wave: 'sine', hz: [130, 40], seconds: 0.45 }, { wave: 'triangle', hz: [360, 90], seconds: 0.2, volume: 0.55 }, { wave: 'noise', seconds: 0.4, volume: 0.9, filter: { keep: 'low', hz: [2200, 130] } }),
  zap: sound(0.13, 0.09, { wave: 'noise', seconds: 0.11, filter: { keep: 'band', hz: [3900, 1800] } }, { wave: 'square', hz: [1900, 300], seconds: 0.09, volume: 0.3, filter: { keep: 'low', hz: 3000 } }),
  shield: sound(0.18, 0.1, { wave: 'sine', hz: [1320, 1250], seconds: 0.2 }, { wave: 'sine', hz: 1980, seconds: 0.14, volume: 0.4 }),
  hurt: sound(0.45, 0.16, { wave: 'saw', hz: [220, 70], seconds: 0.24, filter: { keep: 'low', hz: 900 } }, { wave: 'noise', seconds: 0.12, volume: 0.7, filter: { keep: 'low', hz: 700 } }),
  slam: sound(0.4, 0.1, { wave: 'sine', hz: [95, 34], seconds: 0.5 }, { wave: 'triangle', hz: [380, 80], seconds: 0.24, volume: 0.8 }, { wave: 'noise', seconds: 0.28, volume: 0.6, filter: { keep: 'low', hz: [900, 110] } }),
  // A blow that got through, and what it left behind.
  blow: sound(0.6, 0.2, { wave: 'sine', hz: [150, 38], seconds: 0.4 }, { wave: 'triangle', hz: [480, 95], seconds: 0.2, volume: 0.9 }, { wave: 'noise', seconds: 0.22, volume: 0.9, filter: { keep: 'low', hz: [2600, 200] } }),
  stun: sound(0.22, 0.5, { wave: 'sine', hz: [2100, 2060], seconds: 1, decay: 1 }, { wave: 'sine', hz: [2790, 2750], seconds: 0.8, volume: 0.5 }),
  strip: sound(0.34, 0.5, { wave: 'noise', seconds: 0.3, filter: { keep: 'high', hz: 3200 } }, { wave: 'triangle', hz: [1900, 420], seconds: 0.35, volume: 0.8 }, { wave: 'triangle', hz: [2500, 700], at: 0.07, seconds: 0.25, volume: 0.5 }),
  dizzy: sound(0.3, 0.5, { wave: 'triangle', hz: [620, 300], seconds: 0.3 }, { wave: 'triangle', hz: [300, 640], at: 0.28, seconds: 0.3 }, { wave: 'triangle', hz: [640, 260], at: 0.56, seconds: 0.4 }),
  burn: sound(0.32, 0.5, { wave: 'noise', seconds: 0.7, attack: 0.05, filter: { keep: 'band', hz: [700, 1900] } }, { wave: 'saw', hz: [140, 320], seconds: 0.35, volume: 0.35, filter: { keep: 'low', hz: 900 } }),
  slow: sound(0.28, 0.5, { wave: 'sine', hz: [1560, 2640], seconds: 0.3 }, { wave: 'sine', hz: [2340, 3520], at: 0.06, seconds: 0.3, volume: 0.6 }, { wave: 'noise', seconds: 0.25, volume: 0.4, filter: { keep: 'high', hz: 5000 } }),
  jam: sound(0.34, 0.5, { wave: 'square', hz: 190, seconds: 0.07, filter: { keep: 'low', hz: 1500 } }, { wave: 'square', hz: 165, at: 0.11, seconds: 0.07, filter: { keep: 'low', hz: 1500 } }, { wave: 'square', hz: 120, at: 0.22, seconds: 0.16, filter: { keep: 'low', hz: 1200 } }),
  blind: sound(0.3, 0.5, { wave: 'noise', seconds: 0.5, filter: { keep: 'high', hz: [6000, 1500] } }, { wave: 'sine', hz: [1200, 260], seconds: 0.6, volume: 0.7 }),
  roar: sound(0.55, 1, { wave: 'saw', hz: [82, 50], seconds: 1.3, attack: 0.2, decay: 1, filter: { keep: 'low', hz: [260, 900] } }, { wave: 'saw', hz: [86, 52], seconds: 1.3, attack: 0.2, decay: 1, volume: 0.8, filter: { keep: 'low', hz: [260, 800] } }),
  'boss down': sound(0.85, 2,
    // Cracks, faster and louder, and then all of it.
    ...Array.from({ length: 11 }, (_, i): Layer => ({ wave: 'noise', at: i * 0.083, seconds: 0.09, volume: 0.15 + i * 0.03, filter: { keep: 'band', hz: 700 + ((i * 5) % 7) * 260 } })),
    { wave: 'saw', hz: [60, 190], seconds: COMING_APART, attack: 0.8, volume: 0.25, filter: { keep: 'low', hz: [200, 1200] } },
    { wave: 'sine', hz: [100, 27], at: COMING_APART, seconds: 1.7 },
    { wave: 'triangle', hz: [520, 70], at: COMING_APART, seconds: 0.7, volume: 0.7 },
    { wave: 'noise', at: COMING_APART, seconds: 1.5, volume: 0.9, filter: { keep: 'low', hz: [3600, 90] } },
    ...[C5, G5, C6, E6].map((hz, i): Layer => ({ wave: 'triangle', hz, at: COMING_APART + 0.35 + i * 0.07, seconds: 1.3, volume: 0.16 }))),
  fall: sound(0.5, 2, { wave: 'triangle', hz: [440, 70], seconds: 1, decay: 1.5 }, { wave: 'noise', seconds: 0.5, volume: 0.5, filter: { keep: 'low', hz: [1800, 120] } }),

  // Good news, the bigger the better.
  scrap: sound(0.08, 0.045, { wave: 'sine', hz: G6, seconds: 0.06 }, { wave: 'triangle', hz: C7, at: 0.02, seconds: 0.07, volume: 0.6 }),
  core: sound(0.25, 0.06, ...notes([E5, A5, E6], 0.05, 0.25)),
  common: sound(0.22, 0.06, ...notes([G5, C6], 0.07, 0.2)),
  rare: sound(0.3, 0.06, ...notes([C5, E5, G5, C6], 0.07, 0.4)),
  epic: sound(0.36, 0.06, ...notes([C5, E5, G5, C6, E6, G6], 0.065, 0.7), { wave: 'sine', hz: 130.81, seconds: 0.9, volume: 0.8 }),
  legendary: sound(0.5, 0.06,
    { wave: 'sine', hz: [110, 65.41], seconds: 1.6 },
    { wave: 'noise', seconds: 1.4, attack: 0.1, volume: 0.25, filter: { keep: 'high', hz: 4000 } },
    ...notes([C5, G5, C6, D6, E6, G6, C7], 0.08, 1.2, 0.7)),
  crate: sound(0.3, 0.5, { wave: 'noise', seconds: 0.08, volume: 0.6, filter: { keep: 'band', hz: 500 } }, { wave: 'sine', hz: [300, 1200], seconds: 0.25, volume: 0.5 }, ...notes([D5, G5], 0.1, 0.35)),
  boost: sound(0.3, 0.1, ...notes([G5, D6, G6], 0.05, 0.3), { wave: 'triangle', hz: [196, 392], seconds: 0.2, volume: 0.7 }),
  home: sound(0.42, 1, ...notes([G4, C5, E5, G5], 0.11, 0.4), ...[C5, E5, G5, C6].map((hz): Layer => ({ wave: 'triangle', hz, at: 0.46, seconds: 1.2, volume: 0.6 }))),

  // Building.
  tap: sound(0.06, 0.03, { wave: 'sine', hz: [900, 620], seconds: 0.035 }),
  place: sound(0.24, 0.03, { wave: 'triangle', hz: [310, 170], seconds: 0.08 }, { wave: 'noise', seconds: 0.02, volume: 0.5, filter: { keep: 'band', hz: 1800 } }),
  turn: sound(0.16, 0.03, { wave: 'noise', seconds: 0.02, filter: { keep: 'band', hz: 2200 } }, { wave: 'triangle', hz: [420, 520], seconds: 0.05 }),
  remove: sound(0.16, 0.03, { wave: 'triangle', hz: [420, 150], seconds: 0.12 }),
  refuse: sound(0.18, 0.1, { wave: 'square', hz: 150, seconds: 0.07, filter: { keep: 'low', hz: 900 } }, { wave: 'square', hz: 130, at: 0.09, seconds: 0.09, filter: { keep: 'low', hz: 900 } }),
  /** Lasts as long as the longest hold. */
  charge: sound(0.16, 0.05, { wave: 'triangle', hz: [196, 784], seconds: 1.1, attack: 1, decay: 1 }, { wave: 'saw', hz: [98, 392], seconds: 1.1, attack: 1.05, decay: 1, volume: 0.35, filter: { keep: 'low', hz: [300, 2400] } }),
  star: sound(0.3, 0.05, ...notes([C6, G6, C7], 0.045, 0.35), { wave: 'noise', seconds: 0.25, volume: 0.2, filter: { keep: 'high', hz: 3800 } }),
  deal: sound(0.14, 0.03, { wave: 'noise', seconds: 0.04, filter: { keep: 'band', hz: 2400 } }, { wave: 'triangle', hz: [330, 260], seconds: 0.05, volume: 0.7 }),
} satisfies Record<string, Sound>;

export type SoundName = keyof typeof SOUNDS;
