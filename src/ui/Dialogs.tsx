import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ALL_STARTERS, BREAKTHROUGH_GUNS, gradeNeeded, SHOWCASES, type Starter } from '../sim/content/starters.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { gradeOf, STARS, tierOf } from '../sim/content/loot.ts';
import { BEST_GRADE, GRID_SIZES, STAGE_GRIDS, SUITS } from '../sim/content/tuning.ts';
import { coveredSize, resizeGrid } from '../sim/pipeline/arrange.ts';
import type { Build, GridKind, GridSize, Suit } from '../sim/pipeline/types.ts';
import { decodeBuild, encodeBuild, kindOfCode } from '../storage/build-code.ts';
import { gradeName, TIER_NAMES } from './grades.tsx';
import { SoundButton } from './SoundButton.tsx';
import { type Builds, loadSaved, type Mode, storeSaved } from '../storage/saves.ts';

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
          <SoundButton />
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
export type SuitId = keyof typeof SUITS;
const KINDS: readonly GridKind[] = ['gun', 'shield'];

export const sizeText = ({ width, height }: GridSize) => `${width} × ${height}`;
export const sameSize = (a: GridSize, b: GridSize) => a.width === b.width && a.height === b.height;

/** What to try in the lab, from new to as good as it gets. */
const LEVELS = [gradeOf('common'), gradeOf('common', STARS), gradeOf('rare', STARS), BEST_GRADE];

/** Marks a button that leads to something you can afford. */
export function ReadyDot() {
  return (
    <span class="ready-dot">
      <span class="unseen">, ready</span>
    </span>
  );
}

interface UpgradesDialogProps {
  /** The workshop, or null in the lab, where there is nothing to pay with. */
  workshop: ComponentChildren;
  /** Where legendaries are upgraded. */
  shaper: ComponentChildren;
  /** Where the suit is upgraded, or null in the lab, where it can be anything. */
  suitShop: ComponentChildren;
  /** Pages with something you can afford. */
  ready: Readonly<Record<'modules' | 'legendary' | 'suit', boolean>>;
  /** The page to open, or null for the first. */
  first: 'legendary' | null;
  labGrade: number;
  onLabGrade(grade: number): void;
  suit: Suit;
  builds: Builds;
  onChange(suit: Suit): void;
  /** Gets the gun or shield in its new grid. */
  onResize(kind: GridKind, build: Build): void;
  onClose(): void;
}

export function UpgradesDialog({ workshop, shaper, suitShop, ready, first, onClose, ...suitProps }: UpgradesDialogProps) {
  const [page, setPage] = useState<'modules' | 'legendary' | 'suit'>(first ?? (workshop ? 'modules' : 'suit'));
  const tab = (id: typeof page, label: string) => (
    <button type="button" aria-pressed={page === id} onClick={() => setPage(id)}>
      {label}
      {ready[id] && <ReadyDot />}
    </button>
  );
  return (
    <Dialog title="Upgrades" onClose={onClose}>
      <div class="row places" role="group" aria-label="What to upgrade">
        {workshop && tab('modules', 'Modules')}
        {tab('legendary', 'Legendary')}
        {tab('suit', 'Suit')}
      </div>
      {page === 'modules' ? workshop : page === 'legendary' ? shaper : suitShop || <SuitPage {...suitProps} />}
    </Dialog>
  );
}

/** In the lab, everything about the suit can be set at once. */
function SuitPage({ labGrade, onLabGrade, suit, builds, onChange, onResize }: Omit<UpgradesDialogProps, 'workshop' | 'shaper' | 'suitShop' | 'ready' | 'first' | 'onClose'>) {
  const resize = (kind: GridKind, size: GridSize) => {
    const resized = sameSize(size, builds[kind]) ? null : resizeGrid(builds[kind], size, MODULES);
    if (resized) onResize(kind, resized);
  };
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
    <>
      <p class="quiet">
        Try out what you could have at each stage of the game.
      </p>
      <div class="row">
        {(Object.keys(SUITS) as SuitId[]).map((id) => {
          const preset = SUITS[id];
          const suitMatches = (Object.keys(preset) as (keyof Suit)[]).every((key) => preset[key] === suit[key]);
          const active = suitMatches && KINDS.every((kind) => sameSize(STAGE_GRIDS[id][kind], builds[kind]));
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onChange({ ...preset });
                for (const kind of KINDS) resize(kind, STAGE_GRIDS[id][kind]);
              }}
            >
              {SUIT_NAMES[id]}
            </button>
          );
        })}
      </div>
      <h3>Modules</h3>
      <div class="row" role="group" aria-label="Module level">
        {LEVELS.map((grade) => (
          <button key={grade} type="button" aria-pressed={labGrade === grade} onClick={() => onLabGrade(grade)}>
            {grade === 0 ? 'New' : gradeName(grade)}
          </button>
        ))}
      </div>
      {KINDS.map((kind) => (
        <GridSizes key={kind} kind={kind} build={builds[kind]} onPick={(size) => resize(kind, size)} />
      ))}
      <h3>Suit</h3>
      {slider('weightCap', 'Weight limit', 200)}
      {slider('idlePowerCap', 'Power limit', 120)}
      <p class="quiet">
        Battery holds {suit.batteryCapacity} and regains {suit.recharge} per second.
      </p>
    </>
  );
}

function GridSizes({ kind, build, onPick }: { kind: GridKind; build: Build; onPick(size: GridSize): void }) {
  const title = kind === 'gun' ? 'Gun grid' : 'Shield grid';
  const sizes = GRID_SIZES[kind].map((size) => ({ size, fits: resizeGrid(build, size, MODULES) !== null }));
  return (
    <>
      <h3>{title}</h3>
      <div class="row" role="group" aria-label={title}>
        {sizes.map(({ size, fits }) => (
          <button key={sizeText(size)} type="button" aria-pressed={sameSize(size, build)} disabled={!fits} onClick={() => onPick(size)}>
            {sizeText(size)}
          </button>
        ))}
      </div>
      {sizes.some((s) => !s.fits) && (
        <p class="quiet">
          Your {kind} covers {sizeText(coveredSize(build, MODULES))}, so it won't fit a smaller grid.
        </p>
      )}
    </>
  );
}

const PLACES: readonly { id: Mode; name: string; hint: string }[] = [
  { id: 'gear', name: 'My gear', hint: 'Build with the modules you have found. Each can be placed as often as it fits.' },
  { id: 'lab', name: 'Test lab', hint: 'Everything is unlocked, but nothing you find is kept.' },
];

function Lacking({ text }: { text: string }) {
  return text ? <small class="lacking">{text}</small> : null;
}

/** The breakthrough a gun is built around, and whether you have it. */
function Needs({ needs, grade }: { needs: NonNullable<Starter['needs']>; grade: number }) {
  const name = MODULES[needs.module].name.toLowerCase();
  return (
    <small class={`tier-${needs.tier}`}>
      {grade >= gradeNeeded(needs) ? `✓ Your ${name} is ${TIER_NAMES[tierOf(grade)]}` : `Comes alive with ${needs.tier === 'epic' ? 'an' : 'a'} ${needs.tier} ${name}`}
    </small>
  );
}

interface BuildsDialogProps {
  kind: GridKind;
  build: Build;
  mode: Mode;
  onMode(mode: Mode): void;
  /** What a build still needs before you can use it, or nothing. */
  lacking(build: Build): string;
  /** How far a module has come. */
  gradeOf(module: ModuleId): number | null;
  onLoad(build: Build, name: string, suit?: SuitId): void;
  onClose(): void;
}

export function BuildsDialog({ kind, build, mode, onMode, lacking, gradeOf, onLoad, onClose }: BuildsDialogProps) {
  const [saved, setSaved] = useState(loadSaved);
  const [name, setName] = useState('');
  const [pasted, setPasted] = useState('');
  const [message, setMessage] = useState('');
  const code = encodeBuild(build, kind);

  const lackingFor = (text: string) => {
    const saved = decodeBuild(text, kind);
    return saved ? lacking(saved) : '';
  };
  const store = (next: typeof saved, done: string) => {
    setSaved(next);
    setMessage(storeSaved(next) ? done : 'This browser is blocking saves. Copy the code below instead.');
  };
  const load = (text: string, from: string) => {
    const loaded = decodeBuild(text, kind);
    const short = loaded && lacking(loaded);
    if (short) setMessage(`${short}.`);
    else if (loaded) onLoad(loaded, from);
    else setMessage(
        kindOfCode(text) === kind
          ? `That code isn't a ${kind} this version can read.`
          : `That code is for a ${kindOfCode(text)}. Load it from the ${kindOfCode(text)} tab.`,
      );
  };

  const readyMade = (starters: readonly Starter[]) =>
    starters.map((s) => (
      <li key={s.name}>
        <span>
          {s.name}
          {s.needs && <Needs needs={s.needs} grade={gradeOf(s.needs.module) ?? 0} />}
          {lacking(s.build) ? <Lacking text={lacking(s.build)} /> : <small>{s.hint}</small>}
        </span>
        <button type="button" aria-label={`Load ${s.name}`} disabled={lacking(s.build) !== ''} onClick={() => onLoad(s.build, s.name, s.suit)}>
          Load
        </button>
      </li>
    ));

  return (
    <Dialog title="Builds" onClose={onClose}>
      <p role="status" class="dialog-message">
        {message}
      </p>
      <div class="row places" role="group" aria-label="Where to build">
        {PLACES.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={mode === id} onClick={() => mode !== id && onMode(id)}>
            {name}
          </button>
        ))}
      </div>
      <p class="quiet">{PLACES.find((p) => p.id === mode)!.hint}</p>
      <h3>Your {kind}s</h3>
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          const title = name.trim();
          if (!title) return setMessage(`Give this ${kind} a name first.`);
          store([{ name: title, code }, ...saved.filter((s) => s.name !== title || kindOfCode(s.code) !== kind)], `Saved “${title}”.`);
          setName('');
        }}
      >
        <input
          aria-label={`Name for this ${kind}`}
          placeholder={`Name this ${kind}`}
          maxLength={40}
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button type="submit">Save</button>
      </form>
      <ul class="build-list">
        {saved.filter((s) => kindOfCode(s.code) === kind).map((s) => (
          <li key={s.name}>
            <span>
              {s.name}
              <Lacking text={lackingFor(s.code)} />
            </span>
            <button type="button" aria-label={`Load ${s.name}`} disabled={lackingFor(s.code) !== ''} onClick={() => load(s.code, s.name)}>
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
        <input aria-label={`Code for this ${kind}`} readOnly value={code} onFocus={(e) => e.currentTarget.select()} />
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
          load(pasted, `shared ${kind}`);
        }}
      >
        <input
          aria-label={`Paste a ${kind} code`}
          placeholder={`Paste a ${kind} code`}
          value={pasted}
          onInput={(e) => setPasted(e.currentTarget.value)}
        />
        <button type="submit">Load</button>
      </form>

      <h3>Starter {kind}s</h3>
      <ul class="build-list">
        {readyMade([...ALL_STARTERS[kind].filter((s) => !s.needs), ...(mode === 'lab' ? SHOWCASES[kind] : [])])}
        <li>
          <span>Empty grid</span>
          <button type="button" aria-label="Load Empty grid" onClick={() => onLoad({ ...build, placements: [] }, 'Empty grid')}>
            Load
          </button>
        </li>
      </ul>
      {kind === 'gun' && (
        <>
          <h3>Breakthrough guns</h3>
          <p class="quiet">Each is built around what one module learns, and is weak without it. Hunt for that module to get there.</p>
          <ul class="build-list">{readyMade(BREAKTHROUGH_GUNS)}</ul>
        </>
      )}
    </Dialog>
  );
}
