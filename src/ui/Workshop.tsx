import { useEffect, useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';
import { canTake, gradeIn, hunt, type Loot, nextStep, owned, roadAhead, type Step, upgrade } from '../sim/collection.ts';
import { LOOT_MODULES } from '../sim/content/levels.ts';
import { gradeOf, tierOf, TIERS } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { gainText, Grade, Learns, TIER_NAMES } from './grades.tsx';
import { Icon, Scrap } from './Icon.tsx';
import { HoldButton } from './HoldButton.tsx';
import { Moment, type MomentProps } from './Moment.tsx';
import { ModulePicture } from './Palette.tsx';
import { Tile } from './Tile.tsx';

/** How long to hold for a star, and for a whole new tier. */
const HOLD = { star: 0.6, tier: 1.1 };

/** Damage a second of the gun you wear, or the % of hits your shield stops. */
export interface Preview {
  icon: 'damage' | 'shield';
  value: number;
}

interface WorkshopProps {
  loot: Loot;
  /** The module to show first, or null for whatever is ready. */
  first: ModuleId | null;
  /** What you wear would do with a module at this grade, and null if you don't wear it. Takes a moment to work out. */
  preview(module: ModuleId, grade: number): Preview | null;
  onLoot(loot: Loot): void;
}

/** Where duplicates and scrap raise your modules. */
export function Workshop({ loot, first, preview, onLoot }: WorkshopProps) {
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
    if (tier !== tierOf(gradeIn(loot, module))) {
      const learned = MODULES[module].breakthroughs?.[TIERS.indexOf(tier) - 1];
      setMoment({ module, tier, title: learned?.name ?? `${TIER_NAMES[tier]}!`, text: `${TIER_NAMES[tier]} ${MODULES[module].name.toLowerCase()}: ${learned?.text ?? gainText(module, grade)}` });
    }
    onLoot(after);
  };
  return (
    <>
      {moment && <Moment {...moment} onDone={() => setMoment(null)} />}
      <p class="chips">
        <Scrap value={loot.scrap} testid="scrap" />
      </p>
      <ul class="workshop-list" aria-label="Your modules">
        {order.map((id) => (
          <Row
            key={id}
            module={id}
            loot={loot}
            raised={raised === id}
            asked={asked === id}
            preview={preview}
            onHunt={() => onLoot(hunt(loot, loot.hunted === id ? null : id))}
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
  preview: WorkshopProps['preview'];
  onHunt(): void;
  onAsk(): void;
  /** Called as a hold starts. */
  onCharge(): void;
  onUpgrade(): void;
}

function Row({ module, loot, raised, asked, preview, onHunt, onAsk, onCharge, onUpgrade }: RowProps) {
  const [charging, setCharging] = useState(false);
  const { name, description, breakthroughs = [] } = MODULES[module];
  const step = nextStep(loot, module);
  const grade = gradeIn(loot, module);
  const road = roadAhead(loot, module);
  const hunted = loot.hunted === module;
  const ready = step !== null && canTake(loot, step);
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
        <HoldButton label={`Upgrade ${name}`} disabled={!ready} seconds={seconds} onCharge={(on) => (setCharging(on), on && onCharge())} onDone={onUpgrade}>
          {newTier ? TIER_NAMES[tierOf(step.to)] : '+1★'}
          <small>
            <Scrap value={step.scrap} class={loot.scrap < step.scrap ? 'short' : ''} />
          </small>
        </HoldButton>
      )}
      {asked && (
        <>
          <p>{description}</p>
          {breakthroughs.map((breakthrough, i) => (
            <Learns key={breakthrough.name} tier={TIERS[i + 1]} breakthrough={breakthrough} reached={TIERS.indexOf(tier) > i} />
          ))}
        </>
      )}
      {step && <progress aria-label={`Duplicates for ${name}`} value={step.progress} max={1} />}
      <small class="status">
        {step ? status(module, grade, step) : `Max: ${gainText(module, grade)}`}
        {hunted && !asked && (
          <span class="hunted" role="img" aria-label="Hunting">
            <Icon name="crate" />
          </span>
        )}
      </small>
      {road && !asked && (
        <small class="status">
          <b class={`tier-${road.tier}`}>
            {TIER_NAMES[road.tier]}: {road.breakthrough.name}
          </b>
          {grade + 1 < gradeOf(road.tier) && road.progress > 0 && ` ${Math.floor(road.progress * 100)}%`}
        </small>
      )}
      {(ready || asked) && step && <Gains preview={preview} module={module} grades={asked && road && gradeOf(road.tier) > step.to ? [grade, step.to, gradeOf(road.tier)] : [grade, step.to]} />}
      {asked && step && (
        <button type="button" class="hunt" aria-pressed={hunted} onClick={onHunt}>
          <Icon name="crate" /> {hunted ? 'Hunting in every crate' : 'Hunt in every crate'}
        </button>
      )}
    </Tile>
  );
}

/** What it does for the gun or shield you wear, worked out once the rest is on screen. */
function Gains({ preview, module, grades }: Pick<WorkshopProps, 'preview'> & { module: ModuleId; grades: number[] }) {
  const [values, setValues] = useState<(Preview | null)[]>([]);
  useEffect(() => {
    const timer = setTimeout(() => setValues(grades.map((grade) => preview(module, grade))), 50);
    return () => clearTimeout(timer);
  }, [preview, grades.join()]);
  const [now, next, later] = values;
  if (!now || !next) return null;
  const gun = now.icon === 'damage';
  const unit = gun ? '/s' : '%';
  const tier = TIER_NAMES[tierOf(grades.at(-1)!)];
  return (
    <small class="status gains">
      <span role="img" aria-label={`${now.value} to ${next.value}${gun ? ' damage/s' : '% blocked'}${later ? `, ${later.value} at ${tier}` : ''}`}>
        <Icon name={now.icon} /> {now.value} → <b>{next.value}</b>
        {unit}
        {later && (
          <>
            {' · '}
            {tier} <b>{later.value}</b>
            {unit}
          </>
        )}
      </span>
    </small>
  );
}

/** The duplicates still missing, or else what the upgrade would change. */
function status(module: ModuleId, grade: number, step: Step): string {
  if (step.short.length > 0) return `Needs ${step.short.map(({ tier, count }) => `${count} ${tier}`).join(' or ')}`;
  return gainText(module, grade, step.to);
}
