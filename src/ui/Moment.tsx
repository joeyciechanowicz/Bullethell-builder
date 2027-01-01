import { useEffect, useRef } from 'preact/hooks';
import type { Prize } from '../sim/content/loot.ts';
import type { ModuleId } from '../sim/content/modules.ts';
import { ModulePicture } from './Palette.tsx';

/** How long it stays if nobody taps it away. */
const STAYS = 2800;

/** Sparks that fly out all around. Give it a new key to set it off again. */
export function Burst({ sparks = 12 }: { sparks?: number }) {
  return (
    <span class="burst" aria-hidden="true">
      {Array.from({ length: sparks }, (_, i) => (
        <i key={i} style={{ '--turn': `${(360 / sparks) * i}deg`, '--far': i % 2 ? 0.7 : 1 }} />
      ))}
    </span>
  );
}

export interface MomentProps {
  module: ModuleId;
  tier: Prize['tier'];
  title: string;
  text: string;
}

/** Fills the screen for what takes real effort, such as a module's first epic star. Goes by itself, or with a tap. */
export function Moment({ module, tier, title, text, onDone }: MomentProps & { onDone(): void }) {
  /** Whether the press started here, not with the hold that led here. */
  const pressed = useRef(false);
  useEffect(() => {
    const timer = setTimeout(onDone, STAYS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div class={`moment tier-${tier}`} role="status" data-testid="moment" onPointerDown={() => (pressed.current = true)} onClick={() => pressed.current && onDone()}>
      <span class="moment-rays" aria-hidden="true" />
      <span class="moment-picture">
        <Burst sparks={tier === 'rare' ? 16 : 28} />
        <ModulePicture module={module} fit={120} />
      </span>
      <strong>{title}</strong>
      <span>{text}</span>
    </div>
  );
}
