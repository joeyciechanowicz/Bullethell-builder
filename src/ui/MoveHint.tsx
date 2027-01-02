import { Icon } from './Icon.tsx';

const usesTouch = matchMedia('(pointer: coarse)').matches;

/** Shows how to move, until you do. On an expedition it also says what the arrows at the edge point to. */
export function MoveHint({ arrows = false }: { arrows?: boolean }) {
  return (
    <div class="move-hint">
      {usesTouch ? (
        <span class="thumb" role="img" aria-label="Hold and push to move">
          <i />
        </span>
      ) : (
        <span class="keys" role="img" aria-label="Move with WASD">
          {['W', 'A', 'S', 'D'].map((key) => <kbd key={key}>{key}</kbd>)}
        </span>
      )}
      {arrows && (
        <span class="legend">
          <span class="to-exit">
            <Icon name="exit" /> Exit
          </span>
          <span class="to-crate">
            <Icon name="exit" /> Crate
          </span>
        </span>
      )}
    </div>
  );
}
