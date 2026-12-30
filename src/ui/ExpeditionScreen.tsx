import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { runArena } from '../app/run-arena.ts';
import { bank, gradeIn, type Loot, owned } from '../sim/collection.ts';
import type { Loadout } from '../sim/combat/arena.ts';
import type { BoostChoice, Boosts } from '../sim/combat/boosts.ts';
import { Expedition, type Haul, type Offer } from '../sim/combat/expedition.ts';
import { type BoostDef, BOOSTS, type BoostId, halves, mostLevels } from '../sim/content/boosts.ts';
import { BOSS_KINDS, BOSSES, type BossKind } from '../sim/content/bosses.ts';
import { PLAYER_HEALTH } from '../sim/content/enemies.ts';
import { ZONES } from '../sim/content/expedition.ts';
import { FOUND_FROM, gradeOf, type Prize, tierOf, TIERS } from '../sim/content/loot.ts';
import { LEGENDARIES, MODULES, type ModuleId } from '../sim/content/modules.ts';
import { traitName } from '../sim/content/traits.ts';
import type { Suit } from '../sim/pipeline/types.ts';
import { coveredBy, Gauge, GunGauges, type GunReading, NO_READING, projectileLimit, readGun } from './arena-hud.tsx';
import { Dialog } from './Dialogs.tsx';
import { BoostIcon } from './BoostIcon.tsx';
import { gradeName, TierName } from './grades.tsx';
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
  /** Why you can't set out like this, or nothing. */
  blocked: string;
  /** Returns whether it could be saved. */
  onLoot(loot: Loot): boolean;
  onLeave(): void;
}

export function ExpeditionScreen({ loadout, suit, loot, practice, blocked, onLoot, onLeave }: ExpeditionScreenProps) {
  /** Which expedition this is, or 0 before the first. */
  const [round, setRound] = useState(0);
  const [planning, setPlanning] = useState(true);
  /** The boss a practice run starts at, if any. */
  const [rehearse, setRehearse] = useState<BossKind | null>(null);

  const start = (wanted: ModuleId | null, straightTo: BossKind | null) => {
    onLoot({ ...loot, wanted });
    setRehearse(straightTo);
    setPlanning(false);
    setRound(round + 1);
  };

  return (
    <section class="range" aria-label="Expedition">
      {planning ? (
        <PlanDialog loot={loot} practice={practice} blocked={blocked} straightTo={rehearse} onStart={start} onClose={onLeave} />
      ) : (
        <Run
          key={round}
          loadout={loadout}
          suit={suit}
          loot={loot}
          practice={practice}
          rehearse={rehearse}
          onLoot={onLoot}
          onAgain={() => setPlanning(true)}
          onLeave={onLeave}
        />
      )}
    </section>
  );
}

const ZONE_LABELS = ['Found everywhere', `From the ${ZONES[1].name} on`, `Only in ${ZONES[2].name[0].toLowerCase()}${ZONES[2].name.slice(1)}`];

interface PlanDialogProps {
  loot: Loot;
  practice: boolean;
  blocked: string;
  straightTo: BossKind | null;
  onStart(wanted: ModuleId | null, straightTo: BossKind | null): void;
  onClose(): void;
}

function PlanDialog({ loot, practice, blocked, straightTo, onStart, onClose }: PlanDialogProps) {
  const [wanted, setWanted] = useState(loot.wanted);
  const [boss, setBoss] = useState(straightTo);
  const waiting = BOSSES[boss ?? loot.boss];
  const found = loot.legendaries.length;
  const prize = found === 0 ? 'Your first win leaves a legendary module' : found < LEGENDARIES.length && 'It may leave a legendary module';
  return (
    <Dialog title="Expedition" onClose={onClose}>
      <p>
        {practice
          ? 'A practice run, so nothing you find is kept. Crates hold boosts, and their guards carry the loot.'
          : 'Go deeper for better loot, then stand on an exit to bring it home. If you fall, you lose what you carry, but never your gear.'}
      </p>
      {!practice && <p>Crates hold boosts that last until you leave. Their guards carry the loot.</p>}
      <p class="waiting">
        <b>{waiting.name}</b> waits beyond the core. {waiting.hint}. {!practice && prize && `${prize}.`}
      </p>
      <div class="plan-choices">
        {practice && (
          <label class="wanted">
            <span>Start</span>
            <select value={boss ?? ''} onChange={(e) => setBoss((e.currentTarget.value || null) as BossKind | null)}>
              <option value="">At the beginning</option>
              {BOSS_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  At {BOSSES[kind].name}, with boosts
                </option>
              ))}
            </select>
          </label>
        )}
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
      </div>
      {!practice && <Stores loot={loot} />}
      <div class="dialog-action">
        {blocked && (
          <p class="bad" role="alert">
            {blocked}
          </p>
        )}
        <button type="button" class="primary" disabled={blocked !== ''} onClick={() => onStart(wanted, boss)}>
          Set out
        </button>
      </div>
    </Dialog>
  );
}

function Stores({ loot }: { loot: Loot }) {
  const mine = FOUND_FROM.flat().filter((module) => owned(loot, module)).map((module) => ({ module, grade: gradeIn(loot, module) }));
  return (
    <section aria-label="Stores">
      <h3>Everything you have</h3>
      <p>
        <b>{loot.scrap}</b> scrap, <b>{loot.cores}</b> {loot.cores === 1 ? 'core' : 'cores'}
      </p>
      <ul class="found-list" aria-label="Modules">
        {loot.legendaries.map((module) => (
          <li key={module}>
            {traitName(MODULES[module], loot.traits[module] ?? [])}
            <TierName tier="legendary" />
          </li>
        ))}
        {mine.map(({ module, grade }) => (
          <li key={module}>
            {MODULES[module].name}
            {grade > 0 && <b class={`tier-${tierOf(grade)}`}> {gradeName(grade)}</b>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FoundList({ items, gained }: { items: (Prize & { count: number })[]; gained?(found: Prize): 'New' | 'Better' | null }) {
  const some = items.filter((i) => i.count > 0);
  if (some.length === 0) return null;
  return (
    <ul class="found-list" aria-label="Modules">
      {some.map(({ module, tier, count }) => (
        <li key={`${module} ${tier}`}>
          {MODULES[module].name}
          {count > 1 && ` × ${count}`}
          {tier !== 'common' && <TierName tier={tier} />}
          {gained?.({ module, tier }) && <b class="new"> {gained({ module, tier })}</b>}
        </li>
      ))}
    </ul>
  );
}

const countModules = ({ modules, legendary }: Haul) => modules.length + (legendary ? 1 : 0);

interface Hud {
  zone: number;
  health: number;
  room: number;
  gun: GunReading;
  scrap: number;
  cores: number;
  modules: number;
  /** 1 on setting out, and higher the longer you stay. */
  danger: number;
  /** Share of its health left, while it is fighting. */
  boss: number | null;
}

interface RunProps extends Omit<ExpeditionScreenProps, 'blocked'> {
  rehearse: BossKind | null;
  onAgain(): void;
}

function Run({ loadout, suit, loot, practice, rehearse, onLoot, onAgain, onLeave }: RunProps) {
  /** As it was on setting out, to tell what is new. */
  const [before] = useState(loot);
  const arena = useRef<HTMLDivElement>(null);
  const gauges = useRef<HTMLDivElement>(null);
  const [run] = useState(
    () => new Expedition(loadout, MODULES, suit, projectileLimit, loot.wanted, Math.random() * 2 ** 32, rehearse ?? loot.boss, rehearse !== null, practice ? [] : loot.legendaries),
  );
  const [hud, setHud] = useState<Hud>({ zone: 0, health: PLAYER_HEALTH, room: 1, gun: NO_READING, scrap: 0, cores: 0, modules: 0, danger: 1, boss: null });
  const hasShield = (loadout.shield?.placements.length ?? 0) > 0;
  const [hasMoved, setHasMoved] = useState(false);
  const [note, setNote] = useState<Prize | null>(null);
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
        const { zone, health, haul, player, boss } = run;
        setHud({
          zone, health, room: run.shield.pipeline.room, gun: readGun(run.gun, suit),
          scrap: haul.scrap, cores: haul.cores, modules: countModules(haul), danger: run.danger,
          boss: boss?.awake ? boss.body.health / boss.body.maxHealth : null,
        });
        parent.dataset.player = `${Math.round(player.x)},${Math.round(player.y)}`;
        // For tests, which can't see the ground.
        const module = run.pickups.find((p) => p.kind === 'module');
        parent.dataset.module = module ? `${Math.round(module.x)},${Math.round(module.y)}` : '';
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
  const message = problem || (!hasMoved && 'Hold and push to move. The green arrow points to the way out');
  return (
    <>
      <div class="range-arena" ref={arena} data-testid="arena" />
      <div class="range-top" ref={gauges}>
        <button type="button" onClick={quit}>
          Leave
        </button>
        <div class="where">
          <strong data-testid="zone">{hud.boss === null ? ZONES[zone].name : BOSSES[run.bossKind].name}</strong>
          {hud.boss === null ? (
            <small title="Enemies get tougher and drop more the longer you stay">Danger {Math.round(hud.danger * 100)}%</small>
          ) : (
            <div class="boss-health" role="meter" aria-label={BOSSES[run.bossKind].name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.ceil(hud.boss * 100)}>
              <i style={{ width: `${hud.boss * 100}%` }} />
            </div>
          )}
        </div>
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
      {offer && <CrateChoice offer={offer} boosts={run.boosts} onChoose={choose} />}
      {quitting && (
        <Panel label="Give up?">
          <h2>Give up?</h2>
          <p>You lose what you carry. To keep it, follow the green arrow to an exit.</p>
          <BoostList boosts={run.boosts.list} />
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

interface CrateChoiceProps {
  offer: Offer;
  /** Those you have already. */
  boosts: Boosts;
  onChoose(index: number | null): void;
}

function CrateChoice({ offer, boosts, onChoose }: CrateChoiceProps) {
  const [openedAt] = useState(() => performance.now());
  const pick = (index: number | null) => performance.now() - openedAt >= CHOICE_DELAY && onChoose(index);
  return (
    <Panel label="Crate">
      <h2>Choose a boost</h2>
      <div class="choices">
        {offer.choices.map((choice, i) => (
          <Choice key={choice.boost} choice={choice} boosts={boosts} onPick={() => pick(i)} />
        ))}
      </div>
      <button type="button" {...usePress(() => pick(null))}>
        Take {offer.scrap} scrap instead
      </button>
      <BoostList boosts={boosts.list} />
    </Panel>
  );
}

const both = (ids: readonly BoostId[]) => ids.map((id) => BOOSTS[id].name).join(' and ');

function Choice({ choice: { boost, level }, boosts, onPick }: { choice: BoostChoice; boosts: Boosts; onPick(): void }) {
  const { name, text, family, once }: BoostDef = BOOSTS[boost];
  const pair = halves(boost);
  const had = boosts.level(boost);
  const partners = boosts.partners(boost);
  const levels = !once && !pair;
  return (
    <button type="button" class={`choice family-${family}`} aria-label={!levels ? name : `${name}, level ${level}`} {...usePress(onPick)}>
      <BoostIcon boost={boost} />
      <span>
        {name}
        {levels && (
          <b class="level">
            {' '}
            {'◆'.repeat(level)}
            {'◇'.repeat(mostLevels(boost) - level)}
          </b>
        )}
        <small>{text(level)}</small>
        {pair && <small>From {both(pair)}</small>}
        {had > 0 && <small>You have level {had}</small>}
        {had === 0 && partners.length > 0 && <small>Can pair with {both(partners)}</small>}
      </span>
    </button>
  );
}

function BoostList({ boosts }: { boosts: readonly BoostChoice[] }) {
  if (boosts.length === 0) return null;
  return (
    <ul class="found-list boost-list" aria-label="Your boosts">
      {boosts.map(({ boost, level }) => (
        <li key={boost}>
          <BoostIcon boost={boost} /> {BOOSTS[boost].name} {!halves(boost) && level}
        </li>
      ))}
    </ul>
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
  const usual = FOUND_FROM.flat().flatMap((module) =>
    TIERS.map((tier) => ({ module, tier, count: haul.modules.filter((f) => f.module === module && f.tier === tier).length })),
  );
  const items = haul.legendary ? [{ module: haul.legendary, tier: 'legendary' as const, count: 1 }, ...usual] : usual;
  const gain = ({ module, tier }: Prize) => {
    if (!home || practice) return null;
    if (tier === 'legendary') return 'New';
    return !owned(before, module) ? 'New' : gradeOf(tier) > gradeIn(before, module) ? 'Better' : null;
  };
  return (
    <Panel label="Result">
      <h2>{!home ? 'You fell' : practice ? 'You got out' : 'Home with your haul'}</h2>
      {practice ? <p>A practice run, so nothing is kept.</p> : !home && <p>Everything you carried is lost.</p>}
      {haul.boss && <p class="beaten">You beat {BOSSES[haul.boss].name}.</p>}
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
        <dd>{countModules(haul)}</dd>
      </dl>
      <BoostList boosts={run.boosts.list} />
      <FoundList items={items} gained={gain} />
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
