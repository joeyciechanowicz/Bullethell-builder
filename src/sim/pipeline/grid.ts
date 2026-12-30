import { graded, hundredths, shaped } from './graded.ts';
import type { Build, Cell, Dir, GridKind, ModuleCatalog, ModuleDef, Placement, Port, Rotation, Suit } from './types.ts';

const STEP: readonly Cell[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export interface PlacedShape {
  cells: Cell[];
  inputs: Port[];
  outputs: Port[];
}

function rotateCell(cell: Cell, width: number, height: number, rotation: Rotation): Cell {
  let { x, y } = cell;
  let h = height;
  let w = width;
  for (let i = 0; i < rotation; i++) {
    [x, y] = [h - 1 - y, x];
    [w, h] = [h, w];
  }
  return { x, y };
}

/** Where a module's cells and ports land on the grid. */
export function placeShape(def: ModuleDef, at: Pick<Placement, 'x' | 'y' | 'rotation'>): PlacedShape {
  const width = Math.max(...def.cells.map((c) => c.x)) + 1;
  const height = Math.max(...def.cells.map((c) => c.y)) + 1;
  const cell = (c: Cell): Cell => {
    const r = rotateCell(c, width, height, at.rotation);
    return { x: r.x + at.x, y: r.y + at.y };
  };
  const port = (p: Port): Port => ({ ...cell(p), dir: ((p.dir + at.rotation) % 4) as Dir });
  return { cells: def.cells.map(cell), inputs: def.inputs.map(port), outputs: def.outputs.map(port) };
}

export interface Load {
  weight: number;
  idlePower: number;
}

export function buildLoad(build: Build, catalog: ModuleCatalog): Load {
  const load = { weight: 0, idlePower: 0 };
  for (const p of build.placements) {
    const def = moduleDef(catalog, p);
    load.weight += def.weight;
    load.idlePower += def.idlePower;
  }
  return { weight: hundredths(load.weight), idlePower: hundredths(load.idlePower) };
}

/** What this copy of a module can do, upgrades included. */
export function moduleDef(catalog: ModuleCatalog, { module, grade, traits }: Pick<Placement, 'module' | 'grade' | 'traits'>): ModuleDef {
  if (!Object.hasOwn(catalog, module)) throw new Error(`Unknown module "${module}"`);
  return shaped(graded(catalog[module], grade), traits);
}

export type PlacementProblem = 'out-of-bounds' | 'overlap' | 'too-heavy' | 'too-much-power' | 'one-of-a-kind';
export type PlacementResult = { ok: true } | { ok: false; problem: PlacementProblem; message: string };

/**
 * Can this module go here? A placement with the same id is ignored, so this also
 * answers "can I move or rotate it". `otherLoad` is what the suit's other grid uses.
 */
export function checkPlacement(
  build: Build,
  placement: Placement,
  catalog: ModuleCatalog,
  suit: Suit,
  otherLoad: Load = { weight: 0, idlePower: 0 },
): PlacementResult {
  const def = moduleDef(catalog, placement);
  const fail = (problem: PlacementProblem, message: string): PlacementResult => ({ ok: false, problem, message });

  const cells = placeShape(def, placement).cells;
  if (cells.some((c) => c.x < 0 || c.y < 0 || c.x >= build.width || c.y >= build.height)) {
    return fail('out-of-bounds', `${def.name} does not fit inside the grid here`);
  }

  const others = build.placements.filter((p) => p.id !== placement.id);
  for (const other of others) {
    const otherDef = moduleDef(catalog, other);
    const taken = placeShape(otherDef, other).cells;
    if (cells.some((c) => taken.some((t) => t.x === c.x && t.y === c.y))) {
      return fail('overlap', `${otherDef.name} is in the way`);
    }
  }

  if (def.most && others.filter((p) => p.module === placement.module).length >= def.most) {
    return fail('one-of-a-kind', def.most === 1 ? `There is only one ${def.name}` : `There are only ${def.most} ends to a ${def.name}`);
  }

  // Moving a module adds no load, so it stays possible even when the suit is overloaded.
  if (build.placements.some((p) => p.id === placement.id && p.module === placement.module)) return { ok: true };

  const load = buildLoad({ ...build, placements: others }, catalog);
  const weight = hundredths(load.weight + otherLoad.weight + def.weight);
  // Something that lightens the load is never too heavy.
  if (def.weight > 0 && weight > suit.weightCap) {
    return fail('too-heavy', `Needs ${weight} weight; your suit carries ${suit.weightCap}`);
  }
  const idlePower = hundredths(load.idlePower + otherLoad.idlePower + def.idlePower);
  if (def.idlePower > 0 && idlePower > suit.idlePowerCap) {
    return fail('too-much-power', `Needs ${idlePower} power; your suit supplies ${suit.idlePowerCap}`);
  }
  return { ok: true };
}

export interface Link {
  /** Index of the receiving module. */
  to: number;
  /** Which of its inputs. */
  input: number;
}

export interface GridNode {
  placement: Placement;
  def: ModuleDef;
  shape: PlacedShape;
  /** One entry per output port; null when nothing is connected. */
  links: (Link | null)[];
  /** Input ports that have something feeding them. */
  fedInputs: boolean[];
  /** The other end, for modules that come in two. Packets leave from there, so its links are swapped with this one's. */
  partner: GridNode | null;
  /** Modules sharing at least one edge, with the number of shared edges. */
  neighbours: { index: number; edges: number }[];
}

/**
 * Resolves port connections and shared edges. Nodes are ordered by grid position, not
 * by when they were placed, so the same layout always behaves the same way.
 */
export function compileGrid(build: Build, catalog: ModuleCatalog): GridNode[] {
  const nodes: GridNode[] = build.placements
    .map((placement): GridNode => {
      const def = moduleDef(catalog, placement);
      const shape = placeShape(def, placement);
      return {
        placement,
        def,
        shape,
        links: def.outputs.map(() => null),
        fedInputs: def.inputs.map(() => false),
        partner: null,
        neighbours: [],
      };
    })
    .sort((a, b) => cellOrder(a, build.width) - cellOrder(b, build.width));

  const owner = new Int16Array(build.width * build.height).fill(-1);
  nodes.forEach((node, i) => {
    for (const c of node.shape.cells) {
      if (c.x < 0 || c.y < 0 || c.x >= build.width || c.y >= build.height) {
        throw new Error(`"${node.placement.id}" is outside the grid`);
      }
      const at = c.y * build.width + c.x;
      if (owner[at] !== -1) throw new Error(`"${node.placement.id}" overlaps "${nodes[owner[at]].placement.id}"`);
      owner[at] = i;
    }
  });
  const ownerAt = (x: number, y: number): number =>
    x < 0 || y < 0 || x >= build.width || y >= build.height ? -1 : owner[y * build.width + x];

  nodes.forEach((node, i) => {
    node.shape.outputs.forEach((out, o) => {
      const x = out.x + STEP[out.dir].x;
      const y = out.y + STEP[out.dir].y;
      const to = ownerAt(x, y);
      if (to === -1) return;
      const facing = (out.dir + 2) % 4;
      const input = nodes[to].shape.inputs.findIndex((p) => p.x === x && p.y === y && p.dir === facing);
      if (input === -1) return;
      node.links[o] = { to, input };
      nodes[to].fedInputs[input] = true;
    });

    const edges = new Map<number, number>();
    for (const c of node.shape.cells) {
      for (const s of STEP) {
        const other = ownerAt(c.x + s.x, c.y + s.y);
        if (other !== -1 && other !== i) edges.set(other, (edges.get(other) ?? 0) + 1);
      }
    }
    node.neighbours = [...edges].sort((a, b) => a[0] - b[0]).map(([index, n]) => ({ index, edges: n }));
  });

  const [here, there] = nodes.filter((n) => n.def.linked);
  if (there) {
    here.partner = there;
    there.partner = here;
    [here.links, there.links] = [there.links, here.links];
  }
  return nodes;
}

/** Which ports have what they need. The other end of a pair can make up for one that is open here. */
export function connections({ links, fedInputs, partner }: GridNode): { inputs: boolean[]; outputs: boolean[] } {
  const outputs = (partner?.links ?? links).map((l) => l !== null);
  if (!partner) return { inputs: fedInputs, outputs };
  const needed = partner.fedInputs.some(Boolean);
  return { inputs: fedInputs.map((fed) => fed || needed), outputs: outputs.map((out) => out || !needed) };
}

function cellOrder(node: GridNode, width: number): number {
  return Math.min(...node.shape.cells.map((c) => c.y * width + c.x));
}

export interface LayoutWarning {
  /** Module the warning is about, or null for the whole build. */
  placementId: string | null;
  message: string;
}

/** Problems that do not block a build but probably aren't what the player meant. */
export function layoutWarnings(build: Build, catalog: ModuleCatalog, kind: GridKind = 'gun'): LayoutWarning[] {
  const nodes = compileGrid(build, catalog);
  const warnings: LayoutWarning[] = [];
  const need = (found: (def: ModuleDef) => unknown, message: string) => {
    if (!nodes.some((n) => found(n.def))) warnings.push({ placementId: null, message });
  };
  if (kind === 'gun') {
    need((def) => def.feeder, 'Nothing feeds this gun');
    need((def) => def.process && def.outputs.length === 0, 'This gun has no barrel');
  } else {
    // You can go without a shield, so an empty one is fine.
    if (nodes.length === 0) return [];
    need((def) => def.collector, 'Nothing catches hits');
    need((def) => def.stopsHits, 'Nothing absorbs or reflects hits');
  }
  for (const node of nodes) {
    const placementId = node.placement.id;
    const { inputs, outputs } = connections(node);
    if (node.def.linked && !node.partner) warnings.push({ placementId, message: `${node.def.name} needs its other end` });
    // In a shield, open outputs are the way out.
    if (kind === 'gun' && outputs.includes(false)) {
      warnings.push({ placementId, message: `${node.def.name} has an output that leads nowhere` });
    }
    if (inputs.length > 0 && !inputs.includes(true)) {
      warnings.push({ placementId, message: `${node.def.name} has nothing feeding it` });
    }
  }
  for (const node of nodes) {
    if (!node.def.pulse && !node.def.siphon) continue;
    // Reflectors send hits back, so they have nothing to store.
    const charged = node.neighbours.some(({ index }) => nodes[index].def.stopsHits && nodes[index].def.outputs.length > 0);
    if (!charged) warnings.push({ placementId: node.placement.id, message: `${node.def.name} touches nothing that absorbs hits` });
  }
  return warnings;
}
