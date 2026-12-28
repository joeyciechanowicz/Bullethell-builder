import type { Build, ModuleConfig, Rotation } from '../pipeline/types.ts';
import type { ModuleId } from './modules.ts';
import { STAGE_GRIDS, type SUITS } from './tuning.ts';

type Entry = [module: ModuleId, x: number, y: number, rotation?: Rotation, config?: ModuleConfig];

function gun(stage: keyof typeof SUITS, ...entries: Entry[]): Pick<Starter, 'suit' | 'build'> {
  const build = {
    ...STAGE_GRIDS[stage],
    placements: entries.map(([module, x, y, rotation = 0, config], i) => ({
      id: `m${i + 1}`,
      module,
      x,
      y,
      rotation,
      ...(config && { config }),
    })),
  };
  return { suit: stage, build };
}

export interface Starter {
  name: string;
  hint: string;
  suit: keyof typeof SUITS;
  build: Build;
}

export const STARTERS: readonly Starter[] = [
  {
    name: 'Simple repeater',
    hint: 'One line, no cooling. Watch it overheat, then fix it',
    ...gun(
      'early',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['generator', 3, 3],
      ['accelerator', 3, 1],
      ['scatter-muzzle', 3, 0],
    ),
  },
  {
    name: 'Twin charge',
    hint: 'Splits each slug first, so the generator bonus applies twice',
    ...gun(
      'early',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['splitter', 2, 3],
      ['generator', 2, 1],
      ['generator', 4, 1],
      ['scatter-muzzle', 2, 0],
      ['scatter-muzzle', 4, 0],
    ),
  },
  {
    name: 'Burner',
    hint: 'An igniter cools the generator and turns its heat into burn',
    ...gun(
      'early',
      ['feeder', 1, 5, 1],
      ['conduit-left', 3, 5, 1],
      ['generator', 3, 3],
      ['igniter', 2, 1],
      ['scatter-muzzle', 2, 0],
    ),
  },
  {
    name: 'Cooled loop',
    hint: 'Packets circle until the gate sees 60 charge',
    ...gun(
      'mid',
      ['feeder', 0, 5, 1],
      ['conduit-left', 2, 5, 1],
      ['merger', 2, 3],
      ['generator', 3, 1],
      ['conduit-right', 3, 0],
      ['accelerator', 4, 0, 1],
      ['gate', 6, 0, 1, { threshold: 60 }],
      ['scatter-muzzle', 7, 0, 1],
      ['conduit', 6, 1, 2],
      ['conduit', 6, 2, 2],
      ['conduit', 6, 3, 2],
      ['conduit', 6, 4, 2],
      ['conduit-right', 6, 5, 2],
      ['conduit', 5, 5, 3],
      ['conduit-right', 4, 5, 3],
      ['coolant-pump', 5, 1],
    ),
  },
];
