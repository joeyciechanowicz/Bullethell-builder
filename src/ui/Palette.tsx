import type { TargetedPointerEvent } from 'preact';
import { useState } from 'preact/hooks';
import { MODULES, type ModuleId, worksIn } from '../sim/content/modules.ts';
import { graded } from '../sim/pipeline/graded.ts';
import { placeShape } from '../sim/pipeline/grid.ts';
import type { GridKind } from '../sim/pipeline/types.ts';
import { CELL, ModuleShape } from './module-art.tsx';
import { usePress } from './Tool.tsx';

/** On a phone held upright one group shows at a time, with room for 10 modules. */
const GROUPS: { name: string; modules: ModuleId[] }[] = [
  { name: 'Hits', modules: ['collector', 'deflector', 'absorber', 'reflector', 'pulse-emitter'] },
  { name: 'Charge', modules: ['feeder', 'heavy-feeder', 'heat-feeder', 'generator', 'accelerator', 'furnace-accelerator', 'resonator'] },
  { name: 'Effects', modules: ['igniter', 'warhead', 'chiller'] },
  { name: 'Barrels', modules: ['scatter-muzzle', 'long-barrel', 'rail-barrel', 'nova-ring', 'mine-layer'] },
  { name: 'Heat', modules: ['radiator', 'coolant-pump', 'heat-pipe', 'heat-sink', 'heat-engine'] },
  {
    name: 'Routing',
    modules: [
      'conduit', 'conduit-right', 'conduit-left', 'splitter', 'merger',
      'gate', 'crossover', 'overflow-valve', 'compressor', 'delay-coil',
    ],
  },
];

/** Upgraded modules weigh odd amounts, and there is little room here. */
const tenths = (value: number) => Math.round(value * 10) / 10;

interface PaletteProps {
  kind: GridKind;
  /** Modules never owned are left out. */
  owned(module: ModuleId): boolean;
  /** Copies still to place, or Infinity. */
  left(module: ModuleId): number;
  /** How upgraded the next copy is. */
  nextGrade(module: ModuleId): number;
  armed: ModuleId | null;
  /** A placed module is being dragged, so dropping it here removes it. */
  removing: boolean;
  onPress(module: ModuleId, event: TargetedPointerEvent<HTMLElement>): void;
  onKeyboardAdd(module: ModuleId): void;
}

export function Palette({ kind, owned, left, nextGrade, armed, removing, onPress, onKeyboardAdd }: PaletteProps) {
  const groups = GROUPS.map(({ name, modules }) => ({ name, modules: modules.filter((id) => worksIn(id, kind) && owned(id)) })).filter(
    (g) => g.modules.length > 0,
  );
  /** Remembered for each grid, as they have different groups. */
  const [picked, setPicked] = useState<Partial<Record<GridKind, string>>>({});
  const open = groups.find(({ name }) => name === picked[kind])?.name ?? groups[0].name;
  return (
    <nav class="palette" aria-label="Modules">
      <div class="groups" role="group" aria-label="Kind of module">
        {groups.map(({ name }) => (
          <GroupButton key={name} name={name} open={name === open} onOpen={() => setPicked({ ...picked, [kind]: name })} />
        ))}
      </div>
      {groups.map((group) => (
        <section key={group.name} class={group.name === open ? 'is-open' : ''}>
          <h2>{group.name}</h2>
          {group.modules.map((id) => {
            const def = graded(MODULES[id], nextGrade(id));
            const count = left(id);
            return (
              <button
                key={id}
                type="button"
                class={`palette-item ${count <= 0 ? 'is-spent' : ''}`}
                aria-pressed={armed === id}
                title={def.description}
                onPointerDown={(e) => onPress(id, e)}
                // Pointer presses are handled above; a click without one is the keyboard.
                onClick={(e) => e.detail === 0 && onKeyboardAdd(id)}
              >
                <ModulePicture module={id} />
                <span>
                  {def.name}
                  {count < Infinity && (
                    <b class={`left ${count > 99 ? 'is-many' : ''}`} title="Left to place">
                      <span class="unseen">, </span>
                      {Math.max(0, Math.min(999, count))}
                      <span class="unseen"> left</span>
                    </b>
                  )}
                  <small>
                    <span>Weight {tenths(def.weight)}</span>
                    {def.idlePower > 0 && <span>Power {tenths(def.idlePower)}</span>}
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

function GroupButton({ name, open, onOpen }: { name: string; open: boolean; onOpen(): void }) {
  return (
    <button type="button" aria-pressed={open} {...usePress(onOpen)}>
      {name}
    </button>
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
