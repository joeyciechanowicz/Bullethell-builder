import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { STARTERS } from '../sim/content/starters.ts';
import { SUITS } from '../sim/content/tuning.ts';
import type { Build, Suit } from '../sim/pipeline/types.ts';
import { decodeBuild, encodeBuild } from './build-code.ts';
import { loadSaved, storeSaved } from './storage.ts';

function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
    >
      <div class="dialog-body">
        <header>
          <h2>{title}</h2>
          <button type="button" onClick={() => ref.current?.close()}>
            Close
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

const SUIT_NAMES = { early: 'Early game', mid: 'Mid game', late: 'Late game' };
type SuitId = keyof typeof SUITS;

export function SuitDialog({ suit, onChange, onClose }: { suit: Suit; onChange(suit: Suit): void; onClose(): void }) {
  const slider = (key: 'weightCap' | 'idlePowerCap', label: string, max: number) => (
    <label class="slider">
      <span>
        {label} <output>{suit[key]}</output>
      </span>
      <input
        type="range"
        min={10}
        max={max}
        value={suit[key]}
        onInput={(e) => onChange({ ...suit, [key]: Number(e.currentTarget.value) })}
      />
    </label>
  );
  return (
    <Dialog title="Suit" onClose={onClose}>
      <p class="quiet">Your suit limits what you can place, and powers it.</p>
      <div class="row">
        {(Object.keys(SUITS) as SuitId[]).map((id) => {
          const preset = SUITS[id];
          const active = (Object.keys(preset) as (keyof Suit)[]).every((key) => preset[key] === suit[key]);
          return (
            <button key={id} type="button" aria-pressed={active} onClick={() => onChange({ ...preset })}>
              {SUIT_NAMES[id]}
            </button>
          );
        })}
      </div>
      {slider('weightCap', 'Weight limit', 200)}
      {slider('idlePowerCap', 'Power limit', 120)}
      <p class="quiet">
        Battery holds {suit.batteryCapacity} and regains {suit.recharge} per second.
      </p>
    </Dialog>
  );
}

interface BuildsDialogProps {
  build: Build;
  onLoad(build: Build, name: string, suit?: SuitId): void;
  onClose(): void;
}

export function BuildsDialog({ build, onLoad, onClose }: BuildsDialogProps) {
  const [saved, setSaved] = useState(loadSaved);
  const [name, setName] = useState('');
  const [pasted, setPasted] = useState('');
  const [message, setMessage] = useState('');
  const code = encodeBuild(build);

  const store = (next: typeof saved, done: string) => {
    setSaved(next);
    setMessage(storeSaved(next) ? done : 'This browser is blocking saves. Copy the code below instead.');
  };
  const load = (text: string, from: string) => {
    const loaded = decodeBuild(text);
    if (loaded) onLoad(loaded, from);
    else setMessage("That code isn't a gun this version can read.");
  };

  return (
    <Dialog title="Builds" onClose={onClose}>
      <p role="status" class="dialog-message">
        {message}
      </p>
      <h3>Starter guns</h3>
      <ul class="build-list">
        {STARTERS.map((s) => (
          <li key={s.name}>
            <span>
              {s.name}
              <small>{s.hint}</small>
            </span>
            <button type="button" aria-label={`Load ${s.name}`} onClick={() => onLoad(s.build, s.name, s.suit)}>
              Load
            </button>
          </li>
        ))}
        <li>
          <span>Empty grid</span>
          <button type="button" aria-label="Load Empty grid" onClick={() => onLoad({ ...build, placements: [] }, 'Empty grid')}>
            Load
          </button>
        </li>
      </ul>

      <h3>Your guns</h3>
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          const title = name.trim();
          if (!title) return setMessage('Give this gun a name first.');
          store([{ name: title, code }, ...saved.filter((s) => s.name !== title)], `Saved “${title}”.`);
          setName('');
        }}
      >
        <input
          aria-label="Name for this gun"
          placeholder="Name this gun"
          maxLength={40}
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button type="submit">Save</button>
      </form>
      <ul class="build-list">
        {saved.map((s) => (
          <li key={s.name}>
            <span>{s.name}</span>
            <button type="button" aria-label={`Load ${s.name}`} onClick={() => load(s.code, s.name)}>
              Load
            </button>
            <button
              type="button"
              aria-label={`Delete ${s.name}`}
              onClick={() => store(saved.filter((other) => other !== s), `Deleted “${s.name}”.`)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>

      <h3>Share</h3>
      <div class="row">
        <input aria-label="Code for this gun" readOnly value={code} onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          onClick={() =>
            navigator.clipboard.writeText(code).then(
              () => setMessage('Code copied.'),
              () => setMessage('Copying is blocked here. Select the code and copy it yourself.'),
            )
          }
        >
          Copy
        </button>
      </div>
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          load(pasted, 'shared gun');
        }}
      >
        <input
          aria-label="Paste a gun code"
          placeholder="Paste a gun code"
          value={pasted}
          onInput={(e) => setPasted(e.currentTarget.value)}
        />
        <button type="submit">Load</button>
      </form>
    </Dialog>
  );
}
