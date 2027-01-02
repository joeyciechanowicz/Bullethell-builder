import type { TargetedPointerEvent } from 'preact';
import { useState } from 'preact/hooks';
import { starsOf, tierOf } from '../sim/content/loot.ts';
import { isLegendary, LEGENDARIES, MODULES, type ModuleId, worksIn } from '../sim/content/modules.ts';
import { moduleDef, placeShape } from '../sim/pipeline/grid.ts';
import type { GridKind, Trait } from '../sim/pipeline/types.ts';
import { gradeName, TIER_NAMES } from './grades.tsx';
import { Amount } from './Icon.tsx';
import { CELL, ModuleShape } from './module-art.tsx';
import { usePress } from './Tool.tsx';

/** On a phone held upright one group shows at a time, with room for 10 modules. */
const GROUPS: { name: string; short?: string; modules: readonly ModuleId[] }[] = [
  { name: 'Hits', modules: ['collector', 'deflector', 'absorber', 'reflector', 'pulse-emitter'] },
  { name: 'Charge', modules: ['feeder', 'heavy-feeder', 'heat-feeder', 'generator', 'accelerator', 'furnace-accelerator', 'resonator'] },
  { name: 'Effects', modules: ['igniter', 'chiller', 'warhead', 'arc-coil', 'overclocker', 'amplifier', 'twin-mount', 'drill', 'servo-legs', 'plating', 'medkit'] },
  { name: 'Mixes', modules: ['wildfire', 'brittle', 'plasma', 'napalm', 'storm', 'shatter', 'superconductor', 'thermal-shock'] },
  { name: 'Barrels', modules: ['scatter-muzzle', 'long-barrel', 'rail-barrel', 'nova-ring', 'mine-layer'] },
  { name: 'Heat', modules: ['radiator', 'coolant-pump', 'heat-pipe', 'heat-sink', 'heat-engine'] },
  {
    name: 'Routing',
    modules: [
      'conduit', 'conduit-right', 'conduit-left', 'splitter', 'merger',
      'gate', 'crossover', 'overflow-valve', 'compressor', 'delay-coil',
    ],
  },
  { name: 'Legendary', short: '★', modules: LEGENDARIES },
];

/** Upgraded modules weigh odd amounts, and there is little room here. */
const tenths = (value: number) => Math.round(value * 10) / 10;

interface PaletteProps {
  kind: GridKind;
  /** Modules never owned are left out. */
  owned(module: ModuleId): boolean;
  /** How upgraded a module is, or null if it never can be. */
  gradeOf(module: ModuleId): number | null;
  /** The upgrades chosen for a legendary. */
  traitsOf(module: ModuleId): readonly Trait[] | undefined;
  /** Whether every one there is has been placed already. */
  usedUp(module: ModuleId): boolean;
  armed: ModuleId | null;
  /** A placed module is being dragged, so dropping it here removes it. */
  removing: boolean;
  onPress(module: ModuleId, event: TargetedPointerEvent<HTMLElement>): void;
  onKeyboardAdd(module: ModuleId): void;
}

export function Palette({ kind, owned, gradeOf, traitsOf, usedUp, armed, removing, onPress, onKeyboardAdd }: PaletteProps) {
  const groups = GROUPS.map(({ modules, ...group }) => ({ ...group, modules: modules.filter((id) => worksIn(id, kind) && owned(id)) })).filter(
    (g) => g.modules.length > 0,
  );
  /** Remembered for each grid, as they have different groups. */
  const [picked, setPicked] = useState<Partial<Record<GridKind, string>>>({});
  const open = groups.find(({ name }) => name === picked[kind])?.name ?? groups[0].name;
  return (
    <nav class="palette" aria-label="Modules">
      <div class="groups" role="group" aria-label="Kind of module">
        {groups.map(({ name, short }) => (
          <GroupButton key={name} name={name} short={short} open={name === open} onOpen={() => setPicked({ ...picked, [kind]: name })} />
        ))}
      </div>
      {groups.map((group) => (
        <section key={group.name} class={group.name === open ? 'is-open' : ''}>
          <h2>{group.name}</h2>
          {group.modules.map((id) => {
            const grade = gradeOf(id);
            const def = moduleDef(MODULES, { module: id, grade: grade ?? 0, traits: traitsOf(id) });
            return (
              <button
                key={id}
                type="button"
                class={`palette-item ${usedUp(id) ? 'is-used' : ''} ${grade === null ? '' : `of-${tierOf(grade)}`}`}
                aria-pressed={armed === id}
                title={def.description}
                onPointerDown={(e) => onPress(id, e)}
                // Pointer presses are handled above; a click without one is the keyboard.
                onClick={(e) => e.detail === 0 && onKeyboardAdd(id)}
              >
                <ModulePicture module={id} />
                <span>
                  <span class={isLegendary(id) ? 'tier-legendary' : ''}>{breakable(def.name)}</span>
                  {usedUp(id) && <span class="unseen">, already placed</span>}
                  {grade !== null && (
                    <b class={`stars tier-${tierOf(grade)}`} title={gradeName(grade)}>
                      <span class="unseen">, {TIER_NAMES[tierOf(grade)]} </span>
                      {starsOf(grade)}★
                    </b>
                  )}
                  <small>
                    <Amount icon="weight" value={tenths(def.weight)} label="weight" />
                    {def.idlePower !== 0 && <Amount icon="power" value={tenths(def.idlePower)} label="power" />}
                  </small>
                </span>
              </button>
            );
          })}
        </section>
      ))}
      {removing && <p class="palette-remove">Remove</p>}
    </nav>
  );
}

/** The one name too long for a line here gets a place to break. */
export const breakable = (name: string) => name.replace('Superconductor', 'Super\u00ADconductor');

function GroupButton({ name, short, open, onOpen }: { name: string; short?: string; open: boolean; onOpen(): void }) {
  return (
    <button type="button" class={short && 'tier-legendary'} aria-label={name} aria-pressed={open} {...usePress(onOpen)}>
      {short ?? name}
    </button>
  );
}

/** Drawn with cells of this size, or as large as fits in a square of `fit` pixels. */
export function ModulePicture({ module, cellSize = 13, fit }: { module: ModuleId; cellSize?: number; fit?: number }) {
  const shape = placeShape(MODULES[module], { x: 0, y: 0, rotation: 0 });
  const width = Math.max(...shape.cells.map((c) => c.x)) + 1;
  const height = Math.max(...shape.cells.map((c) => c.y)) + 1;
  const size = fit ? fit / Math.max(2, width, height) : cellSize;
  return (
    <svg
      class="module-picture"
      width={width * size}
      height={height * size}
      viewBox={`0 0 ${width * CELL} ${height * CELL}`}
      aria-hidden="true"
    >
      <ModuleShape module={module} shape={shape} rotation={0} />
    </svg>
  );
}
