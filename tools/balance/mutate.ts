import { isLegendary, MODULES, type ModuleId, worksIn } from '../../src/sim/content/modules.ts';
import { buildLoad, checkPlacement, compileGrid, placeShape } from '../../src/sim/pipeline/grid.ts';
import type { Build, GridKind, ModuleDef, Placement, Rotation, Suit } from '../../src/sim/pipeline/types.ts';

const STEP_X = [0, 1, 0, -1];
const STEP_Y = [-1, 0, 1, 0];
const ROTATIONS: readonly Rotation[] = [0, 1, 2, 3];
const THRESHOLDS = [3, 8, 15, 30, 45, 60, 80, 100, 150, 250];

export const defOf = (id: string): ModuleDef => (MODULES as Record<string, ModuleDef>)[id];

/** Makes random changes to a build that keep it inside its grid and suit. */
export class Mutator {
  readonly ids: readonly ModuleId[];
  private readonly sources: readonly ModuleId[];
  private readonly middles: readonly ModuleId[];
  private readonly ends: readonly ModuleId[];
  private readonly loose: readonly ModuleId[];
  private readonly random: () => number;
  private readonly suit: Suit;
  private nextId = 0;

  /** Leaves legendaries out, apart from one if it is what the search is about. `has` leaves out anything else. */
  constructor(kind: GridKind, suit: Suit, random: () => number, focus?: ModuleId, has: (id: ModuleId) => boolean = () => true) {
    this.random = random;
    this.suit = suit;
    this.ids = (Object.keys(MODULES) as ModuleId[]).filter((id) => worksIn(id, kind) && (id === focus || !isLegendary(id)) && has(id));
    const only = (test: (d: ModuleDef) => boolean) => this.ids.filter((id) => test(defOf(id)));
    this.sources = only((d) => d.inputs.length === 0 && d.outputs.length > 0);
    this.middles = only((d) => d.inputs.length > 0 && d.outputs.length > 0);
    this.ends = only((d) => d.inputs.length > 0 && d.outputs.length === 0);
    this.loose = only((d) => d.inputs.length === 0 && d.outputs.length === 0);
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.random() * items.length)];
  }

  fits(build: Build): boolean {
    const { weight, idlePower } = buildLoad(build, MODULES);
    return weight <= this.suit.weightCap && idlePower <= this.suit.idlePowerCap;
  }

  /** A line grown from nothing. */
  fresh(size: { width: number; height: number }): Build {
    const build: Build = { width: size.width, height: size.height, placements: [] };
    for (let i = 0; i < 20 && build.placements.length === 0; i++) this.anywhere(build, this.pick(this.sources));
    this.grow(build, 2 + Math.floor(this.random() * 5));
    return build;
  }

  /** A changed copy. */
  mutate(from: Build): Build {
    const build: Build = { ...from, placements: from.placements.map((p) => ({ ...p })) };
    const changes = 1 + Math.floor(this.random() ** 2 * 4);
    for (let i = 0; i < changes; i++) this.change(build);
    return build;
  }

  private change(build: Build): void {
    const { random } = this;
    const roll = random();
    const some = this.pick(build.placements);
    if (!some) this.anywhere(build, this.pick(this.sources));
    else if (roll < 0.22) this.swap(build, some);
    else if (roll < 0.4) this.cool(build, some);
    else if (roll < 0.5) build.placements = build.placements.filter((p) => p !== some);
    else if (roll < 0.62) this.move(build, some);
    else if (roll < 0.7) some.config = { threshold: this.pick(THRESHOLDS), swapped: random() < 0.3 };
    else if (roll < 0.9) {
      this.cut(build, some);
      this.grow(build, 1 + Math.floor(random() * 5));
    } else if (roll < 0.95) this.grow(build, 1 + Math.floor(random() * 3));
    else this.anywhere(build, this.pick(this.ids));
  }

  private place(build: Build, module: ModuleId, x: number, y: number, rotation: Rotation): boolean {
    const placement: Placement = { id: `n${this.nextId++}`, module, x, y, rotation };
    if (module === 'gate') placement.config = { threshold: this.pick(THRESHOLDS), swapped: this.random() < 0.3 };
    if (!checkPlacement(build, placement, MODULES, this.suit).ok) return false;
    build.placements.push(placement);
    return true;
  }

  private anywhere(build: Build, module: ModuleId): boolean {
    const { random } = this;
    return this.place(build, module, Math.floor(random() * build.width), Math.floor(random() * build.height), this.pick(ROTATIONS));
  }

  /** Replaces a module with another in the same spot, trying every turn. */
  private swap(build: Build, old: Placement): void {
    const def = defOf(old.module);
    const alike = def.inputs.length === 0 ? (def.outputs.length > 0 ? this.sources : this.loose) : def.outputs.length > 0 ? this.middles : this.ends;
    const module = this.pick(alike);
    const others = build.placements.filter((p) => p !== old);
    const was = placeShape(def, old);
    const options: Placement[] = [];
    for (const rotation of ROTATIONS) {
      const at0 = placeShape(defOf(module), { x: 0, y: 0, rotation });
      const from = was.inputs[0] ?? was.outputs[0];
      const to = was.inputs[0] ? at0.inputs[0] : at0.outputs[0];
      if (from && to && from.dir !== to.dir) continue;
      const x = from && to ? from.x - to.x : old.x;
      const y = from && to ? from.y - to.y : old.y;
      const placement: Placement = { id: old.id, module, x, y, rotation, ...(old.config && { config: old.config }) };
      if (checkPlacement({ ...build, placements: others }, placement, MODULES, this.suit).ok) options.push(placement);
    }
    if (options.length > 0) build.placements = [...others, this.pick(options)];
  }

  /** Puts something without ports, such as a radiator, against a module. */
  private cool(build: Build, beside: Placement): void {
    const { cells } = placeShape(defOf(beside.module), beside);
    for (let attempt = 0; attempt < 8; attempt++) {
      const cell = this.pick(cells);
      const x = cell.x + Math.floor(this.random() * 5) - 2;
      const y = cell.y + Math.floor(this.random() * 5) - 2;
      if (this.place(build, this.pick(this.loose), x, y, this.pick(ROTATIONS))) return;
    }
  }

  private move(build: Build, some: Placement): void {
    const moved: Placement = { ...some };
    if (this.random() < 0.4) moved.rotation = this.pick(ROTATIONS);
    else {
      moved.x += Math.floor(this.random() * 3) - 1;
      moved.y += Math.floor(this.random() * 3) - 1;
    }
    if (checkPlacement(build, moved, MODULES, this.suit).ok) Object.assign(some, moved);
  }

  /** Removes a module and everything only it leads to. */
  private cut(build: Build, from: Placement): void {
    const nodes = compileGrid(build, MODULES);
    const gone = new Set<string>();
    const follow = (index: number): void => {
      const node = nodes[index];
      if (gone.has(node.placement.id)) return;
      gone.add(node.placement.id);
      for (const link of node.links) if (link && this.random() < 0.8) follow(link.to);
    };
    follow(nodes.findIndex((n) => n.placement.id === from.id));
    if (gone.size < build.placements.length) build.placements = build.placements.filter((p) => !gone.has(p.id));
  }

  /** Plugs modules into open outputs, ending each line with a barrel where it can. */
  private grow(build: Build, steps: number): void {
    for (let step = 0; step < steps + 6; step++) {
      const open = compileGrid(build, MODULES).flatMap((n) => n.shape.outputs.filter((_, i) => !n.links[i]));
      if (open.length === 0) return;
      const out = this.pick(open);
      const ending = step >= steps;
      for (let attempt = 0; attempt < 12; attempt++) {
        const module = this.pick(ending && this.ends.length > 0 ? this.ends : this.middles);
        const rotation = this.pick(ROTATIONS);
        const input = this.pick(placeShape(defOf(module), { x: 0, y: 0, rotation }).inputs);
        if (input.dir !== (out.dir + 2) % 4) continue;
        if (this.place(build, module, out.x + STEP_X[out.dir] - input.x, out.y + STEP_Y[out.dir] - input.y, rotation)) break;
      }
    }
  }
}
