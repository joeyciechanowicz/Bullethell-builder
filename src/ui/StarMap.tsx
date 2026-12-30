import { useEffect, useRef, useState } from 'preact/hooks';
import { gradeIn, isOpen, type Loot, owned } from '../sim/collection.ts';
import { BOSSES, type BossKind } from '../sim/content/bosses.ts';
import { CLUSTERS, LEVEL_IDS, type LevelId, LEVELS, modulesIn } from '../sim/content/levels.ts';
import { legendariesFrom, tierOf } from '../sim/content/loot.ts';
import { MODULES } from '../sim/content/modules.ts';
import { createRandom } from '../sim/random.ts';
import { STORY } from '../story.ts';
import { Dialog } from './Dialogs.tsx';
import { gradeName } from './grades.tsx';

/** Where the levels of a cluster are, in percent of the map, by how many there are. */
const PLACES: Readonly<Record<number, readonly [x: number, y: number][]>> = {
  1: [[50, 56]],
  3: [[17, 66], [50, 42], [83, 66]],
};

/** Always the same sky for the same cluster. */
function sky(seed: number): { x: number; y: number; size: number; alpha: number }[] {
  const random = createRandom(seed + 11);
  return Array.from({ length: 46 }, () => ({ x: random() * 100, y: random() * 100, size: 0.5 + random() * 1.3, alpha: 0.25 + random() * 0.6 }));
}

/** Milliseconds of stillness after which a swipe has settled. */
const SETTLED = 90;

const clusterOf = (level: LevelId) => CLUSTERS.findIndex(({ levels }) => levels.includes(level));

interface StarMapProps {
  loot: Loot;
  practice: boolean;
  /** Why you can't set out like this, or nothing. */
  blocked: string;
  /** The level to show first. */
  first: LevelId;
  /** `straightTo` is the boss to start at, for practice. */
  onStart(level: LevelId, straightTo: BossKind | null): void;
  onClose(): void;
}

/** Where you choose a level: one cluster at a time, with what is known about the chosen level below. */
export function StarMap({ loot, practice, blocked, first, onStart, onClose }: StarMapProps) {
  const [level, setLevel] = useState(first);
  const [boss, setBoss] = useState<BossKind | null>(null);
  const pages = useRef<HTMLDivElement>(null);
  const settling = useRef(0);
  const shown = clusterOf(level);
  const open = (id: LevelId) => practice || isOpen(loot, id);
  const beaten = (id: LevelId) => !practice && loot.beaten.includes(id);

  const choose = (id: LevelId) => {
    setLevel(id);
    setBoss(null);
  };
  /** The furthest you can go there. */
  const visit = (cluster: number) => {
    const { levels } = CLUSTERS[cluster];
    choose(levels.find((id) => open(id) && !beaten(id)) ?? levels[0]);
  };

  // The map follows the choice, and the choice follows a swipe.
  useEffect(() => {
    const { scrollLeft, clientWidth } = pages.current!;
    if (Math.round(scrollLeft / clientWidth) !== shown) pages.current!.scrollTo({ left: shown * clientWidth });
  }, [shown]);
  useEffect(() => () => clearTimeout(settling.current), []);
  const swiped = () => {
    clearTimeout(settling.current);
    settling.current = window.setTimeout(() => {
      if (!pages.current) return;
      const { scrollLeft, clientWidth } = pages.current;
      const at = Math.round(scrollLeft / clientWidth);
      if (at !== shown && CLUSTERS[at]) visit(at);
    }, SETTLED);
  };

  return (
    <Dialog title="Star map" onClose={onClose}>
      <div class="star-map">
        <div class="sky">
          <div class="clusters" ref={pages} onScroll={swiped}>
            {CLUSTERS.map(({ id, levels }, i) => {
              const places = PLACES[levels.length];
              return (
                <div key={id} class="cluster" role="group" aria-label={STORY.clusters[id]}>
                  <svg aria-hidden="true">
                    {sky(i).map(({ x, y, size, alpha }, n) => <circle key={n} cx={`${x}%`} cy={`${y}%`} r={size} opacity={alpha} />)}
                    {places.slice(1).map(([x, y], n) => (
                      <line key={n} class={open(levels[n + 1]) ? 'open' : ''} x1={`${places[n][0]}%`} y1={`${places[n][1]}%`} x2={`${x}%`} y2={`${y}%`} />
                    ))}
                  </svg>
                  {levels.map((id, n) => (
                    <button
                      key={id}
                      type="button"
                      class={`node ${beaten(id) ? 'done' : open(id) ? 'open' : 'locked'}`}
                      style={{ left: `${places[n][0]}%`, top: `${places[n][1]}%` }}
                      aria-pressed={id === level}
                      aria-label={`${STORY.levels[id].name}${beaten(id) ? ', beaten' : open(id) ? '' : ', locked'}`}
                      onClick={() => choose(id)}
                    >
                      <i aria-hidden="true">{beaten(id) ? '✓' : open(id) ? LEVEL_IDS.indexOf(id) + 1 : ''}</i>
                      <span>{STORY.levels[id].name}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
          <div class="cluster-name">
            <button type="button" aria-label="Previous cluster" disabled={shown === 0} onClick={() => visit(shown - 1)}>
              ‹
            </button>
            <h3>{STORY.clusters[CLUSTERS[shown].id]}</h3>
            <button type="button" aria-label="Next cluster" disabled={shown === CLUSTERS.length - 1} onClick={() => visit(shown + 1)}>
              ›
            </button>
          </div>
        </div>
        <div class="level-facts">
          {open(level) ? <Facts loot={loot} practice={practice} level={level} boss={boss} onBoss={setBoss} /> : <Locked level={level} />}
          <div class="dialog-action">
            {blocked && (
              <p class="bad" role="alert">
                {blocked}
              </p>
            )}
            <button type="button" class="primary" disabled={blocked !== '' || !open(level)} onClick={() => onStart(level, boss)}>
              Set out
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function Locked({ level }: { level: LevelId }) {
  const before = LEVEL_IDS[LEVEL_IDS.indexOf(level) - 1];
  return (
    <section aria-label="The level">
      <h3>{STORY.levels[level].name}</h3>
      <p class="quiet">Beat {STORY.levels[before].name} and get home to open this level.</p>
    </section>
  );
}

interface FactsProps {
  loot: Loot;
  practice: boolean;
  level: LevelId;
  boss: BossKind | null;
  onBoss(boss: BossKind | null): void;
}

function Facts({ loot, practice, level, boss, onBoss }: FactsProps) {
  const { name, before } = STORY.levels[level];
  const { hint, bosses } = LEVELS[level];
  const waiting = boss ?? (bosses.includes(loot.boss) ? loot.boss : bosses[0]);
  const prize = !practice && legendariesFrom(waiting, loot.legendaries).length > 0;
  return (
    <section aria-label="The level">
      <h3>{name}</h3>
      <p class="story">{!practice && loot.beaten.length === 0 && level === LEVEL_IDS[0] ? `${STORY.opening} ${before}` : before}</p>
      <ul class="found-list" aria-label="Found here">
        {modulesIn(level).map((id) => {
          const grade = gradeIn(loot, id);
          return (
            <li key={id}>
              {MODULES[id].name}
              {!practice && (owned(loot, id) ? <b class={`tier-${tierOf(grade)}`}> {gradeName(grade).replace('Common ', '')}</b> : <b class="new"> New</b>)}
            </li>
          );
        })}
      </ul>
      <p>{hint}.</p>
      <p class="waiting">
        <b>{STORY.bosses[waiting]}</b> waits at the end. {BOSSES[waiting].hint}.
        {prize && (loot.legendaries.length === 0 ? ' Your first win leaves a legendary module.' : ' It may leave a legendary module.')}
      </p>
      {practice && (
        <label class="wanted">
          <span>Start</span>
          <select value={boss ?? ''} onChange={(e) => onBoss((e.currentTarget.value || null) as BossKind | null)}>
            <option value="">At the beginning</option>
            {bosses.map((kind) => (
              <option key={kind} value={kind}>
                At {STORY.bosses[kind]}, with boosts
              </option>
            ))}
          </select>
          <small>A practice run, so nothing you find is kept</small>
        </label>
      )}
    </section>
  );
}
