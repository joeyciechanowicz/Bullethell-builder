import { useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';
import { canTake, gradeIn, type Loot, nextStep, owned, type Step, upgrade } from '../sim/collection.ts';
import { LOOT_MODULES } from '../sim/content/levels.ts';
import { tierOf } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { gainText, Grade, TIER_NAMES } from './grades.tsx';
import { HoldButton } from './HoldButton.tsx';
import { Burst, Moment, type MomentProps } from './Moment.tsx';
import { ModulePicture } from './Palette.tsx';

/** How long to hold for a star, and for a whole new tier. */
const HOLD = { star: 0.6, tier: 1.1 };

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
    return LOOT_MODULES.filter((id) => owned(loot, id)).sort((a, b) => rank(b) - rank(a));
  });
  const [moment, setMoment] = useState<MomentProps | null>(null);
  /** The last one raised, and how many that makes, so each sets off sparks of its own. */
  const [raised, setRaised] = useState<{ module: ModuleId; count: number } | null>(null);
  const raise = (module: ModuleId) => {
    const after = upgrade(loot, module);
    const grade = gradeIn(after, module);
    const tier = tierOf(grade);
    sound.play(tier === tierOf(gradeIn(loot, module)) ? 'star' : tier);
    setRaised({ module, count: (raised?.count ?? 0) + 1 });
    if (tier !== tierOf(gradeIn(loot, module))) setMoment({ module, tier, title: `${TIER_NAMES[tier]}!`, text: `${MODULES[module].name}: ${gainText(module, grade)}` });
    onLoot(after);
  };
  return (
    <>
      {moment && <Moment {...moment} onDone={() => setMoment(null)} />}
      <p class="quiet">Duplicates you bring home fill a module's bar. A full bar and some scrap add a star, to every copy you place.</p>
      <p>
        <b data-testid="scrap">{loot.scrap}</b> scrap
      </p>
      <ul class="workshop-list" aria-label="Your modules">
        {order.map((id) => (
          <Row key={id} module={id} loot={loot} raised={raised?.module === id ? raised.count : 0} onUpgrade={() => raise(id)} />
        ))}
      </ul>
    </>
  );
}

interface RowProps {
  module: ModuleId;
  loot: Loot;
  /** Not 0 if this was the last one raised, and different every time. */
  raised: number;
  onUpgrade(): void;
}

function Row({ module, loot, raised, onUpgrade }: RowProps) {
  const [charging, setCharging] = useState(false);
  const { name } = MODULES[module];
  const step = nextStep(loot, module);
  const grade = gradeIn(loot, module);
  const tier = tierOf(grade);
  const newTier = step !== null && tierOf(step.to) !== tier;
  const seconds = newTier ? HOLD.tier : HOLD.star;
  return (
    // While held, it glows in the colour it is about to become.
    <li class={`of-${charging ? tierOf(step!.to) : tier} ${charging ? 'is-charging' : ''} ${raised ? 'is-raised' : ''}`} style={{ '--hold': `${seconds}s` }}>
      <span class="picture">
        {raised > 0 && <Burst key={raised} />}
        <ModulePicture module={module} fit={44} />
      </span>
      <span>
        {name}
        <small>
          <Grade grade={grade} />
        </small>
      </span>
      {step && (
        <HoldButton label={`Upgrade ${name}`} disabled={!canTake(loot, step)} seconds={seconds} onCharge={setCharging} onDone={onUpgrade}>
          {newTier ? `To ${tierOf(step.to)}` : 'Upgrade'}
          <small>{step.scrap} scrap</small>
        </HoldButton>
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
