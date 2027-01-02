import { useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';
import { canImprove, improveSuit, type Loot, suitPrice } from '../sim/collection.ts';
import { gridAt, SUIT_PARTS, suitAt, type SuitLevels, type SuitPart } from '../sim/content/suit-parts.ts';
import { sizeText } from './Dialogs.tsx';
import type { IconName } from '../icons.ts';
import { Cores, Icon, Scrap } from './Icon.tsx';
import { HoldButton } from './HoldButton.tsx';
import { GRID_NAMES } from './kinds.ts';
import { Tile } from './Tile.tsx';

/** How long to hold, in seconds. */
const HOLD = 0.6;

const NAMES: Readonly<Record<SuitPart, string>> = {
  weight: 'Weight limit',
  power: 'Power limit',
  battery: 'Battery',
  ...GRID_NAMES,
};

const ICON: Readonly<Record<SuitPart, IconName>> = { weight: 'weight', power: 'power', battery: 'battery', gun: 'damage', shield: 'shield' };

function valueOf(part: SuitPart, levels: SuitLevels): string {
  const suit = suitAt(levels);
  switch (part) {
    case 'weight':
      return `${suit.weightCap}`;
    case 'power':
      return `${suit.idlePowerCap}`;
    case 'battery':
      return `${suit.batteryCapacity}, +${suit.recharge}/s`;
    default:
      return sizeText(gridAt(levels, part));
  }
}

/** Where scrap and cores buy a better suit, one part at a time. */
export function SuitShop({ loot, onBuy }: { loot: Loot; onBuy(part: SuitPart, loot: Loot): void }) {
  /** The last one bought, until the next hold starts. */
  const [bought, setBought] = useState<SuitPart | null>(null);
  const [charging, setCharging] = useState<SuitPart | null>(null);
  return (
    <>
      <p class="chips">
        <Scrap value={loot.scrap} testid="scrap" />
        <Cores value={loot.cores} testid="cores" />
      </p>
      <ul class="workshop-list suit-list" aria-label="Your suit">
        {SUIT_PARTS.map((part) => {
          const price = suitPrice(loot, part);
          const next = { ...loot.suit, [part]: loot.suit[part] + 1 };
          return (
            <Tile key={part} charging={charging === part} raised={bought === part} seconds={HOLD}>
              <Icon name={ICON[part]} />
              <span>
                {NAMES[part]}
                <small>
                  {valueOf(part, loot.suit)}
                  {price && <> → <b>{valueOf(part, next)}</b></>}
                </small>
              </span>
              {price ? (
                <HoldButton
                  label={`Upgrade ${NAMES[part]}`}
                  disabled={!canImprove(loot, part)}
                  seconds={HOLD}
                  onCharge={(on) => {
                    setCharging(on ? part : null);
                    if (on) setBought(null);
                  }}
                  onDone={() => {
                    sound.play('star');
                    setBought(part);
                    onBuy(part, improveSuit(loot, part));
                  }}
                >
                  <Scrap value={price.scrap} class={loot.scrap < price.scrap ? 'short' : ''} />
                  {price.cores > 0 && <Cores value={price.cores} class={loot.cores < price.cores ? 'short' : ''} />}
                </HoldButton>
              ) : (
                <small>Max</small>
              )}
            </Tile>
          );
        })}
      </ul>
    </>
  );
}
