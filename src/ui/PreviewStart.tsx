import { useState } from 'preact/hooks';
import { temporaryStore } from '../storage/preview.ts';
import { keepSavesIn } from '../storage/saves.ts';

/** Asks which save to play with. Previews share the real game's address, so they can reach its save. */
export function PreviewStart({ preview, onStart }: { preview: number; onStart(): void }) {
  const [temporary] = useState(() => temporaryStore(preview));
  const [hasOne] = useState(() => !temporary.isEmpty());
  const playTemporary = (fresh: boolean) => {
    if (fresh) temporary.clear();
    keepSavesIn(temporary);
    onStart();
  };
  return (
    <main class="preview-start">
      <h1>Preview {preview}</h1>
      {hasOne && (
        <button type="button" class="primary" onClick={() => playTemporary(false)}>
          Temporary save
        </button>
      )}
      <button type="button" class={hasOne ? '' : 'primary'} onClick={() => playTemporary(true)}>
        New temporary save
        {hasOne && <small>Deletes the last one</small>}
      </button>
      <button type="button" onClick={onStart}>
        Main save
        <small>Changes your real game</small>
      </button>
    </main>
  );
}
