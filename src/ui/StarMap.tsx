import { useEffect, useRef, useState } from 'preact/hooks';
import { gradeIn, hasBeaten, isOpen, type Loot, openThreat, owned, type Place } from '../sim/collection.ts';
import { BOSSES } from '../sim/content/bosses.ts';
import { type ClusterId, CLUSTERS, harshness, levelBefore, type LevelId, LEVELS, modulesIn, THREAT } from '../sim/content/levels.ts';
import { legendariesFrom, tierOf } from '../sim/content/loot.ts';
import { MODULES } from '../sim/content/modules.ts';
import { createRandom } from '../sim/random.ts';
import { STORY } from '../story.ts';
import { Dialog } from './Dialogs.tsx';
import { gradeName } from './grades.tsx';
import { Amount, Icon } from './Icon.tsx';
import { AilmentIcon, LevelEmblem, levelSigns } from './LevelEmblem.tsx';
import { breakable, ModulePicture } from './Palette.tsx';

/** Where the three levels of a cluster are, in percent of the map. */
const PLACES: readonly [x: number, y: number][] = [[17, 66], [50, 42], [83, 66]];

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
  /** What to show first. */
  first: Place;
  /** `rehearse` starts at the boss, for practice. */
  onStart(place: Place, rehearse: boolean): void;
  onClose(): void;
}

/** Where you choose a level: one cluster at a time, with what is known about the chosen level below. */
export function StarMap({ loot, practice, blocked, first, onStart, onClose }: StarMapProps) {
  const [level, setLevel] = useState(first.level);
  /** The Threat chosen for each cluster, or else the highest. */
  const [threats, setThreats] = useState<Partial<Record<ClusterId, number>>>({ [LEVELS[first.level].cluster]: first.threat });
  const [rehearse, setRehearse] = useState(false);
  const pages = useRef<HTMLDivElement>(null);
  const settling = useRef(0);
  const shown = clusterOf(level);
  const at = (id: LevelId): Place => {
    const { cluster } = LEVELS[id];
    return { level: id, threat: threats[cluster] ?? (practice ? 1 : openThreat(loot, cluster)) };
  };
  const { threat } = at(level);
  const highest = practice ? Infinity : openThreat(loot, LEVELS[level].cluster);
  const open = (id: LevelId) => practice || isOpen(loot, at(id));
  const beaten = (id: LevelId) => !practice && hasBeaten(loot, at(id));

  const choose = (id: LevelId) => {
    setLevel(id);
    setRehearse(false);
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
      const page = Math.round(scrollLeft / clientWidth);
      if (page !== shown && CLUSTERS[page]) visit(page);
    }, SETTLED);
  };

  return (
    <Dialog title="Star map" onClose={onClose}>
      <div class="star-map">
        <div class="sky">
          <div class="clusters" ref={pages} onScroll={swiped}>
            {CLUSTERS.map(({ id, levels }, i) => {
              return (
                <div key={id} class="cluster" role="group" aria-label={STORY.clusters[id]}>
                  <svg aria-hidden="true">
                    {sky(i).map(({ x, y, size, alpha }, n) => <circle key={n} cx={`${x}%`} cy={`${y}%`} r={size} opacity={alpha} />)}
                    {PLACES.slice(1).map(([x, y], n) => (
                      <line key={n} class={open(levels[n + 1]) ? 'open' : ''} x1={`${PLACES[n][0]}%`} y1={`${PLACES[n][1]}%`} x2={`${x}%`} y2={`${y}%`} />
                    ))}
                  </svg>
                  {levels.map((id, n) => (
                    <button
                      key={id}
                      type="button"
                      class={`node ${beaten(id) ? 'done' : open(id) ? 'open' : 'locked'}`}
                      style={{ left: `${PLACES[n][0]}%`, top: `${PLACES[n][1]}%` }}
                      aria-pressed={id === level}
                      aria-label={`${STORY.levels[id].name}${beaten(id) ? ', beaten' : open(id) ? '' : ', locked'}`}
                      onClick={() => choose(id)}
                    >
                      <i aria-hidden="true">
                        <LevelEmblem level={id} />
                        {beaten(id) && <b>✓</b>}
                      </i>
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
          <header>
            <h3>{STORY.levels[level].name}</h3>
            {highest > 1 && (
              <div class="threat" role="group" aria-label="Threat">
                <button type="button" aria-label="Less Threat" disabled={threat === 1} onClick={() => setThreats({ ...threats, [LEVELS[level].cluster]: threat - 1 })}>
                  −
                </button>
                <output>Threat {threat}</output>
                <button type="button" aria-label="More Threat" disabled={threat >= highest} onClick={() => setThreats({ ...threats, [LEVELS[level].cluster]: threat + 1 })}>
                  +
                </button>
              </div>
            )}
          </header>
          {open(level) ? <Facts loot={loot} practice={practice} place={at(level)} rehearse={rehearse} onRehearse={setRehearse} /> : <Locked level={level} />}
          <div class="dialog-action">
            {blocked && (
              <p class="bad" role="alert">
                {blocked}
              </p>
            )}
            <button type="button" class="primary" disabled={blocked !== '' || !open(level)} onClick={() => onStart(at(level), rehearse)}>
              Set out
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** Short, however high it goes. */
const times = (value: number) => value.toLocaleString('en', { maximumSignificantDigits: value < 100 ? 2 : 3, notation: value < 10_000 ? 'standard' : 'compact' });

function Locked({ level }: { level: LevelId }) {
  const before = levelBefore(level)!;
  return (
    <section aria-label="The level">
      <p class="chips">
        <span>
          <Icon name="lock" /> Beat {STORY.levels[before].name}
        </span>
      </p>
    </section>
  );
}

interface FactsProps {
  loot: Loot;
  practice: boolean;
  place: Place;
  rehearse: boolean;
  onRehearse(rehearse: boolean): void;
}

function Facts({ loot, practice, place: { level, threat }, rehearse, onRehearse }: FactsProps) {
  const { before } = STORY.levels[level];
  const { boss } = LEVELS[level];
  const { overload } = BOSSES[boss];
  const prize = !practice && legendariesFrom(boss, loot.legendaries, threat).length > 0;
  return (
    <section aria-label="The level">
      {before && <p class="story">{before}</p>}
      <ul class="drops" aria-label="Found here">
        {modulesIn(level).map((id) => {
          const grade = gradeIn(loot, id);
          return (
            <li key={id}>
              <ModulePicture module={id} fit={32} />
              <span>{breakable(MODULES[id].name)}</span>
              {!practice && (owned(loot, id) ? <b class={`tier-${tierOf(grade)}`}> {gradeName(grade).replace('Common ', '')}</b> : <b class="new"> New</b>)}
            </li>
          );
        })}
      </ul>
      <p class="chips boss-chips">
        <span>
          <Icon name="boss" /> {STORY.bosses[boss]}
        </span>
        {overload && <Amount icon="time" value={`${overload} s`} label="until it overloads" />}
        {prize && (
          <span class="tier-legendary">
            <Icon name="legendary" /> Legendary
          </span>
        )}
        {levelSigns(level).map(({ icon, text, ailment }) => (
          <span key={icon}>
            <Icon name={icon} /> {text}
            {ailment && <AilmentIcon ailment={ailment} />}
          </span>
        ))}
      </p>
      {threat > 1 && (
        <p class="chips threat-chips">
          <Amount icon="health" value={`×${times(THREAT.health ** (threat - 1))}`} label="enemy health" />
          <Amount icon="damage" value={`×${times(harshness(threat))}`} label="enemy damage" />
          <Amount icon="scrap" value={`×${times(1 + THREAT.scrap * (threat - 1))}`} label="scrap" />
        </p>
      )}
      {practice && (
        <div class="row" role="group" aria-label="Start">
          <button type="button" aria-pressed={!rehearse} onClick={() => onRehearse(false)}>
            Full run
          </button>
          <button type="button" aria-pressed={rehearse} onClick={() => onRehearse(true)}>
            Boss only
          </button>
        </div>
      )}
    </section>
  );
}
