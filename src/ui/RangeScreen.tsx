import { useEffect, useRef, useState } from 'preact/hooks';
import { runArena } from '../app/run-arena.ts';
import { BattleSounds } from '../audio/battle-sounds.ts';
import { sound } from '../audio/player.ts';
import type { BenchResult } from '../sim/bench.ts';
import { FiringRange } from '../sim/combat/firing-range.ts';
import type { Loadout } from '../sim/combat/arena.ts';
import { MODULES } from '../sim/content/modules.ts';
import type { Suit } from '../sim/pipeline/types.ts';
import { MoveHint } from './MoveHint.tsx';
import { GunGauges, type GunReading, NO_READING, projectileLimit, readGun } from './arena-hud.tsx';

interface RangeScreenProps {
  loadout: Loadout;
  suit: Suit;
  bench: BenchResult | null;
  onLeave(): void;
  onFight(): void;
}

export function RangeScreen({ loadout, suit, bench, onLeave, onFight }: RangeScreenProps) {
  const arena = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const [hud, setHud] = useState<{ damagePerSecond: number; gun: GunReading }>({ damagePerSecond: 0, gun: NO_READING });
  const [hasMoved, setHasMoved] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    const parent = arena.current!;
    const range = new FiringRange(loadout, MODULES, suit, projectileLimit);
    const sounds = new BattleSounds(range, (name, options) => sound.play(name, options));
    return runArena(parent, {
      // Graphics load only when needed, so the builder itself opens quickly.
      open: async () => (await import('../render/range-view.ts')).RangeView.create(parent, range),
      step: (commands, view) => {
        if (commands.moveX || commands.moveY) setHasMoved(true);
        const result = range.step(commands);
        view.record(result);
        sounds.hear(result);
      },
      report: () => {
        setHud({ damagePerSecond: range.damagePerSecond, gun: readGun(range.gun, suit) });
        const wait = range.forecast.next;
        parent.dataset.charge = wait ? (wait.elapsedTicks / wait.totalTicks).toFixed(2) : '';
        parent.dataset.player = `${Math.round(range.player.x)},${Math.round(range.player.y)}`;
      },
      fail: () => setProblem('Needs WebGL'),
    });
  }, [round]);

  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && onLeave();
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, []);

  const expected = bench ? bench.damagePerSecond + bench.burnPerSecond : 0;
  return (
    <section class="range" aria-label="Firing range">
      <div class="range-arena" ref={arena} data-testid="arena" />
      <div class="range-top">
        <button type="button" aria-label="Back to builder" onClick={onLeave}>
          Back
        </button>
        <button type="button" onClick={() => setRound(round + 1)}>
          Reset
        </button>
        <button type="button" aria-label="Fight a horde" onClick={onFight}>
          Fight
        </button>
        <div class="range-damage">
          <strong data-testid="range-dps">{Math.round(hud.damagePerSecond)}</strong> damage/s
          <small>of {Math.round(expected)}</small>
        </div>
        <div class="gauges">
          <GunGauges reading={hud.gun} />
        </div>
      </div>
      {problem ? <p class="range-help" role="status">{problem}</p> : !hasMoved && <MoveHint />}
    </section>
  );
}
