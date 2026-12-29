import type { TargetedPointerEvent } from 'preact';
import { MODULES, type ModuleId, worksIn } from '../sim/content/modules.ts';
import { placeShape } from '../sim/pipeline/grid.ts';
import type { GridKind } from '../sim/pipeline/types.ts';
import { CELL, ModuleShape } from './module-art.tsx';

const GROUPS: { name: string; modules: ModuleId[] }[] = [
  { name: 'Hits', modules: ['collector', 'absorber', 'delay-coil', 'reflector'] },
  { name: 'Feed', modules: ['feeder'] },
  { name: 'Charge', modules: ['generator', 'accelerator', 'compressor', 'igniter'] },
  { name: 'Barrels', modules: ['scatter-muzzle', 'long-barrel'] },
  { name: 'Cooling', modules: ['radiator', 'coolant-pump'] },
  { name: 'Conduits', modules: ['conduit', 'conduit-right', 'conduit-left'] },
  { name: 'Routing', modules: ['splitter', 'merger', 'gate'] },
];

interface PaletteProps {
  kind: GridKind;
  armed: ModuleId | null;
  /** A placed module is being dragged, so dropping it here removes it. */
  removing: boolean;
  onPress(module: ModuleId, event: TargetedPointerEvent<HTMLElement>): void;
  onKeyboardAdd(module: ModuleId): void;
}

export function Palette({ kind, armed, removing, onPress, onKeyboardAdd }: PaletteProps) {
  const groups = GROUPS.map(({ name, modules }) => ({ name, modules: modules.filter((id) => worksIn(id, kind)) }));
  return (
    <nav class="palette" aria-label="Modules">
      {groups.filter((g) => g.modules.length > 0).map((group) => (
        <section key={group.name}>
          <h2>{group.name}</h2>
          {group.modules.map((id) => {
            const def = MODULES[id];
            return (
              <button
                key={id}
                type="button"
                class="palette-item"
                aria-pressed={armed === id}
                title={def.description}
                onPointerDown={(e) => onPress(id, e)}
                // Pointer presses are handled above; a click without one is the keyboard.
                onClick={(e) => e.detail === 0 && onKeyboardAdd(id)}
              >
                <ModulePicture module={id} />
                <span>
                  {def.name}
                  <small>
                    <span>Weight {def.weight}</span>
                    {def.idlePower > 0 && <span>Power {def.idlePower}</span>}
                  </small>
                </span>
              </button>
            );
          })}
        </section>
      ))}
      {removing && <p class="palette-remove">Drop here to remove</p>}
    </nav>
  );
}

export function ModulePicture({ module, cellSize = 13 }: { module: ModuleId; cellSize?: number }) {
  const shape = placeShape(MODULES[module], { x: 0, y: 0, rotation: 0 });
  const width = Math.max(...shape.cells.map((c) => c.x)) + 1;
  const height = Math.max(...shape.cells.map((c) => c.y)) + 1;
  return (
    <svg
      class="module-picture"
      width={width * cellSize}
      height={height * cellSize}
      viewBox={`0 0 ${width * CELL} ${height * CELL}`}
      aria-hidden="true"
    >
      <ModuleShape module={module} shape={shape} rotation={0} />
    </svg>
  );
}
