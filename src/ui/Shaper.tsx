import { useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';
import { type Loot, resetTerms, traitCost } from '../sim/collection.ts';
import { LEGENDARIES, MODULES, type ModuleId } from '../sim/content/modules.ts';
import { TRAIT_COSTS, TRAIT_IDS, traitName, TRAITS } from '../sim/content/traits.ts';
import type { Trait } from '../sim/pipeline/types.ts';
import { countTraits, traitText } from './grades.tsx';
import { Amount, Cores, Icon, Pips } from './Icon.tsx';
import { HoldButton } from './HoldButton.tsx';
import { Moment, type MomentProps } from './Moment.tsx';
import { ModulePicture } from './Palette.tsx';

/** How long to hold, in seconds. */
const HOLD = 1.1;

interface ShaperProps {
  /** The legendaries you can upgrade. */
  have: readonly ModuleId[];
  traits: Loot['traits'];
  /** What you can pay with, or null in the lab, where it is all free. */
  purse: Pick<Loot, 'cores' | 'scrap'> | null;
  /** The one to show first. */
  first: ModuleId | null;
  onAdd(module: ModuleId, trait: Trait): void;
  onReset(module: ModuleId): void;
}

/** Where cores upgrade legendaries, one choice at a time. */
export function Shaper({ have, traits, purse, first, onAdd, onReset }: ShaperProps) {
  const list = LEGENDARIES.filter((id) => have.includes(id));
  const [picked, setPicked] = useState(first && list.includes(first) ? first : list[0]);
  if (!picked) {
    return (
      <p class="chips">
        <Icon name="boss" /> Dropped by bosses
      </p>
    );
  }
  return (
    <>
      {list.length > 1 && (
        <div class="shaper-list" role="group" aria-label="Which legendary">
          {list.map((id) => (
            <button key={id} type="button" aria-label={traitName(MODULES[id], traits[id] ?? [])} aria-pressed={id === picked} onClick={() => setPicked(id)}>
              <ModulePicture module={id} fit={38} />
            </button>
          ))}
        </div>
      )}
      <Shape
        key={picked}
        module={picked}
        traits={traits[picked] ?? []}
        purse={purse}
        onAdd={(trait) => onAdd(picked, trait)}
        onReset={() => onReset(picked)}
      />
    </>
  );
}

interface ShapeProps extends Pick<ShaperProps, 'purse'> {
  module: ModuleId;
  traits: readonly Trait[];
  onAdd(trait: Trait): void;
  onReset(): void;
}

function Shape({ module, traits, purse, onAdd, onReset }: ShapeProps) {
  const [choice, setChoice] = useState<Trait | null>(null);
  const [charging, setCharging] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [moment, setMoment] = useState<MomentProps | null>(null);
  const def = MODULES[module];
  const cost = traitCost(traits);
  const terms = resetTerms(traits);
  return (
    <>
      {moment && <Moment {...moment} onDone={() => setMoment(null)} />}
      <div class="shaper-top">
        <h3 class="tier-legendary" data-testid="shaped-name">{traitName(def, traits)}</h3>
        <span class="chips">
          <Pips full={traits.length} of={TRAIT_COSTS.length} />
          {purse && <Cores value={purse.cores} testid="cores" />}
        </span>
      </div>
      <p class="shaper-about">{def.description}</p>
      {resetting ? (
        <div class="shaper-reset">
          <p>Remove all upgrades?</p>
          {purse && (
            <p class="chips">
              <Amount icon="scrap" value={`−${terms.scrap.toLocaleString('en')}`} label="scrap" class={purse.scrap < terms.scrap ? 'short' : ''} />
              <Amount icon="core" value={`+${terms.cores} of ${terms.spent}`} label="cores" />
            </p>
          )}
          <button
            type="button"
            disabled={purse !== null && purse.scrap < terms.scrap}
            onClick={() => {
              setResetting(false);
              onReset();
            }}
          >
            Reset
          </button>
          <button type="button" onClick={() => setResetting(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <>
          <div class="shaper-choices" role="group" aria-label="Upgrades">
            {TRAIT_IDS.map((trait) => {
              const times = countTraits(traits, trait);
              const row = (shown: number) => (
                <>
                  <span>
                    {TRAITS[trait].name} {times > 0 && <b class="tier-legendary">×{times}</b>}
                    <small>{traitText(module, trait, shown)}</small>
                  </span>
                  <i>{TRAITS[trait].syllable}</i>
                </>
              );
              // Once there is nothing left to choose, only what it adds up to matters.
              if (cost === null) return times > 0 && <div key={trait}>{row(times)}</div>;
              return (
                <button
                  key={trait}
                  type="button"
                  class={`tile of-legendary ${charging && choice === trait ? 'is-charging' : ''}`}
                  style={{ '--hold': `${HOLD}s` }}
                  aria-pressed={choice === trait}
                  onClick={() => setChoice(trait)}
                >
                  {row(1)}
                </button>
              );
            })}
          </div>
          {traits.length > 0 && (
            <button type="button" onClick={() => setResetting(true)}>
              Reset
            </button>
          )}
          {cost !== null && (
            <div class="dialog-action">
              <HoldButton
                disabled={choice === null || (purse !== null && purse.cores < cost)}
                seconds={HOLD}
                onCharge={setCharging}
                onDone={() => {
                  sound.play('legendary');
                  setMoment({ module, tier: 'legendary', title: traitName(def, [...traits, choice!]), text: traitText(module, choice!, countTraits(traits, choice!) + 1) });
                  onAdd(choice!);
                  setChoice(null);
                }}
              >
                {choice ? traitName(def, [...traits, choice]) : 'Pick one'}
                {purse && <Cores value={cost} class={purse.cores < cost ? 'short' : ''} />}
              </HoldButton>
            </div>
          )}
        </>
      )}
    </>
  );
}
