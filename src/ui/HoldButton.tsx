import type { ComponentChildren, TargetedKeyboardEvent, TargetedMouseEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';

/** How long "Keep holding" shows after letting go too soon. */
const REMINDER = 1400;
/** Seconds the sound of charging lasts by itself. */
const CHARGE_SOUND = 1.1;

interface HoldButtonProps {
  label?: string;
  disabled?: boolean;
  /** How long to hold it. */
  seconds: number;
  /** Called as the hold starts, and again with false however it ends. */
  onCharge?(charging: boolean): void;
  onDone(): void;
  children: ComponentChildren;
}

/** A button for what is worth a moment: it fills up while held, and lets go of everything if you do. */
export function HoldButton({ label, disabled = false, seconds, onCharge, onDone, children }: HoldButtonProps) {
  const [charging, setCharging] = useState(false);
  const [reminding, setReminding] = useState(false);
  const timer = useRef(0);
  const reminder = useRef(0);
  const held = useRef(false);
  const humming = useRef<{ stop(): void } | null>(null);

  const end = () => {
    clearTimeout(timer.current);
    held.current = false;
    humming.current?.stop();
    humming.current = null;
    setCharging(false);
    onCharge?.(false);
  };
  const start = () => {
    if (held.current || disabled) return;
    held.current = true;
    setReminding(false);
    setCharging(true);
    onCharge?.(true);
    humming.current = sound.play('charge', { pitch: CHARGE_SOUND / seconds });
    timer.current = window.setTimeout(() => {
      end();
      // Only some phones can.
      navigator.vibrate?.(30);
      onDone();
    }, seconds * 1000);
  };
  const letGo = () => {
    if (!held.current) return;
    end();
    clearTimeout(reminder.current);
    setReminding(true);
    reminder.current = window.setTimeout(() => setReminding(false), REMINDER);
  };
  useEffect(
    () => () => {
      humming.current?.stop();
      clearTimeout(timer.current);
      clearTimeout(reminder.current);
    },
    [],
  );

  const isPress = (e: TargetedKeyboardEvent<HTMLButtonElement>) => e.key === 'Enter' || e.key === ' ';
  return (
    <button
      type="button"
      class={`primary hold ${charging ? 'is-charging' : ''}`}
      style={{ '--hold': `${seconds}s` }}
      aria-label={label}
      title="Press and hold"
      disabled={disabled}
      onPointerDown={(e) => e.button === 0 && start()}
      onPointerUp={letGo}
      onPointerLeave={letGo}
      // The browser took over, to scroll.
      onPointerCancel={() => held.current && end()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (!isPress(e)) return;
        e.preventDefault();
        if (!e.repeat) start();
      }}
      onKeyUp={(e) => {
        if (!isPress(e)) return;
        e.preventDefault();
        letGo();
      }}
      onBlur={() => held.current && end()}
      // Screen readers and the like press without a pointer, and can't hold.
      onClick={(e: TargetedMouseEvent<HTMLButtonElement>) => e.detail === 0 && !held.current && onDone()}
    >
      <span class="hold-label">{children}</span>
      {reminding && (
        <span class="hold-reminder" role="status">
          Keep holding
        </span>
      )}
    </button>
  );
}
