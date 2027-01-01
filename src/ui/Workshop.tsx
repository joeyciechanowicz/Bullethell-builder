import { useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';
import { canTake, gradeIn, type Loot, nextStep, owned, type Step, upgrade } from '../sim/collection.ts';
import { LOOT_MODULES } from '../sim/content/levels.ts';
import { tierOf } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { gainText, Grade, TIER_NAMES } from './grades.tsx';
import { HoldButton } from './HoldButton.tsx';
import { Moment, type MomentProps } from './Moment.tsx';
import { ModulePicture } from './Palette.tsx';
import { Tile } from './Tile.tsx';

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
  /** The last one raised, until the next hold starts. */
  const [raised, setRaised] = useState<ModuleId | null>(null);
  /** The one you want to know more about. */
  const [asked, setAsked] = useState<ModuleId | null>(null);
  const raise = (module: ModuleId) => {
    const after = upgrade(loot, module);
    const grade = gradeIn(after, module);
    const tier = tierOf(grade);
    sound.play(tier === tierOf(gradeIn(loot, module)) ? 'star' : tier);
    setRaised(module);
    if (tier !== tierOf(gradeIn(loot, module))) setMoment({ module, tier, title: `${TIER_NAMES[tier]}!`, text: `${MODULES[module].name}: ${gainText(module, grade)}` });
    onLoot(after);
  };
  return (
    <>
      {moment && <Moment {...moment} onDone={() => setMoment(null)} />}
      <p class="quiet">Duplicates you bring home fill a module's bar. A full bar and some scrap add a star. Tap a module to see what it does.</p>
      <p>
        <b data-testid="scrap">{loot.scrap}</b> scrap
      </p>
      <ul class="workshop-list" aria-label="Your modules">
        {order.map((id) => (
          <Row
            key={id}
            module={id}
            loot={loot}
            raised={raised === id}
            asked={asked === id}
            onAsk={() => setAsked(asked === id ? null : id)}
            onCharge={() => setRaised(null)}
            onUpgrade={() => raise(id)}
          />
        ))}
      </ul>
    </>
  );
}

interface RowProps {
  module: ModuleId;
  loot: Loot;
  raised: boolean;
  /** Whether to say what it does. */
  asked: boolean;
  onAsk(): void;
  /** Called as a hold starts. */
  onCharge(): void;
  onUpgrade(): void;
}

function Row({ module, loot, raised, asked, onAsk, onCharge, onUpgrade }: RowProps) {
  const [charging, setCharging] = useState(false);
  const { name, description } = MODULES[module];
  const step = nextStep(loot, module);
  const grade = gradeIn(loot, module);
  const tier = tierOf(grade);
  const newTier = step !== null && tierOf(step.to) !== tier;
  const seconds = newTier ? HOLD.tier : HOLD.star;
  return (
    // While held, it glows in the colour it is about to become.
    <Tile look={`of-${charging ? tierOf(step!.to) : tier}`} charging={charging} raised={raised} seconds={seconds}>
      <button type="button" class="about" aria-expanded={asked} onClick={onAsk}>
        <ModulePicture module={module} fit={44} />
        <span>
          {name}
          <small>
            <Grade grade={grade} />
          </small>
        </span>
      </button>
      {step && (
        <HoldButton label={`Upgrade ${name}`} disabled={!canTake(loot, step)} seconds={seconds} onCharge={(on) => (setCharging(on), on && onCharge())} onDone={onUpgrade}>
          {newTier ? `To ${tierOf(step.to)}` : 'Upgrade'}
          <small>{step.scrap} scrap</small>
        </HoldButton>
      )}
      {asked && <p>{description}</p>}
      {step && <progress aria-label={`Duplicates for ${name}`} value={step.progress} max={1} />}
      <small class="status">{step ? status(loot, module, step) : `As good as it gets: ${gainText(module, grade)}`}</small>
    </Tile>
  );
}

function status(loot: Loot, module: ModuleId, step: Step): string {
  if (step.short.length > 0) return `Needs ${step.short.map(({ tier, count }) => `${count} more ${tier}`).join(', or ')}`;
  if (loot.scrap < step.scrap) return `Needs ${step.scrap - loot.scrap} more scrap`;
  return `Ready: ${gainText(module, step.to)} than new`;
}
