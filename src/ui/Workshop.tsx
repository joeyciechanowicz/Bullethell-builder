import { useState } from 'preact/hooks';
import { canTake, gradeIn, type Loot, nextStep, owned, type Step, upgrade } from '../sim/collection.ts';
import { FOUND_FROM } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { gainText, Grade } from './grades.tsx';
import { ModulePicture } from './Palette.tsx';

interface WorkshopProps {
  loot: Loot;
  /** The module to show first, or null for whatever is ready. */
  first: ModuleId | null;
  onLoot(loot: Loot): void;
}

/** Where duplicates and scrap raise your modules. */
export function Workshop({ loot, first, onLoot }: WorkshopProps) {
  // Settled on opening, so nothing moves away from under a finger.
  const [order] = useState(() => {
    const rank = (id: ModuleId) => {
      const step = nextStep(loot, id);
      return id === first ? 2 : step && canTake(loot, step) ? 1 : 0;
    };
    return FOUND_FROM.flat().filter((id) => owned(loot, id)).sort((a, b) => rank(b) - rank(a));
  });
  return (
    <>
      <p class="quiet">Duplicates you bring home fill a module's bar. A full bar and some scrap add a star, to every copy you place.</p>
      <p>
        <b data-testid="scrap">{loot.scrap}</b> scrap
      </p>
      <ul class="workshop-list" aria-label="Your modules">
        {order.map((id) => (
          <Row key={id} module={id} loot={loot} onUpgrade={() => onLoot(upgrade(loot, id))} />
        ))}
      </ul>
    </>
  );
}

function Row({ module, loot, onUpgrade }: { module: ModuleId; loot: Loot; onUpgrade(): void }) {
  const { name } = MODULES[module];
  const step = nextStep(loot, module);
  const grade = gradeIn(loot, module);
  return (
    <li>
      <span class="picture">
        <ModulePicture module={module} />
      </span>
      <span>
        {name}
        <small>
          <Grade grade={grade} />
        </small>
      </span>
      {step && (
        <button type="button" class="primary" aria-label={`Upgrade ${name}`} disabled={!canTake(loot, step)} onClick={onUpgrade}>
          Upgrade
          <small>{step.scrap} scrap</small>
        </button>
      )}
      {step && <progress aria-label={`Duplicates for ${name}`} value={step.progress} max={1} />}
      <small class="status">{step ? status(loot, module, step) : `As good as it gets: ${gainText(module, grade)}`}</small>
    </li>
  );
}

function status(loot: Loot, module: ModuleId, step: Step): string {
  if (step.short.length > 0) return `Needs ${step.short.map(({ tier, count }) => `${count} more ${tier}`).join(', or ')}`;
  if (loot.scrap < step.scrap) return `Needs ${step.scrap - loot.scrap} more scrap`;
  return `Ready: ${gainText(module, step.to)} than new`;
}
