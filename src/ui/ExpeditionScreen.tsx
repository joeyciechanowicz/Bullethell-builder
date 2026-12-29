import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { runArena } from '../app/run-arena.ts';
import { bank, copies, type Loot, owned } from '../sim/collection.ts';
import type { Loadout } from '../sim/combat/arena.ts';
import { Expedition, type Offer } from '../sim/combat/expedition.ts';
import { PLAYER_HEALTH } from '../sim/content/enemies.ts';
import { ZONES } from '../sim/content/expedition.ts';
import { type Found, FOUND_FROM, gradeOf, tierOf, TIERS } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { graded } from '../sim/pipeline/graded.ts';
import type { Suit } from '../sim/pipeline/types.ts';
import { coveredBy, Gauge, GunGauges, type GunReading, NO_READING, projectileLimit, readGun } from './arena-hud.tsx';
import { Dialog } from './Dialogs.tsx';
import { gradeName, TIER_NAMES, TierName } from './grades.tsx';
import { ModulePicture } from './Palette.tsx';
import { usePress } from './Tool.tsx';

/** Lets the last moment play out before the result covers it. */
const RESULT_DELAY = 700;
/** How long the name of something you picked up stays on screen. */
const NOTE_TIME = 2200;
/** Presses this soon after a crate opens were probably meant for moving. */
const CHOICE_DELAY = 350;

interface ExpeditionScreenProps {
  loadout: Loadout;
  suit: Suit;
  loot: Loot;
  /** From the test lab, so nothing is kept. */
  practice: boolean;
  /** Returns whether it could be saved. */
  onLoot(loot: Loot): boolean;
  onLeave(): void;
}

export function ExpeditionScreen({ loadout, suit, loot, practice, onLoot, onLeave }: ExpeditionScreenProps) {
  /** Which expedition this is, or 0 before the first. */
  const [round, setRound] = useState(0);
  const [planning, setPlanning] = useState(true);

  const start = (wanted: ModuleId | null) => {
    onLoot({ ...loot, wanted });
    setPlanning(false);
    setRound(round + 1);
  };

  return (
    <section class="range" aria-label="Expedition">
      {planning ? (
        <PlanDialog loot={loot} practice={practice} onStart={start} onClose={onLeave} />
      ) : (
        <Run
          key={round}
          loadout={loadout}
          suit={suit}
          loot={loot}
          practice={practice}
          onLoot={onLoot}
          onAgain={() => setPlanning(true)}
          onLeave={onLeave}
        />
      )}
    </section>
  );
}

const ZONE_LABELS = ['Found everywhere', `From the ${ZONES[1].name} on`, `Only in ${ZONES[2].name[0].toLowerCase()}${ZONES[2].name.slice(1)}`];

function PlanDialog({ loot, practice, onStart, onClose }: { loot: Loot; practice: boolean; onStart(wanted: ModuleId | null): void; onClose(): void }) {
  const [wanted, setWanted] = useState(loot.wanted);
  return (
    <Dialog title="Expedition" onClose={onClose}>
      <p>
        {practice
          ? 'A practice run with your test lab build. Nothing you find is kept.'
          : 'Go deeper for better loot, then stand on an exit to bring it home. If you fall, you lose what you carry, but never your gear.'}
      </p>
      <label class="wanted">
        <span>Look for</span>
        <select value={wanted ?? ''} onChange={(e) => setWanted((e.currentTarget.value || null) as ModuleId | null)}>
          <option value="">Anything</option>
          {FOUND_FROM.map((modules, zone) => (
            <optgroup key={zone} label={ZONE_LABELS[zone]}>
              {modules.map((id) => (
                <option key={id} value={id}>
                  {MODULES[id].name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <small>Turns up more often this time</small>
      </label>
      {!practice && <Stores loot={loot} />}
      <div class="dialog-action">
        <button type="button" class="primary" onClick={() => onStart(wanted)}>
          Set out
        </button>
      </div>
    </Dialog>
  );
}

function Stores({ loot }: { loot: Loot }) {
  const mine = FOUND_FROM.flat().map((module) => ({ module, grades: copies(loot, module) })).filter((m) => m.grades.length > 0);
  return (
    <section aria-label="Stores">
      <h3>Everything you own</h3>
      <p>
        <b>{loot.scrap}</b> scrap, <b>{loot.cores}</b> {loot.cores === 1 ? 'core' : 'cores'}
      </p>
      <ul class="found-list" aria-label="Modules">
        {mine.map(({ module, grades: [best, ...others] }) => (
          <li key={module}>
            {MODULES[module].name}
            {others.length > 0 && ` × ${others.length + 1}`}
            {best > 0 && others.length > 0 && ', best'}
            {best > 0 && <b class={`tier-${tierOf(best)}`}> {gradeName(best)}</b>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FoundList({ items, isNew }: { items: (Found & { count: number })[]; isNew?(module: ModuleId): boolean }) {
  const some = items.filter((i) => i.count > 0);
  if (some.length === 0) return null;
  return (
    <ul class="found-list" aria-label="Modules">
      {some.map(({ module, tier, count }) => (
        <li key={`${module} ${tier}`}>
          {MODULES[module].name}
          {count > 1 && ` × ${count}`}
          {tier !== 'common' && <TierName tier={tier} />}
          {isNew?.(module) && <b class="new"> New</b>}
        </li>
      ))}
    </ul>
  );
}

interface Hud {
  zone: number;
  health: number;
  room: number;
  gun: GunReading;
  scrap: number;
  cores: number;
  modules: number;
  /** Stayed so long that the enemies keep getting worse. */
  late: boolean;
}

interface RunProps extends ExpeditionScreenProps {
  onAgain(): void;
}

function Run({ loadout, suit, loot, practice, onLoot, onAgain, onLeave }: RunProps) {
  /** As it was on setting out, to tell what is new. */
  const [before] = useState(loot);
  const arena = useRef<HTMLDivElement>(null);
  const gauges = useRef<HTMLDivElement>(null);
  const [run] = useState(() => new Expedition(loadout, MODULES, suit, projectileLimit, loot.wanted, Math.random() * 2 ** 32));
  const [hud, setHud] = useState<Hud>({ zone: 0, health: PLAYER_HEALTH, room: 1, gun: NO_READING, scrap: 0, cores: 0, modules: 0, late: false });
  const hasShield = (loadout.shield?.placements.length ?? 0) > 0;
  const [hasMoved, setHasMoved] = useState(false);
  const [note, setNote] = useState<Found | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [problem, setProblem] = useState('');
  const [over, setOver] = useState(false);
  const [saved, setSaved] = useState(true);
  const [quitting, setQuitting] = useState(false);
  /** Read by the game loop, which outlives any one render. */
  const paused = useRef(false);
  paused.current = quitting;

  useEffect(() => {
    const parent = arena.current!;
    let timer = 0;
    const stop = runArena(parent, {
      open: async () => (await import('../render/expedition-view.ts')).ExpeditionView.create(parent, run),
      step: (commands, view) => {
        if (paused.current || run.offer) return;
        if (commands.moveX || commands.moveY) setHasMoved(true);
        const result = run.step(commands);
        view.record(result);
        if (result.found.length > 0) setNote(result.found[result.found.length - 1]);
        if (run.offer) setOffer(run.offer);
        if (run.outcome === 'out there' || timer) return;
        // Banked at once, so closing the page now loses nothing.
        if (run.outcome === 'home' && !practice) setSaved(onLoot(bank(before, run.haul)));
        timer = window.setTimeout(() => setOver(true), RESULT_DELAY);
      },
      report: (view) => {
        // One last frame can come after the screen has closed.
        if (!gauges.current) return;
        view.covered = coveredBy(gauges.current);
        const { zone, health, haul, player } = run;
        setHud({
          zone, health, room: run.shield.pipeline.room, gun: readGun(run.gun, suit),
          scrap: haul.scrap, cores: haul.cores, modules: haul.modules.length, late: run.pressure > 1,
        });
        parent.dataset.player = `${Math.round(player.x)},${Math.round(player.y)}`;
      },
      fail: () => setProblem('This browser could not start the expedition. It needs WebGL.'),
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, []);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), NOTE_TIME);
    return () => clearTimeout(timer);
  }, [note]);

  const quit = () => (over || problem ? onLeave() : run.outcome === 'out there' && setQuitting(true));
  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && !offer && (quitting ? setQuitting(false) : quit());
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  });

  const choose = (index: number | null) => {
    run.choose(index);
    setOffer(null);
  };

  const { zone, scrap, cores, modules } = hud;
  const message = problem || (!hasMoved && 'Hold and push to move. The green arrow points to the way out') || (hud.late && 'They know you are here. Time to leave');
  return (
    <>
      <div class="range-arena" ref={arena} data-testid="arena" />
      <div class="range-top" ref={gauges}>
        <button type="button" onClick={quit}>
          Leave
        </button>
        <strong data-testid="zone">{ZONES[zone].name}</strong>
        <div class="range-damage haul" data-testid="haul">
          <b>{scrap}</b> scrap
          <small>
            {modules} {modules === 1 ? 'module' : 'modules'}
            {cores > 0 && `, ${cores} ${cores === 1 ? 'core' : 'cores'}`}
          </small>
        </div>
        <div class="gauges">
          <Gauge label="Health" value={hud.health / PLAYER_HEALTH} bad={hud.health <= PLAYER_HEALTH * 0.35} />
          {hasShield && <Gauge label="Shield" value={hud.room} bad={hud.room < 0.2} />}
          <GunGauges reading={hud.gun} />
        </div>
        <p class="found-note" role="status">
          {note && (
            <>
              Found {MODULES[note.module].name}
              {note.tier !== 'common' && <TierName tier={note.tier} />}
            </>
          )}
        </p>
      </div>
      {message && !over && <p class="range-help">{message}</p>}
      {offer && <CrateChoice offer={offer} loot={loot} onChoose={choose} />}
      {quitting && (
        <Panel label="Give up?">
          <h2>Give up?</h2>
          <p>You lose what you carry. To keep it, follow the green arrow to an exit.</p>
          <div class="row">
            <button type="button" class="primary" onClick={() => setQuitting(false)}>
              Keep going
            </button>
            <button type="button" onClick={onLeave}>
              Give up
            </button>
          </div>
        </Panel>
      )}
      {over && <Result run={run} before={before} practice={practice} saved={saved} onAgain={onAgain} onLeave={onLeave} />}
    </>
  );
}

/** Focused when it opens, so it is read out and its buttons come next. */
function Panel({ label, children }: { label: string; children: ComponentChildren }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  return (
    <section class="fight-result one-column" aria-label={label} ref={panel} tabIndex={-1}>
      {children}
    </section>
  );
}

function CrateChoice({ offer, loot, onChoose }: { offer: Offer; loot: Loot; onChoose(index: number | null): void }) {
  const [openedAt] = useState(() => performance.now());
  const pick = (index: number | null) => performance.now() - openedAt >= CHOICE_DELAY && onChoose(index);
  return (
    <Panel label="Crate">
      <h2>Take one</h2>
      {offer.cores > 0 && <p>You also found a core.</p>}
      <div class="choices">
        {offer.choices.map((found, i) => (
          <Choice key={found.module} found={found} count={owned(loot, found.module)} onPick={() => pick(i)} />
        ))}
      </div>
      <button type="button" {...usePress(() => pick(null))}>
        Leave them, stay light
      </button>
    </Panel>
  );
}

function Choice({ found: { module, tier }, count, onPick }: { found: Found; count: number; onPick(): void }) {
  const { name, description, weight } = graded(MODULES[module], gradeOf(tier));
  return (
    <button type="button" class={`choice choice-${tier}`} aria-label={`${TIER_NAMES[tier]} ${name}`} {...usePress(onPick)}>
      <ModulePicture module={module} cellSize={16} />
      <span>
        {name}
        <TierName tier={tier} />
        <small>{description}</small>
        <small>
          Weight {weight}, {count === 0 ? 'new to you' : `you own ${count}`}
        </small>
      </span>
    </button>
  );
}

interface ResultProps {
  run: Expedition;
  before: Loot;
  practice: boolean;
  saved: boolean;
  onAgain(): void;
  onLeave(): void;
}

function Result({ run, before, practice, saved, onAgain, onLeave }: ResultProps) {
  const { haul, seconds, kills } = run;
  const home = run.outcome === 'home';
  const items = FOUND_FROM.flat().flatMap((module) =>
    TIERS.map((tier) => ({ module, tier, count: haul.modules.filter((f) => f.module === module && f.tier === tier).length })),
  );
  return (
    <Panel label="Result">
      <h2>{!home ? 'You fell' : practice ? 'You got out' : 'Home with your haul'}</h2>
      {practice ? <p>A practice run, so nothing is kept.</p> : !home && <p>Everything you carried is lost.</p>}
      {!saved && <p class="bad">This browser won't save your haul, so it lasts until you close the page.</p>}
      <dl aria-label="The expedition">
        <dt>Time</dt>
        <dd>
          {Math.floor(seconds / 60)}:{String(Math.floor(seconds % 60)).padStart(2, '0')}
        </dd>
        <dt>Deepest zone</dt>
        <dd>{ZONES[run.deepest].name}</dd>
        <dt>Defeated</dt>
        <dd>{kills}</dd>
        <dt>Scrap</dt>
        <dd>{haul.scrap}</dd>
        <dt>Cores</dt>
        <dd>{haul.cores}</dd>
        <dt>Modules</dt>
        <dd>{haul.modules.length}</dd>
      </dl>
      <FoundList items={items} isNew={(module) => home && !practice && owned(before, module) === 0} />
      <div class="row">
        <button type="button" class="primary" onClick={onAgain}>
          Go again
        </button>
        <button type="button" onClick={onLeave}>
          Back to builder
        </button>
      </div>
    </Panel>
  );
}
