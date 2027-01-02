import { useEffect, useRef, useState } from 'preact/hooks';
import { runArena } from '../app/run-arena.ts';
import { BattleSounds } from '../audio/battle-sounds.ts';
import { sound } from '../audio/player.ts';
import type { BenchResult } from '../sim/bench.ts';
import type { Loadout } from '../sim/combat/arena.ts';
import { HordeFight } from '../sim/combat/horde-fight.ts';
import {
  ENEMIES,
  HORDE_KINDS,
  HORDE_LIMITS,
  type HordeSetup,
  HORDES,
  PLAYER_HEALTH,
  TOUGHNESS,
} from '../sim/content/enemies.ts';
import { MODULES } from '../sim/content/modules.ts';
import type { Suit } from '../sim/pipeline/types.ts';
import { MoveHint } from './MoveHint.tsx';
import { coveredBy, Gauge, GunGauges, type GunReading, NO_READING, projectileLimit, readGun } from './arena-hud.tsx';
import { Dialog } from './Dialogs.tsx';
import { loadHorde, saveHorde } from '../storage/saves.ts';

/** Lets the last moment of a fight play out before the result covers it. */
const RESULT_DELAY = 900;

interface HordeScreenProps {
  loadout: Loadout;
  suit: Suit;
  bench: BenchResult | null;
  onLeave(): void;
}

export function HordeScreen({ loadout, suit, bench, onLeave }: HordeScreenProps) {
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
          loadout={loadout}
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
  const total = HORDE_KINDS.reduce((sum, kind) => sum + draft[kind], 0);
  return (
    <Dialog title="Fight a horde" onClose={onClose}>
      <div class="row presets" role="group" aria-label="Ready-made hordes">
        {HORDES.map((h) => (
          <button
            key={h.name}
            type="button"
            aria-pressed={HORDE_KINDS.every((kind) => h.setup[kind] === draft[kind])}
            onClick={() => setDraft({ ...h.setup, toughness: draft.toughness })}
          >
            {h.name}
          </button>
        ))}
      </div>
      {HORDE_KINDS.map((kind) => (
        <label key={kind} class="slider">
          <span>
            {ENEMIES[kind].name} <output>{draft[kind]}</output>
          </span>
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
          Enemy health <output>{Math.round(draft.toughness * 100)}%</output>
        </span>
        <input
          type="range"
          aria-label="Enemy health"
          {...TOUGHNESS}
          value={draft.toughness}
          onInput={(e) => setDraft({ ...draft, toughness: Number(e.currentTarget.value) })}
        />
      </label>
      <div class="dialog-action">
        <button type="button" class="primary" disabled={total === 0} onClick={() => onStart(draft)}>
          Fight {total}
        </button>
      </div>
    </Dialog>
  );
}

interface Hud {
  health: number;
  left: number;
  /** How much more the shield could catch, from 0 to 1. */
  room: number;
  gun: GunReading;
}

interface FightProps extends HordeScreenProps {
  setup: HordeSetup;
  onAgain(): void;
  onChange(): void;
}

function Fight({ loadout, suit, bench, setup, onAgain, onChange, onLeave }: FightProps) {
  const arena = useRef<HTMLDivElement>(null);
  const gauges = useRef<HTMLDivElement>(null);
  const [fight] = useState(() => new HordeFight(loadout, MODULES, suit, projectileLimit, setup, Math.random() * 2 ** 32));
  const [hud, setHud] = useState<Hud>({ health: PLAYER_HEALTH, left: fight.total, room: 1, gun: NO_READING });
  const hasShield = (loadout.shield?.placements.length ?? 0) > 0;
  const [hasMoved, setHasMoved] = useState(false);
  const [problem, setProblem] = useState('');
  const [over, setOver] = useState(false);

  useEffect(() => {
    const parent = arena.current!;
    let timer = 0;
    const sounds = new BattleSounds(fight, (name, options) => sound.play(name, options));
    const stop = runArena(parent, {
      open: async () => (await import('../render/horde-view.ts')).HordeView.create(parent, fight, setup),
      step: (commands, view) => {
        if (commands.moveX || commands.moveY) setHasMoved(true);
        const result = fight.step(commands);
        view.record(result);
        sounds.hear(result);
        if (fight.outcome !== 'fighting' && !timer) timer = window.setTimeout(() => setOver(true), RESULT_DELAY);
      },
      report: (view) => {
        // One last frame can come after the screen has closed.
        if (!gauges.current) return;
        view.covered = coveredBy(gauges.current);
        setHud({ health: fight.health, left: fight.left, room: fight.shield.pipeline.room, gun: readGun(fight.gun, suit) });
        parent.dataset.player = `${Math.round(fight.player.x)},${Math.round(fight.player.y)}`;
      },
      fail: () => setProblem('Needs WebGL'),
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
      <div class="range-top" ref={gauges}>
        <button type="button" aria-label="Back to builder" onClick={onLeave}>
          Back
        </button>
        {!over && (
          <button type="button" aria-label="Change horde" onClick={onChange}>
            Change
          </button>
        )}
        <div class="range-damage">
          <strong data-testid="left">{hud.left}</strong> left
        </div>
        <div class="gauges">
          <Gauge icon="health" label="Health" value={hud.health / PLAYER_HEALTH} bad={hud.health <= PLAYER_HEALTH * 0.35} />
          {hasShield && <Gauge icon="shield" label="Shield" value={hud.room} bad={hud.room < 0.2} />}
          <GunGauges reading={hud.gun} />
        </div>
      </div>
      {problem ? <p class="range-help" role="status">{problem}</p> : !hasMoved && !over && <MoveHint />}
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
  // Focused so it is read out, and its buttons come next.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  const { fired, shield } = fight;
  const missed = Math.max(0, fired - fight.damageDealt - fight.overkill - fight.stoppedByArmour);
  const promised = bench ? Math.round(bench.damagePerSecond + bench.burnPerSecond) : 0;
  const won = fight.outcome === 'won';
  return (
    <section class="fight-result" aria-label="Result" ref={panel} tabIndex={-1}>
      <h2>{won ? 'Cleared' : 'You died'}</h2>
      <dl aria-label="The fight">
        <dt>Time</dt>
        <dd>{fight.seconds.toFixed(1)} s</dd>
        <dt>Kills</dt>
        <dd>
          {fight.kills} of {fight.total}
        </dd>
        {won && (
          <>
            <dt>Health</dt>
            <dd>{Math.round((fight.health / PLAYER_HEALTH) * 100)}%</dd>
          </>
        )}
        {shield.incoming > 0 && shield.pipeline.totals.caught > 0 && (
          <>
            <dt>Blocked</dt>
            <dd>{Math.round(shield.blocked * 100)}%</dd>
          </>
        )}
        <dt>Damage/s</dt>
        <dd>
          {Math.round(fight.damageDealt / Math.max(1, fight.seconds))} <small>of {promised}</small>
        </dd>
      </dl>
      <Split
        label="Damage"
        parts={[
          ['Hit', fight.damageDealt, 'var(--good)'],
          ['Missed', missed, 'var(--line)'],
          ['Overkill', fight.overkill, 'var(--accent)'],
          ['Armour', fight.stoppedByArmour, 'var(--bad)'],
        ]}
      />
      <div class="row">
        <button type="button" class="primary" onClick={onAgain}>
          Again
        </button>
        <button type="button" onClick={onChange}>
          Change
        </button>
      </div>
    </section>
  );
}

/** One bar, cut up by what became of the whole, with a key below. */
function Split({ label, parts }: { label: string; parts: [name: string, amount: number, color: string][] }) {
  const total = parts.reduce((sum, [, amount]) => sum + amount, 0) || 1;
  return (
    <div class="split" role="group" aria-label={label}>
      <div>
        {parts.map(([name, amount, color]) => <i key={name} style={{ flexGrow: amount / total, background: color }} />)}
      </div>
      {parts.map(([name, amount, color]) => (
        <span key={name} style={{ '--color': color }}>
          {name} <b>{Math.round((amount / total) * 100)}%</b>
        </span>
      ))}
    </div>
  );
}
