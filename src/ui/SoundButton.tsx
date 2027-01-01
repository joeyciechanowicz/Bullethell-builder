import { useEffect, useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';
import { saveSound } from '../storage/saves.ts';

/** Turns all sound on or off. */
export function SoundButton() {
  const [on, setOn] = useState(sound.on);
  useEffect(() => sound.watch(() => setOn(sound.on)), []);
  return (
    <button
      type="button"
      class="sound-button"
      aria-label={on ? 'Mute' : 'Unmute'}
      onClick={() => {
        sound.on = !on;
        saveSound(!on);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
        <path d={on ? 'M15 9a4 4 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11' : 'M15.5 9.5l5 5M20.5 9.5l-5 5'} />
      </svg>
    </button>
  );
}
