import type { ComponentChildren } from 'preact';

/** Where sparks leave a tile, in percent across and down, and which way they fly. */
const SPARKS = [
  ...[3, 18, 34, 50, 66, 82, 97].flatMap((x) => [{ x, y: 0, turn: -90 + (x - 50) * 0.9 }, { x, y: 100, turn: 90 - (x - 50) * 0.9 }]),
  ...[30, 70].flatMap((y) => [{ x: 0, y, turn: 180 - (y - 50) * 0.5 }, { x: 100, y, turn: (y - 50) * 0.5 }]),
];

interface TileProps {
  /** Classes, such as for its colour. */
  look?: string;
  /** Its button is being held. */
  charging: boolean;
  /** The last one upgraded. Set it back when another hold starts, so it can go off again. */
  raised: boolean;
  /** How long to hold. */
  seconds: number;
  children: ComponentChildren;
}

/** A row with something to upgrade. All of it charges up while you hold its button, and all of it goes off. */
export function Tile({ look = '', charging, raised, seconds, children }: TileProps) {
  return (
    <li class={`tile ${look} ${charging ? 'is-charging' : ''} ${raised ? 'is-raised' : ''}`} style={{ '--hold': `${seconds}s` }}>
      {children}
      {raised && (
        <span class="tile-burst" aria-hidden="true">
          {SPARKS.map(({ x, y, turn }, i) => (
            <i key={i} style={{ left: `${x}%`, top: `${y}%`, '--turn': `${turn}deg`, '--far': i % 3 ? 1 : 0.6 }} />
          ))}
        </span>
      )}
    </li>
  );
}
