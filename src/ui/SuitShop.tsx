import { useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';
import { canImprove, improveSuit, type Loot, suitPrice } from '../sim/collection.ts';
import { gridAt, SUIT_PARTS, suitAt, type SuitLevels, type SuitPart } from '../sim/content/suit-parts.ts';
import { sizeText } from './Dialogs.tsx';
import { coresText, scrapText } from './grades.tsx';
import { HoldButton } from './HoldButton.tsx';
import { Tile } from './Tile.tsx';

/** How long to hold, in seconds. */
const HOLD = 0.6;

const NAMES: Readonly<Record<SuitPart, string>> = {
  weight: 'Weight limit',
  power: 'Power limit',
  battery: 'Battery',
  gun: 'Gun grid',
  shield: 'Shield grid',
};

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
      <p>
        <b data-testid="scrap">{loot.scrap.toLocaleString('en')}</b> scrap, <b data-testid="cores">{loot.cores}</b> {loot.cores === 1 ? 'core' : 'cores'}
      </p>
      <ul class="workshop-list suit-list" aria-label="Your suit">
        {SUIT_PARTS.map((part) => {
          const price = suitPrice(loot, part);
          const next = { ...loot.suit, [part]: loot.suit[part] + 1 };
          return (
            <Tile key={part} charging={charging === part} raised={bought === part} seconds={HOLD}>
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
                  {scrapText(price.scrap)}
                  {price.cores > 0 && <small>{coresText(price.cores)}</small>}
                </HoldButton>
              ) : (
                <small>As good as it gets</small>
              )}
            </Tile>
          );
        })}
      </ul>
    </>
  );
}
