import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { STARTERS } from '../sim/content/starters.ts';
import { MODULES } from '../sim/content/modules.ts';
import { GUN_GRIDS, STAGE_GRIDS, SUITS } from '../sim/content/tuning.ts';
import { coveredSize, resizeGrid } from '../sim/pipeline/arrange.ts';
import type { Build, GridSize, Suit } from '../sim/pipeline/types.ts';
import { decodeBuild, encodeBuild } from './build-code.ts';
import { loadSaved, storeSaved } from './storage.ts';

export function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ComponentChildren }) {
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

const sizeText = ({ width, height }: GridSize) => `${width} × ${height}`;
const sameSize = (a: GridSize, b: GridSize) => a.width === b.width && a.height === b.height;

interface UpgradesDialogProps {
  suit: Suit;
  build: Build;
  onChange(suit: Suit): void;
  /** Gets the gun in its new grid. */
  onResize(build: Build): void;
  onClose(): void;
}

/** Stands in for the upgrades you will earn while playing. */
export function UpgradesDialog({ suit, build, onChange, onResize, onClose }: UpgradesDialogProps) {
  const resize = (size: GridSize) => {
    const resized = sameSize(size, build) ? null : resizeGrid(build, size, MODULES);
    if (resized) onResize(resized);
  };
  const tooSmall = GUN_GRIDS.some((size) => !resizeGrid(build, size, MODULES));
  const slider = (key: 'weightCap' | 'idlePowerCap', label: string, max: number) => (
    <label class="slider">
      <span>
        {label} <output>{suit[key]}</output>
      </span>
      <input
        type="range"
        // Without this, the name goes to the number above, as browsers can label an output too.
        aria-label={label}
        min={10}
        max={max}
        value={suit[key]}
        onInput={(e) => onChange({ ...suit, [key]: Number(e.currentTarget.value) })}
      />
    </label>
  );
  return (
    <Dialog title="Upgrades" onClose={onClose}>
      <p class="quiet">Try out what you could have at each stage of the game.</p>
      <div class="row">
        {(Object.keys(SUITS) as SuitId[]).map((id) => {
          const preset = SUITS[id];
          const suitMatches = (Object.keys(preset) as (keyof Suit)[]).every((key) => preset[key] === suit[key]);
          const active = suitMatches && sameSize(STAGE_GRIDS[id], build);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onChange({ ...preset });
                resize(STAGE_GRIDS[id]);
              }}
            >
              {SUIT_NAMES[id]}
            </button>
          );
        })}
      </div>
      <h3>Gun grid</h3>
      <div class="row" role="group" aria-label="Gun grid">
        {GUN_GRIDS.map((size) => (
          <button
            key={sizeText(size)}
            type="button"
            aria-pressed={sameSize(size, build)}
            disabled={!resizeGrid(build, size, MODULES)}
            onClick={() => resize(size)}
          >
            {sizeText(size)}
          </button>
        ))}
      </div>
      {tooSmall && <p class="quiet">Your gun covers {sizeText(coveredSize(build, MODULES))}, so it won't fit a smaller grid.</p>}
      <h3>Suit</h3>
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
