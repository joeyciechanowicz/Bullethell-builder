import { render } from 'preact';
import { useState } from 'preact/hooks';
import { Builder } from './Builder.tsx';
import { loadMode, type Mode, saveMode } from '../storage/saves.ts';

function App() {
  const [mode, setMode] = useState(loadMode);
  const change = (next: Mode) => {
    saveMode(next);
    setMode(next);
  };
  // The two share no work, so each starts afresh.
  return <Builder key={mode} mode={mode} onMode={change} />;
}

render(<App />, document.getElementById('app')!);
