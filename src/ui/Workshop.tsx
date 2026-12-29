import { useState } from 'preact/hooks';
import { breakDown, canTake, copies, type Loot, nextStep, owned, type Step, upgrade, worstSpare } from '../sim/collection.ts';
import { FOUND_FROM, SCRAP_VALUE, starsOf, tierOf } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { gainText, Grade, gradeName, TIER_NAMES } from './grades.tsx';
import { ModulePicture } from './Palette.tsx';

interface WorkshopProps {
  loot: Loot;
  /** Copies in your gun and shield. */
  placed(module: ModuleId): number;
  /** The module to open with, or null for the list. */
  first: ModuleId | null;
  onLoot(loot: Loot): void;
}

const count = (grades: readonly number[]) => {
  const stacks = new Map<number, number>();
  for (const grade of grades) stacks.set(grade, (stacks.get(grade) ?? 0) + 1);
  return [...stacks];
};

/** Where spare copies and scrap go into making the rest better. */
export function Workshop({ loot, placed, first, onLoot }: WorkshopProps) {
  const [module, setModule] = useState(first);
  if (module) return <Bench key={module} module={module} loot={loot} placed={placed(module)} onLoot={onLoot} onBack={() => setModule(null)} />;

  const ready = (id: ModuleId) =>
    count(copies(loot, id)).some(([grade]) => {
      const step = nextStep(loot, id, grade, placed(id));
      return step && canTake(loot, step);
    });
  const mine = FOUND_FROM.flat().filter((id) => owned(loot, id) > 0).map((id) => ({ id, ready: ready(id) }));
  mine.sort((a, b) => Number(b.ready) - Number(a.ready));
  return (
    <>
      <p class="quiet">Three spare copies and some scrap make a module better.</p>
      <Scrap loot={loot} />
      <ul class="workshop-list" aria-label="Your modules">
        {mine.map(({ id, ready }) => {
          const spare = Math.max(0, owned(loot, id) - placed(id));
          return (
            <li key={id}>
              <button type="button" onClick={() => setModule(id)}>
                <span class="picture">
                  <ModulePicture module={id} />
                </span>
                <span>
                  {MODULES[id].name}
                  <small>
                    <Grade grade={copies(loot, id)[0]} />
                  </small>
                </span>
                <span class="side">
                  {ready && <b>Ready</b>}
                  <small>{spare} spare</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Scrap({ loot }: { loot: Loot }) {
  return (
    <p>
      <b data-testid="scrap">{loot.scrap}</b> scrap
    </p>
  );
}

interface BenchProps {
  module: ModuleId;
  loot: Loot;
  placed: number;
  onLoot(loot: Loot): void;
  onBack(): void;
}

function Bench({ module, loot, placed, onLoot, onBack }: BenchProps) {
  const grades = copies(loot, module);
  return (
    <section class="workbench" aria-label={MODULES[module].name}>
      <header>
        <button type="button" onClick={onBack}>
          All modules
        </button>
        <h3>{MODULES[module].name}</h3>
      </header>
      <Scrap loot={loot} />
      <ul aria-label="Your copies">
        {count(grades).map(([grade, held]) => {
          const step = nextStep(loot, module, grade, placed);
          // Your best copies are the ones you wear.
          const worn = Math.max(0, Math.min(held, placed - grades.indexOf(grade)));
          return (
            <li key={grade}>
              <p>
                <Grade grade={grade} /> × {held}
                {worn > 0 && <small>, {worn === held ? 'in use' : `${worn} in use`}</small>}
              </p>
              <small>{grade === 0 ? 'New' : `${sentence(gainText(module, grade))} than new`}</small>
              {step ? (
                <>
                  <button
                    type="button"
                    class="primary"
                    aria-label={`Upgrade ${gradeName(grade)}`}
                    disabled={!canTake(loot, step)}
                    onClick={() => onLoot(upgrade(loot, module, grade, placed))}
                  >
                    {tierOf(step.to) === tierOf(grade) ? 'Add a star' : `Make it ${tierOf(step.to)}`}
                  </button>
                  <small>
                    {canTake(loot, step) ? `For ${gainText(module, step.to)}, uses ${uses(step)}` : lacks(loot, step, grade, grades)}
                  </small>
                </>
              ) : (
                <small>This is as good as it gets</small>
              )}
            </li>
          );
        })}
      </ul>
      <BreakDown key={grades.length} grade={worstSpare(loot, module, placed)} onBreak={() => onLoot(breakDown(loot, module, placed))} />
    </section>
  );
}

const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);

const uses = (step: Step) =>
  `${count(step.uses).map(([grade, n]) => `${n} spare ${gradeName(grade)}`).join(', ')} and ${step.scrap} scrap`;

function lacks(loot: Loot, step: Step, grade: number, grades: readonly number[]): string {
  const tier = tierOf(grade);
  if (step.missing > 0) {
    const better = grades.some((g) => g > grade && tierOf(g) === tier);
    return `Needs ${step.missing} more ${tier} ${step.missing === 1 ? 'copy' : 'copies'}${better ? `, of ${starsOf(grade)}★ or less` : ''}`;
  }
  if (step.inUse > 0) return `Needs 3 spares. Take ${step.inUse} off your gun or shield first`;
  return `Needs ${step.scrap} scrap, and you have ${loot.scrap}`;
}

function BreakDown({ grade, onBreak }: { grade: number | null; onBreak(): void }) {
  const [asking, setAsking] = useState(false);
  if (grade === null) return null;
  // New commons turn up all the time. Anything else is worth a second thought.
  const sure = asking || grade === 0;
  return (
    <button type="button" onClick={() => (sure ? onBreak() : setAsking(true))}>
      {asking ? `Really break down your ${TIER_NAMES[tierOf(grade)].toLowerCase()}?` : `Break down a ${gradeName(grade)} for ${SCRAP_VALUE[tierOf(grade)]} scrap`}
    </button>
  );
}
