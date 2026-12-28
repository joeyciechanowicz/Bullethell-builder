import { useEffect, useRef, useState } from 'preact/hooks';
import { runArena } from '../app/run-arena.ts';
import type { BenchResult } from '../sim/bench.ts';
import { HordeFight } from '../sim/combat/horde-fight.ts';
import {
  ENEMIES,
  ENEMY_KINDS,
  HORDE_LIMITS,
  type HordeSetup,
  HORDES,
  PLAYER_HEALTH,
  TOUGHNESS,
} from '../sim/content/enemies.ts';
import { MODULES } from '../sim/content/modules.ts';
import type { Build, Suit } from '../sim/pipeline/types.ts';
import { CONTROLS_HELP, Gauge, GunGauges, type GunReading, NO_READING, projectileLimit, readGun, usedControls } from './arena-hud.tsx';
import { Dialog } from './Dialogs.tsx';
import { loadHorde, saveHorde } from './storage.ts';

/** Lets the last moment of a fight play out before the result covers it. */
const RESULT_DELAY = 900;

interface HordeScreenProps {
  build: Build;
  suit: Suit;
  bench: BenchResult | null;
  onLeave(): void;
}

export function HordeScreen({ build, suit, bench, onLeave }: HordeScreenProps) {
  const [setup, setSetup] = useState<HordeSetup>(loadHorde);
  /** Which fight this is, or 0 before the first. Every new number starts one. */
  const [round, setRound] = useState(0);
  const [choosing, setChoosing] = useState(true);

  const start = (next: HordeSetup) => {
    saveHorde(next);
    setSetup(next);
    setChoosing(false);
    setRound(round + 1);
  };

  return (
    <section class="range" aria-label="Horde fight">
      {round > 0 && !choosing && (
        <Fight
          key={round}
          build={build}
          suit={suit}
          bench={bench}
          setup={setup}
          onAgain={() => start(setup)}
          onChange={() => setChoosing(true)}
          onLeave={onLeave}
        />
      )}
      {choosing && <HordeDialog setup={setup} onStart={start} onClose={onLeave} />}
    </section>
  );
}

function HordeDialog({ setup, onStart, onClose }: { setup: HordeSetup; onStart(setup: HordeSetup): void; onClose(): void }) {
  const [draft, setDraft] = useState(setup);
  const total = ENEMY_KINDS.reduce((sum, kind) => sum + draft[kind], 0);
  return (
    <Dialog title="Fight a horde" onClose={onClose}>
      <div class="row presets" role="group" aria-label="Ready-made hordes">
        {HORDES.map((h) => (
          <button
            key={h.name}
            type="button"
            aria-pressed={ENEMY_KINDS.every((kind) => h.setup[kind] === draft[kind])}
            onClick={() => setDraft({ ...h.setup, toughness: draft.toughness })}
          >
            {h.name}
          </button>
        ))}
      </div>
      {ENEMY_KINDS.map((kind) => (
        <label key={kind} class="slider">
          <span>
            {ENEMIES[kind].name} <output>{draft[kind]}</output>
          </span>
          <small>{ENEMIES[kind].hint}</small>
          <input
            type="range"
            aria-label={ENEMIES[kind].name}
            min={0}
            max={HORDE_LIMITS[kind]}
            value={draft[kind]}
            onInput={(e) => setDraft({ ...draft, [kind]: Number(e.currentTarget.value) })}
          />
        </label>
      ))}
      <label class="slider">
        <span>
          Toughness <output>{Math.round(draft.toughness * 100)}%</output>
        </span>
        <small>Raises their health, not their damage</small>
        <input
          type="range"
          aria-label="Toughness"
          {...TOUGHNESS}
          value={draft.toughness}
          onInput={(e) => setDraft({ ...draft, toughness: Number(e.currentTarget.value) })}
        />
      </label>
      <div class="dialog-action">
        <button type="button" class="primary" disabled={total === 0} onClick={() => onStart(draft)}>
          {total === 0 ? 'Add some enemies first' : `Fight ${total}`}
        </button>
      </div>
    </Dialog>
  );
}

interface Hud {
  health: number;
  left: number;
  gun: GunReading;
}

interface FightProps extends HordeScreenProps {
  setup: HordeSetup;
  onAgain(): void;
  onChange(): void;
}

function Fight({ build, suit, bench, setup, onAgain, onChange, onLeave }: FightProps) {
  const arena = useRef<HTMLDivElement>(null);
  const [fight] = useState(() => new HordeFight(build, MODULES, suit, projectileLimit, setup, Math.random() * 2 ** 32));
  const [hud, setHud] = useState<Hud>({ health: PLAYER_HEALTH, left: fight.total, gun: NO_READING });
  const [hasPlayed, setHasPlayed] = useState(false);
  const [problem, setProblem] = useState('');
  const [over, setOver] = useState(false);

  useEffect(() => {
    const parent = arena.current!;
    let timer = 0;
    const stop = runArena(parent, {
      open: async () => (await import('../render/horde-view.ts')).HordeView.create(parent, fight, setup),
      step: (commands, view) => {
        if (usedControls(commands)) setHasPlayed(true);
        view.record(fight.step(commands));
        if (fight.outcome !== 'fighting' && !timer) timer = window.setTimeout(() => setOver(true), RESULT_DELAY);
      },
      report: () => {
        setHud({ health: fight.health, left: fight.left, gun: readGun(fight.gun, suit) });
        parent.dataset.player = `${Math.round(fight.player.x)},${Math.round(fight.player.y)}`;
      },
      fail: () => setProblem('This browser could not start the fight. It needs WebGL.'),
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, []);

  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && onLeave();
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, []);

  return (
    <>
      <div class="range-arena" ref={arena} data-testid="arena" />
      <div class="range-top">
        <button type="button" aria-label="Back to builder" onClick={onLeave}>
          Back<span class="roomy-only"> to builder</span>
        </button>
        {!over && (
          <button type="button" aria-label="Change horde" onClick={onChange}>
            Change
          </button>
        )}
        <div class="range-damage">
          <strong data-testid="left">{hud.left}</strong> left
        </div>
        <Gauge label="Health" value={hud.health / PLAYER_HEALTH} bad={hud.health <= PLAYER_HEALTH * 0.35} />
        <GunGauges reading={hud.gun} />
      </div>
      {(problem || !hasPlayed) && !over && (
        <p class="range-help" role="status">
          {problem || CONTROLS_HELP}
        </p>
      )}
      {over && <Result fight={fight} bench={bench} onAgain={onAgain} onChange={onChange} />}
    </>
  );
}

interface ResultProps {
  fight: HordeFight;
  bench: BenchResult | null;
  onAgain(): void;
  onChange(): void;
}

/** Shows where the gun's damage went, as a hint at what to rebuild. */
function Result({ fight, bench, onAgain, onChange }: ResultProps) {
  // Not the button: letting go of Space, held to fire, would press it.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  const { damageFired, burnFired } = fight.gun.totals;
  const fired = damageFired + burnFired;
  const missed = Math.max(0, fired - fight.damageDealt - fight.overkill - fight.stoppedByArmour);
  const share = (amount: number) => `${fired === 0 ? 0 : Math.round((amount / fired) * 100)}%`;
  const promised = bench ? Math.round(bench.damagePerSecond + bench.burnPerSecond) : 0;
  const won = fight.outcome === 'won';
  return (
    <section class="fight-result" aria-label="Result" ref={panel} tabIndex={-1}>
      <h2>{won ? 'Horde cleared' : 'You were overwhelmed'}</h2>
      <dl aria-label="The fight">
        <dt>Time</dt>
        <dd>{fight.seconds.toFixed(1)} s</dd>
        <dt>Defeated</dt>
        <dd>
          {fight.kills} of {fight.total}
        </dd>
        {won && (
          <>
            <dt>Health left</dt>
            <dd>{Math.round((fight.health / PLAYER_HEALTH) * 100)}%</dd>
          </>
        )}
        <dt>Damage per second</dt>
        <dd>
          {Math.round(fight.damageDealt / Math.max(1, fight.seconds))} <small>(bench test {promised})</small>
        </dd>
      </dl>
      <div>
        <h3>Where your damage went</h3>
        <dl aria-label="Where your damage went">
          <dt>Hurt an enemy</dt>
          <dd>{share(fight.damageDealt)}</dd>
          <dt>Missed</dt>
          <dd>{share(missed)}</dd>
          <dt>More than needed to kill</dt>
          <dd>{share(fight.overkill)}</dd>
          <dt>Stopped by armour</dt>
          <dd>{share(fight.stoppedByArmour)}</dd>
        </dl>
      </div>
      <div class="row">
        <button type="button" class="primary" onClick={onAgain}>
          Fight again
        </button>
        <button type="button" onClick={onChange}>
          Change horde
        </button>
      </div>
    </section>
  );
}
