import { render } from 'preact';
import { useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';
import { Builder } from './Builder.tsx';
import { PreviewStart } from './PreviewStart.tsx';
import { previewOf } from '../storage/preview.ts';
import { loadMode, loadSound, type Mode, saveMode } from '../storage/saves.ts';

function App() {
  const [mode, setMode] = useState(loadMode);
  const change = (next: Mode) => {
    saveMode(next);
    setMode(next);
  };
  // The two share no work, so each starts afresh.
  return <Builder key={mode} mode={mode} onMode={change} />;
}

const page = document.getElementById('app')!;

function start(): void {
  sound.on = loadSound();
  sound.listen();
  render(<App />, page);
}

// Holding a button has a sound of its own.
addEventListener('click', (e) => e.target instanceof Element && e.target.closest('button:not(.hold)') && sound.play('tap'));

const preview = previewOf(location.pathname);
if (preview === null) start();
else render(<PreviewStart preview={preview} onStart={start} />, page);
