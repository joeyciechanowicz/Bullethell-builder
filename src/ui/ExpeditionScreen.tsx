import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { runArena } from '../app/run-arena.ts';
import { BattleSounds } from '../audio/battle-sounds.ts';
import { sound } from '../audio/player.ts';
import { type Arrival, arrivals, bank, gradeIn, isOpen, hasBeaten, type Loot, nextPlace, openThreat, owned, type Place, readyModules, roadAhead } from '../sim/collection.ts';
import type { Loadout } from '../sim/combat/arena.ts';
import type { BoostChoice, Boosts } from '../sim/combat/boosts.ts';
import { Expedition, type Haul, type Offer } from '../sim/combat/expedition.ts';
import { BOOST_LEVELS, type BoostDef, BOOSTS } from '../sim/content/boosts.ts';
import { PLAYER_HEALTH } from '../sim/content/enemies.ts';
import { CLUSTERS, LEVEL_IDS, LOOT_MODULES } from '../sim/content/levels.ts';
import { type Found, gradeOf, type Prize, TIERS } from '../sim/content/loot.ts';
import { MODULES } from '../sim/content/modules.ts';
import type { Suit } from '../sim/pipeline/types.ts';
import { STORY } from '../story.ts';
import { coveredBy, Gauge, GunGauges, type GunReading, NO_READING, projectileLimit, readGun } from './arena-hud.tsx';
import { BoostIcon } from './BoostIcon.tsx';
import { ReadyDot } from './Dialogs.tsx';
import { TIER_NAMES, TierName } from './grades.tsx';
import { Amount, Cores, Icon, Modules, Scrap } from './Icon.tsx';
import { breakable, ModulePicture } from './Palette.tsx';
import { DangerMeter, LevelBadge, Locks } from './LevelEmblem.tsx';
import { MoveHint } from './MoveHint.tsx';
import { SoundButton } from './SoundButton.tsx';
import { StarMap } from './StarMap.tsx';
import { loadPlace, savePlace } from '../storage/saves.ts';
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
  /** Leaves for the workshop. */
  onUpgrade(): void;
}

export function ExpeditionScreen({ loadout, suit, loot, practice, blocked, onLoot, onLeave, onUpgrade }: ExpeditionScreenProps) {
  /** Which expedition this is, or 0 before the first. */
  const [round, setRound] = useState(0);
  const [planning, setPlanning] = useState(true);
  const [place, setPlace] = useState<Place>(() => {
    const last = loadPlace();
    return last && (practice || isOpen(loot, last)) ? last : nextPlace(loot);
  });
  /** Whether a practice run starts at the boss. */
  const [rehearse, setRehearse] = useState(false);

  const goTo = (next: Place) => {
    setPlace(next);
    savePlace(next);
  };
  const start = (next: Place, straightTo: boolean) => {
    goTo(next);
    setRehearse(straightTo);
    setPlanning(false);
    setRound(round + 1);
  };

  return (
    <section class="range" aria-label="Expedition">
      {planning ? (
        <StarMap loot={loot} practice={practice} blocked={blocked} first={place} onStart={start} onClose={onLeave} />
      ) : (
        <Run
          key={round}
          loadout={loadout}
          suit={suit}
          loot={loot}
          practice={practice}
          place={place}
          rehearse={rehearse}
          onLoot={onLoot}
          onBeaten={goTo}
          onAgain={() => setPlanning(true)}
          onLeave={onLeave}
          onUpgrade={onUpgrade}
        />
      )}
    </section>
  );
}

const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Seconds from one find to the next, and for all of them at most. */
const REVEAL = { each: 0.13, most: 1.8 };

/** What you found, the best first. They show up one by one, and the best last. */
function FoundList({ items, gained, lost }: { items: (Prize & { count: number })[]; gained(found: Prize): 'New' | 'Better' | null; lost: boolean }) {
  const rank = ({ tier }: Prize) => ['common', 'rare', 'epic', 'legendary'].indexOf(tier);
  const some = items.filter((i) => i.count > 0).sort((a, b) => rank(b) - rank(a));
  const after = (i: number) => 0.3 + (some.length - 1 - i) * Math.min(REVEAL.each, REVEAL.most / some.length);
  useEffect(() => {
    if (!lost && !lessMotion()) some.forEach((_, i) => sound.play('deal', { delay: after(i), pitch: 1 + (some.length - i) / 40 }));
  }, []);
  if (some.length === 0) return null;
  return (
    <ul class={`haul-list ${lost ? 'is-lost' : ''}`} aria-label="Modules">
      {some.map(({ module, tier, count }, i) => (
        <li key={`${module} ${tier}`} class={`of-${tier}`} style={{ '--after': `${after(i)}s` }}>
          <ModulePicture module={module} fit={34} />
          <span>
            {breakable(MODULES[module].name)}
            {count > 1 && ` ×\u00a0${count}`}
          </span>
          {tier !== 'common' && <TierName tier={tier} />}
          {gained({ module, tier }) && <b class="new"> {gained({ module, tier })}</b>}
        </li>
      ))}
    </ul>
  );
}

/** Seconds it takes to count up to what you found. */
const COUNTING = 0.9;

/** Counts up to a number, unless you asked for less motion. */
function CountUp({ to }: { to: number }) {
  const [shown, setShown] = useState(() => (lessMotion() ? to : 0));
  useEffect(() => {
    if (shown === to) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const share = Math.min(1, Math.max(0, now - start) / 1000 / COUNTING);
      setShown(Math.round(to * (1 - (1 - share) ** 3)));
      if (share < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <>{shown.toLocaleString('en')}</>;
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
  /** What keeps the lair shut. */
  nests: number;
  valves: number;
  /** Share of its health left, while it is fighting. */
  boss: number | null;
  /** Seconds until it overloads. */
  overload: number | null;
}

interface RunProps extends Omit<ExpeditionScreenProps, 'blocked'> {
  place: Place;
  rehearse: boolean;
  /** Where to go next, after beating a level for the first time at this Threat. */
  onBeaten(next: Place): void;
  onAgain(): void;
}

function Run({ loadout, suit, loot, practice, place, rehearse, onLoot, onBeaten, onAgain, onLeave, onUpgrade }: RunProps) {
  /** As it was on setting out, to tell what is new. */
  const [before] = useState(loot);
  const arena = useRef<HTMLDivElement>(null);
  const gauges = useRef<HTMLDivElement>(null);
  const [run] = useState(
    () => new Expedition(loadout, MODULES, suit, projectileLimit, {
      ...place, seed: Math.random() * 2 ** 32, rehearse, legendaries: practice ? [] : loot.legendaries, hunted: practice ? null : loot.hunted,
    }),
  );
  const [hud, setHud] = useState<Hud>({ zone: 0, health: PLAYER_HEALTH, room: 1, gun: NO_READING, scrap: 0, cores: 0, modules: 0, danger: 1, nests: run.nestsLeft.length, valves: run.valvesLeft.length, boss: null, overload: null });
  const hasShield = (loadout.shield?.placements.length ?? 0) > 0;
  const [hasMoved, setHasMoved] = useState(false);
  const [note, setNote] = useState<(Prize & { road: string }) | null>(null);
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
    const sounds = new BattleSounds(run, (name, options) => sound.play(name, options));
    const stop = runArena(parent, {
      open: async () => (await import('../render/expedition-view.ts')).ExpeditionView.create(parent, run),
      step: (commands, view) => {
        if (paused.current || run.offer) return;
        if (commands.moveX || commands.moveY) setHasMoved(true);
        const result = run.step(commands);
        view.record(result);
        sounds.hear(result);
        const found = result.found.at(-1);
        // What you carry has it already.
        if (found) setNote({ ...found, road: practice || found.tier === 'legendary' ? '' : roadText(before, run.haul, found.module) });
        if (run.offer) setOffer(run.offer);
        if (run.outcome === 'out there' || timer) return;
        // Banked at once, so closing the page now loses nothing.
        if (run.outcome === 'home' && !practice) {
          const after = bank(before, run.haul);
          setSaved(onLoot(after));
          if (run.haul.boss && !hasBeaten(before, run.haul)) onBeaten(nextPlace(after, run.haul));
        }
        timer = window.setTimeout(() => setOver(true), RESULT_DELAY);
      },
      report: (view) => {
        // One last frame can come after the screen has closed.
        if (!gauges.current) return;
        view.covered = coveredBy(gauges.current);
        const { zone, health, haul, player, boss } = run;
        setHud({
          zone, health, room: run.shield.pipeline.room, gun: readGun(run.gun, suit),
          scrap: haul.scrap, cores: haul.cores, modules: countModules(haul), danger: run.danger, nests: run.nestsLeft.length, valves: run.valvesLeft.length,
          boss: boss?.awake ? boss.body.health / boss.body.maxHealth : null,
          overload: boss?.awake && boss.untilOverload !== null ? Math.max(0, Math.ceil(boss.untilOverload)) : null,
        });
        parent.dataset.player = `${Math.round(player.x)},${Math.round(player.y)}`;
        // For tests, which can't see the ground.
        const module = run.pickups.find((p) => p.kind === 'module');
        parent.dataset.module = module ? `${Math.round(module.x)},${Math.round(module.y)}` : '';
      },
      fail: () => setProblem('Needs WebGL'),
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
    const part = run.offer?.part;
    run.choose(index);
    if (index === null && part) setNote({ ...part, road: practice ? '' : roadText(before, run.haul, part.module) });
    sound.play(index === null ? 'scrap' : 'boost');
    setOffer(null);
  };

  const { zone, scrap, cores, modules } = hud;
  const { name } = STORY.levels[run.haul.level];
  return (
    <>
      <div class="range-arena" ref={arena} data-testid="arena" />
      <div class="range-top" ref={gauges}>
        <button type="button" onClick={quit}>
          Leave
        </button>
        <div class="where">
          {hud.boss === null ? (
            <LevelBadge level={run.haul.level} zone={zone} />
          ) : (
            <strong data-testid="boss">{STORY.bosses[run.level.boss]}</strong>
          )}
          {hud.overload !== null && (
            <span class={`overload ${hud.overload <= 20 ? 'bad' : ''}`} data-testid="overload">
              {hud.overload > 0 ? `${hud.overload} s` : 'Overload!'}
            </span>
          )}
          {hud.boss === null ? (
            <div class="signs">
              <DangerMeter danger={hud.danger} />
              {run.level.lock === 'nests' && <Locks kind="nest" left={hud.nests} of={run.level.stretches.length} />}
              {run.level.lock === 'valves' && <Locks kind="valve" left={hud.valves} of={run.level.stretches.length} />}
            </div>
          ) : (
            <div class="boss-health" role="meter" aria-label={STORY.bosses[run.level.boss]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.ceil(hud.boss * 100)}>
              <i style={{ width: `${hud.boss * 100}%` }} />
            </div>
          )}
        </div>
        <div class="range-damage haul" data-testid="haul">
          <Scrap value={scrap} />
          <small>
            <Modules value={modules} />
            {cores > 0 && <Cores value={cores} />}
          </small>
        </div>
        <div class="gauges">
          <Gauge icon="health" label="Health" value={hud.health / PLAYER_HEALTH} bad={hud.health <= PLAYER_HEALTH * 0.35} />
          {hasShield && <Gauge icon="shield" label="Shield" value={hud.room} bad={hud.room < 0.2} />}
          <GunGauges reading={hud.gun} />
        </div>
        <p class="found-note" role="status">
          {note && (
            <>
              {MODULES[note.module].name}
              {note.tier !== 'common' && <TierName tier={note.tier} />}
              {note.road && <small>{note.road}</small>}
            </>
          )}
        </p>
      </div>
      {problem ? <p class="range-help">{problem}</p> : !hasMoved && !over && !offer && <MoveHint arrows />}
      {offer && <CrateChoice offer={offer} boosts={run.boosts} road={practice ? '' : roadText(before, { ...run.haul, modules: [...run.haul.modules, offer.part] }, offer.part.module)} onChoose={choose} />}
      {quitting && (
        <Panel label="Give up?">
          <header>
            <h2>Give up?</h2>
            <SoundButton />
          </header>
          <div class="chips">
            <LevelBadge level={run.haul.level} zone={zone} />
            {name}
            <Amount icon="skull" value={`${Math.round(hud.danger * 100)}%`} label="danger" />
          </div>
          <p class="chips">
            Lose <Scrap value={scrap} class="bad" /> <Modules value={modules} class="bad" /> <Cores value={cores} class="bad" />
          </p>
          <p class="chips to-exit">
            <Icon name="exit" /> Use an exit to keep it
          </p>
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
      {over && <Result run={run} before={before} practice={practice} saved={saved} onAgain={onAgain} onLeave={onLeave} onUpgrade={onUpgrade} />}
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

/** What you have found of a module, this trip included, counted towards its next breakthrough. */
function roadText(before: Loot, haul: Haul, module: Found['module']): string {
  if (!owned(before, module)) return 'New';
  const after = bank(before, haul);
  const arrived = arrivals(before, after).find((a) => a.module === module);
  if (arrived) return `${TIER_NAMES[arrived.tier]} ready: ${arrived.breakthrough.name}`;
  const road = roadAhead(after, module);
  return road ? `${Math.floor(road.progress * 100)}% to ${TIER_NAMES[road.tier]}` : '';
}

interface CrateChoiceProps {
  offer: Offer;
  /** How far the part on offer would bring its module. */
  road: string;
  /** Those you have already. */
  boosts: Boosts;
  onChoose(index: number | null): void;
}

function CrateChoice({ offer, road, boosts, onChoose }: CrateChoiceProps) {
  const [openedAt] = useState(() => performance.now());
  const pick = (index: number | null) => performance.now() - openedAt >= CHOICE_DELAY && onChoose(index);
  return (
    <Panel label="Crate">
      <h2>Pick one</h2>
      <div class="choices">
        {offer.choices.map((choice, i) => (
          <Choice key={choice.boost} index={i} choice={choice} boosts={boosts} onPick={() => pick(i)} />
        ))}
        <button type="button" class={`choice part of-${offer.part.tier}`} style={{ '--after': `${offer.choices.length * 0.07}s` }} aria-label={`Take the part: ${MODULES[offer.part.module].name}`} {...usePress(() => pick(null))}>
          <ModulePicture module={offer.part.module} fit={40} />
          <span>
            {MODULES[offer.part.module].name}
            {offer.part.tier !== 'common' && <TierName tier={offer.part.tier} />}
            <small>
              To keep
              {road && (
                <>
                  {' · '}
                  <b class="road">{road}</b>
                </>
              )}
            </small>
          </span>
        </button>
      </div>
      <BoostList boosts={boosts.list} />
    </Panel>
  );
}

function Choice({ index, choice: { boost, level }, boosts, onPick }: { index: number; choice: BoostChoice; boosts: Boosts; onPick(): void }) {
  const { name, text, family, once }: BoostDef = BOOSTS[boost];
  const had = boosts.level(boost);
  const strengthens = boosts.strengthens(boost);
  return (
    <button type="button" class={`choice family-${family}`} style={{ '--after': `${index * 0.07}s` }} aria-label={once ? name : `${name}, level ${level}`} {...usePress(onPick)}>
      <BoostIcon boost={boost} />
      <span>
        {name}
        {!once && (
          <b class="level">
            {' '}
            {'◆'.repeat(had)}
            <i>{'◆'.repeat(level - had)}</i>
            {'◇'.repeat(BOOST_LEVELS - level)}
          </b>
        )}
        <small>{text(level)}</small>
      </span>
      {strengthens.length > 0 && (
        <span class="strengthens" role="img" aria-label={`For your ${strengthens.map((module) => MODULES[module].name).join(', ')}`}>
          {strengthens.map((module) => <ModulePicture key={module} module={module} fit={24} />)}
        </span>
      )}
    </button>
  );
}

function BoostList({ boosts }: { boosts: readonly BoostChoice[] }) {
  if (boosts.length === 0) return null;
  return (
    <ul class="found-list boost-list" aria-label="Your boosts">
      {boosts.map(({ boost, level }) => (
        <li key={boost}>
          <BoostIcon boost={boost} /> {BOOSTS[boost].name} {level}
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
  onUpgrade(): void;
}

/** At most this many breakthroughs are named, so the rest stays on screen. */
const MOST_ARRIVALS = 2;

/** What your haul has brought within reach. This is what the trip was for, so it comes first. */
function Arrivals({ all }: { all: readonly Arrival[] }) {
  const rest = all.length - MOST_ARRIVALS;
  return (
    <ul class="arrivals" aria-label="Breakthroughs">
      {all.slice(0, MOST_ARRIVALS).map(({ module, tier, breakthrough, learned }) => (
        <li key={module} class={`of-${tier}`}>
          <ModulePicture module={module} fit={34} />
          <span>
            <b class={`tier-${tier}`}>{TIER_NAMES[tier]}</b> {MODULES[module].name.toLowerCase()}
            {!learned && ' ready'}
            <small>
              <b>{breakthrough.name}</b> {breakthrough.text}
            </small>
          </span>
        </li>
      ))}
      {rest > 0 && <li>+{rest}</li>}
    </ul>
  );
}

/** What a win has opened. */
function whatOpened(before: Loot, after: Loot): string[] {
  const levels = LEVEL_IDS.filter((level) => isOpen(after, { level, threat: 1 }) && !isOpen(before, { level, threat: 1 }));
  const clusters = CLUSTERS.filter(({ id }) => openThreat(after, id) > openThreat(before, id));
  return [...levels.map((level) => STORY.levels[level].name), ...clusters.map(({ id }) => `${STORY.clusters[id]} Threat ${openThreat(after, id)}`)];
}

function Result({ run, before, practice, saved, onAgain, onLeave, onUpgrade }: ResultProps) {
  const { haul, seconds, kills } = run;
  const home = run.outcome === 'home';
  const { after: ending } = STORY.levels[haul.level];
  const boss = STORY.bosses[run.level.boss];
  const left = run.boss && Math.ceil((run.boss.body.health / run.boss.body.maxHealth) * 100);
  const won = home && !practice && haul.boss !== null;
  const first = won && !hasBeaten(before, haul);
  const after = home && !practice ? bank(before, haul) : before;
  const reached = arrivals(before, after);
  const ready = after !== before && readyModules(after).length > 0;
  const opened = first ? whatOpened(before, bank(before, haul)) : [];
  const usual = LOOT_MODULES.flatMap((module) =>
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
      <header>
        <h2>{home ? 'Escaped' : 'You died'}</h2>
        <LevelBadge level={haul.level} zone={run.deepest} />
      </header>
      {practice ? <p class="quiet">Practice: nothing is kept</p> : !home && <p class="bad">Loot lost</p>}
      {haul.boss ? (
        <p class="chips beaten">
          <span>
            <Icon name="boss" /> {boss} beaten{haul.threat > 1 && `, Threat ${haul.threat}`}
          </span>
          {opened.map((what) => (
            <span key={what}>
              <Icon name="unlock" /> {what}
            </span>
          ))}
        </p>
      ) : run.boss?.awake ? (
        <p class="chips">
          <Icon name="boss" /> {boss}
          <span class="boss-health" role="img" aria-label={`${left}% health left`}>
            <i style={{ width: `${left}%` }} />
          </span>
          {left}%
        </p>
      ) : (
        home && !practice && !hasBeaten(before, haul) && (
          <p class="chips">
            <Icon name="boss" /> {boss} not beaten
          </p>
        )
      )}
      {first && ending && before.beaten[haul.level] === undefined && <p class="story">{ending}</p>}
      {reached.length > 0 && <Arrivals all={reached} />}
      {!saved && <p class="bad">Not saved: this browser blocks storage. Your loot is gone once you close the page.</p>}
      <div class="facts chips" role="group" aria-label="The expedition">
        <Amount icon="time" value={`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`} label="long" />
        <Amount icon="damage" value={kills} label="kills" />
        <Scrap value={haul.scrap}>{home ? <CountUp to={haul.scrap} /> : undefined}</Scrap>
        <Cores value={haul.cores} />
        <Modules value={countModules(haul)} />
      </div>
      <FoundList items={items} gained={gain} lost={!home} />
      <BoostList boosts={run.boosts.list} />
      <div class="row">
        <button type="button" class="primary" onClick={onAgain}>
          Star map
        </button>
        <button type="button" onClick={ready ? onUpgrade : onLeave}>
          {ready ? 'Upgrade' : 'Builder'}
          {ready && <ReadyDot />}
        </button>
      </div>
    </Panel>
  );
}
