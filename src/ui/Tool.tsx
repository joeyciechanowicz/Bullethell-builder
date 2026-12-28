import { useRef } from 'preact/hooks';

interface ToolProps {
  label: string;
  icon: string;
  disabled?: boolean;
  onPress(): void;
}

export function Tool({ label, icon, disabled = false, onPress }: ToolProps) {
  /** This press was already dealt with as a touch, so skip the click that may follow. */
  const handled = useRef(false);
  return (
    <button
      type="button"
      disabled={disabled}
      // Touches act at once. Browsers drop the click for a second finger, and for a tap
      // that comes right after a swipe, such as Undo straight after moving a module.
      onPointerDown={(e) => {
        handled.current = e.pointerType !== 'mouse';
        if (handled.current) onPress();
      }}
      onClick={(e) => {
        if (!handled.current || e.detail === 0) onPress();
        handled.current = false;
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={icon} />
      </svg>
      <span>{label}</span>
    </button>
  );
}
