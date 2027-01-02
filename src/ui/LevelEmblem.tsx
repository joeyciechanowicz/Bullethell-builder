import { AILMENT_LOOKS } from '../ailment-look.ts';
import { type IconName, ICONS } from '../icons.ts';
import { LOOKS } from '../level-look.ts';
import { type Ailment, AILMENTS } from '../sim/content/ailments.ts';
import { BELT, CART, CHANNEL, type FallKind, FALLS, PULSE, VENT } from '../sim/content/expedition.ts';
import { type LevelId, LEVELS } from '../sim/content/levels.ts';
import { STORY } from '../story.ts';
import { Icon } from './Icon.tsx';

/** Around the emblem: one arc for each stretch, with small gaps between them. */
const RING = { radius: 20.5, gap: 16 };

function arc(part: number, of: number): string {
  const at = (degrees: number) => {
    const a = ((degrees - 90) * Math.PI) / 180;
    return `${(24 + Math.cos(a) * RING.radius).toFixed(2)} ${(24 + Math.sin(a) * RING.radius).toFixed(2)}`;
  };
  return `M${at((part * 360) / of + RING.gap / 2)}A${RING.radius} ${RING.radius} 0 0 1 ${at(((part + 1) * 360) / of - RING.gap / 2)}`;
}

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

export function LevelEmblem({ level }: { level: LevelId }) {
  return (
    <svg class="level-emblem" viewBox="0 0 24 24" aria-hidden="true">
      <path d={LOOKS[level].emblem} />
    </svg>
  );
}

/** Which level this is and how far in you are, in the colour of the ground there. */
export function LevelBadge({ level, zone }: { level: LevelId; zone: number }) {
  const { colors, emblem } = LOOKS[level];
  return (
    // New for each stretch, so getting there shows.
    <svg key={zone} class="level-badge" viewBox="0 0 48 48" role="img" aria-label={`${STORY.levels[level].name}, part ${zone + 1} of ${colors.length}`} style={{ color: css(colors[zone]) }}>
      <circle cx="24" cy="24" r="23" />
      {colors.map((color, i) => (
        <path key={i} class={i < zone ? 'past' : i === zone ? 'here' : 'ahead'} d={arc(i, colors.length)} stroke={i > zone ? undefined : css(color)} />
      ))}
      <path class="sign" d={emblem} transform="translate(11 11) scale(1.083)" />
    </svg>
  );
}

const FALL_SIGNS: Readonly<Record<FallKind, [IconName, string]>> = {
  steam: ['steam', 'Steam'],
  sparks: ['spark', 'Sparks'],
  icicles: ['icicle', 'Icicles'],
  flares: ['flare', 'Flares'],
};

interface Sign {
  icon: IconName;
  text: string;
  /** What it does to whoever is hit by it. */
  ailment?: Ailment;
}

/** What is special about a level: a picture and a word or two for each. */
export function levelSigns(level: LevelId): Sign[] {
  const { lock, vents, channels, wrecks, belts, carts, ice, dark, pulse, falls, cooling, stretches } = LEVELS[level];
  const signs: [unknown, IconName, string, Ailment?][] = [
    [lock === 'nests', 'nest', `Destroy ${stretches.length} nests`],
    [lock === 'valves', 'valve', `Open ${stretches.length} valves`],
    [vents, 'vent', 'Vents', VENT.blow.ailment],
    [channels, 'lava', 'Lava', CHANNEL.blow.ailment],
    [wrecks, 'wreck', 'Wrecks'],
    [belts, 'belt', 'Belts', BELT.blow.ailment],
    [carts, 'cart', 'Trains', CART.blow.ailment],
    [ice, 'ice', 'Ice'],
    [dark, 'dark', 'Dark'],
    [pulse, 'pulse', 'Waves', PULSE.blow.ailment],
    ...(falls ? [[true, ...FALL_SIGNS[falls], FALLS[falls].blow.ailment] as [unknown, IconName, string, Ailment?]] : []),
    [cooling, 'heat', `×${cooling} cooling`],
  ];
  return signs.filter(([has]) => has).map(([, icon, text, ailment]) => ({ icon, text, ailment }));
}

/** In its own colour, as it is on the ground and on you. */
export function AilmentIcon({ ailment }: { ailment: Ailment }) {
  const { icon, color } = AILMENT_LOOKS[ailment];
  return (
    <span class="ailment" role="img" aria-label={AILMENTS[ailment].name} style={{ color: css(color) }}>
      <Icon name={icon} />
    </span>
  );
}

/** What each bar of the danger meter stands for, on top of the 100% you start at. */
const BAR = 0.5;
const BARS = 5;

/** Fills up and reddens the longer you stay. */
export function DangerMeter({ danger }: { danger: number }) {
  const full = (danger - 1) / BAR;
  return (
    <span class={`danger ${full >= BARS ? 'is-full' : ''}`} role="img" aria-label={`Danger ${Math.round(danger * 100)}%`}>
      <Icon name="skull" />
      {Array.from({ length: BARS }, (_, i) => (
        <i key={i} style={{ '--full': `${Math.max(0, Math.min(1, full - i)) * 100}%`, '--tall': (i + 2) / (BARS + 1), '--hot': `${(i / (BARS - 1)) * 100}%` }} />
      ))}
    </span>
  );
}

/** What still keeps the lair shut: one sign for each, and dark once dealt with. */
export function Locks({ kind, left, of }: { kind: 'nest' | 'valve'; left: number; of: number }) {
  return (
    <span class="locks" role="img" aria-label={`${left} ${kind}${left === 1 ? '' : 's'} left`}>
      {Array.from({ length: of }, (_, i) => (
        <svg key={i} class={i < left ? '' : 'is-done'} viewBox="0 0 24 24" aria-hidden="true">
          <path d={ICONS[kind]} />
        </svg>
      ))}
    </span>
  );
}
