import { LOOKS } from '../level-look.ts';
import type { LevelId } from '../sim/content/levels.ts';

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
export function LevelBadge({ level, zone, name }: { level: LevelId; zone: number; name: string }) {
  const { colors, emblem } = LOOKS[level];
  return (
    // New for each stretch, so getting there shows.
    <svg key={zone} class="level-badge" viewBox="0 0 48 48" role="img" aria-label={name} style={{ color: css(colors[zone]) }}>
      <circle cx="24" cy="24" r="23" />
      {colors.map((color, i) => (
        <path key={i} class={i < zone ? 'past' : i === zone ? 'here' : 'ahead'} d={arc(i, colors.length)} stroke={i > zone ? undefined : css(color)} />
      ))}
      <path class="sign" d={emblem} transform="translate(11 11) scale(1.083)" />
    </svg>
  );
}

/** What each bar of the danger meter stands for, on top of the 100% you start at. */
const BAR = 0.5;
const BARS = 5;

/** Fills up and reddens the longer you stay. */
export function DangerMeter({ danger }: { danger: number }) {
  const full = (danger - 1) / BAR;
  return (
    <span class={`danger ${full >= BARS ? 'is-full' : ''}`} role="img" aria-label={`Danger ${Math.round(danger * 100)}%`} title="Enemies get tougher and drop more the longer you stay">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3a8 8 0 0 0-5 14.2V21h10v-3.8A8 8 0 0 0 12 3zM9 12h.01M15 12h.01M10.5 21v-3M13.5 21v-3" />
      </svg>
      {Array.from({ length: BARS }, (_, i) => (
        <i key={i} style={{ '--full': `${Math.max(0, Math.min(1, full - i)) * 100}%`, '--tall': (i + 2) / (BARS + 1), '--hot': `${(i / (BARS - 1)) * 100}%` }} />
      ))}
    </span>
  );
}

const LOCKS = {
  nest: 'M12 3c4 0 7 6 7 10.5a7 7 0 0 1-14 0C5 9 8 3 12 3z',
  valve: 'M20 12a8 8 0 1 1-16 0a8 8 0 1 1 16 0M12 4v16M4 12h16',
};

/** What still keeps the lair shut: one sign for each, and dark once dealt with. */
export function Locks({ kind, left, of }: { kind: keyof typeof LOCKS; left: number; of: number }) {
  return (
    <span class="locks" role="img" aria-label={`${left} ${kind}${left === 1 ? '' : 's'} left`}>
      {Array.from({ length: of }, (_, i) => (
        <svg key={i} class={i < left ? '' : 'is-done'} viewBox="0 0 24 24" aria-hidden="true">
          <path d={LOCKS[kind]} />
        </svg>
      ))}
    </span>
  );
}
