/** Drawn in a square of 24. Anything that fits here needs no words on screen, only a label for screen readers. */
export const ICONS = {
  // What you carry home.
  scrap: 'M12 2.5l8.2 4.7v9.6L12 21.5l-8.2-4.7V7.2zM15.5 12a3.5 3.5 0 1 1-7 0a3.5 3.5 0 1 1 7 0',
  core: 'M20 12a8 8 0 1 1-16 0a8 8 0 1 1 16 0M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  module: 'M12 2.5l9.5 9.5-9.5 9.5L2.5 12z',
  // You and your gear.
  health: 'M12 20.5C6 16 3 12.5 3 8.8A4.8 4.8 0 0 1 12 6.5a4.8 4.8 0 0 1 9 2.3c0 3.7-3 7.2-9 11.7z',
  shield: 'M12 3l7.5 3v5.5c0 5-3.2 8-7.5 10-4.3-2-7.5-5-7.5-10V6z',
  battery: 'M3 7.5h15v9H3zM18 10.5h3v3h-3M6.5 10.5v3M10.5 10.5v3',
  heat: 'M9.5 13.5V5.5a2.5 2.5 0 0 1 5 0v8a4.5 4.5 0 1 1-5 0zM12 9v8',
  cooling: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9',
  weight: 'M5.5 9h13l2.5 11.5H3zM15 6a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  power: 'M13 2L5 13.5h6L10 22l9-12.5h-6.5z',
  // On an expedition.
  damage: 'M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5M18 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0',
  time: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 7v5l3.5 2',
  skull: 'M12 3a8 8 0 0 0-5 14.2V21h10v-3.8A8 8 0 0 0 12 3zM9 12h.01M15 12h.01M10.5 21v-3M13.5 21v-3',
  boss: 'M3 7l5 4 4-7 4 7 5-4-2 12H5z',
  lock: 'M5 11h14v10H5zM8 11V7.5a4 4 0 0 1 8 0V11',
  unlock: 'M5 11h14v10H5zM8 11V7.5a4 4 0 0 1 7.5-2',
  exit: 'M12 3l7 18-7-4-7 4z',
  crate: 'M3 7h18v13H3zM3 12h18M10 12v3h4v-3',
  legendary: 'M12 3l2.7 6 6.3.7-4.7 4.3 1.3 6.5L12 17.3 6.4 20.5 7.7 14 3 9.7 9.3 9z',
  // What makes a level what it is.
  nest: 'M12 3c4 0 7 6 7 10.5a7 7 0 0 1-14 0C5 9 8 3 12 3z',
  valve: 'M20 12a8 8 0 1 1-16 0a8 8 0 1 1 16 0M12 4v16M4 12h16',
  vent: 'M4 21h16M7 21l2-6h6l2 6M12 11V3M8 10L6 5M16 10l2-5',
  lava: 'M2 9c3-3 5 3 8 0s5 3 8 0 3 0 4 0M2 16c3-3 5 3 8 0s5 3 8 0 3 0 4 0',
  wreck: 'M12 3l8 5-1 9-7 4-8-5 1-9zM9 8l3 5 6-2M12 13l-2 6',
  belt: 'M6 8h12a4 4 0 0 1 0 8H6a4 4 0 0 1 0-8zM9 12h6M13 10l2 2-2 2',
  cart: 'M9 7h11v9H9zM2 9h4M2 13h4M14 19a2 2 0 1 1-4 0a2 2 0 1 1 4 0M20 19a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  ice: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5',
  dark: 'M2 12c3-4.5 6.5-6.5 10-6.5s7 2 10 6.5c-3 4.5-6.5 6.5-10 6.5S5 16.5 2 12zM4 20L20 4',
  pulse: 'M2 12h5l2.5-7 4 14L16 12h6',
} as const;

export type IconName = keyof typeof ICONS;
