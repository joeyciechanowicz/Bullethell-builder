import { isLegendary, type ModuleId } from '../sim/content/modules.ts';
import type { Cell, Dir, Port, Rotation } from '../sim/pipeline/types.ts';
import type { PlacedShape } from '../sim/pipeline/grid.ts';

/** Size of one grid cell in drawing units. */
export const CELL = 40;
const INSET = 3;

const COLORS = {
  feed: '#ffe45c',
  charge: '#ff6f9c',
  effect: '#ffa24d',
  mix: '#f08bff',
  route: '#b9a5ee',
  fire: '#5cf2d6',
  cool: '#62b8ff',
  shield: '#a4ee68',
  boost: '#f6f2ff',
};

interface Art {
  color: string;
  icon: string;
  /** Icons that show a direction turn with the module; the rest stay upright. */
  turns?: boolean;
}

/** Icons are strokes in a 24 x 24 box. */
const ART: Record<ModuleId, Art> = {
  feeder: { color: COLORS.feed, icon: 'M7 17V9l1.5-3L10 9v8zM14 17V9l1.5-3L17 9v8zM5 20h14' },
  'heavy-feeder': { color: COLORS.feed, icon: 'M8 17V9l4-6 4 6v8zM5 20h14' },
  'heat-feeder': { color: COLORS.feed, icon: 'M10 13V7l2-3 2 3v6zM6 21c0-2 2-2 2-4M11 21c0-2 2-2 2-4M16 21c0-2 2-2 2-4' },
  generator: { color: COLORS.charge, icon: 'M12 3v5M12 16v5M3 12h5M16 12h5M5.6 5.6l3 3M15.4 15.4l3 3M18.4 5.6l-3 3M8.6 15.4l-3 3' },
  accelerator: { color: COLORS.charge, icon: 'M6 12l6-6 6 6M6 19l6-6 6 6', turns: true },
  'furnace-accelerator': { color: COLORS.charge, icon: 'M6 9l6-6 6 6M12 9c1 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-2.5 1.5-4 1 .7 1.5 1.3 1.5 2 1-1.5 1.2-3.5 1-6z', turns: true },
  resonator: { color: COLORS.charge, icon: 'M2 12h3l2-6 3.5 12 3-12 3 12 2-6h3' },
  compressor: { color: COLORS.charge, icon: 'M12 2v6M9 5.5l3 3 3-3M12 22v-6M9 18.5l3-3 3 3M5 12h14' },
  splitter: { color: COLORS.route, icon: 'M12 21v-6L5 8V4M12 15l7-7V4', turns: true },
  merger: { color: COLORS.route, icon: 'M12 3v6l-7 7v4M12 9l7 7v4', turns: true },
  crossover: { color: COLORS.route, icon: 'M12 18V6M9.5 8.5L12 6l2.5 2.5M6 12h4M14 12h4M15.5 9.5L18 12l-2.5 2.5', turns: true },
  'overflow-valve': { color: COLORS.route, icon: 'M12 19V5M9 8l3-3 3 3M12 14h6M16 11.5l2.5 2.5-2.5 2.5', turns: true },
  gate: { color: COLORS.route, icon: 'M12 5l7 7-7 7-7-7zM12 9v6' },
  igniter: { color: COLORS.effect, icon: 'M12 3c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5.5 1.5 1 2 2 2 3 1.5-2 1.5-5 1-8.5z' },
  warhead: { color: COLORS.effect, icon: 'M12 2c3 2.5 4 5.5 4 9v4H8v-4c0-3.5 1-6.5 4-9zM8 12l-3 4v2h14v-2l-3-4M12 18v4', turns: true },
  chiller: { color: COLORS.effect, icon: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5' },
  'arc-coil': { color: COLORS.effect, icon: 'M13 2L5 13.5h6L10 22l9-12.5h-6.5z' },
  wildfire: { color: COLORS.mix, icon: 'M8 9c.7 2.6 3 3.6 3 7a3.5 3.5 0 0 1-7 0c0-2 1-2.4 1.6-4 1 .7 1.4 1.4 1.4 2C8 12.8 8.3 11 8 9zM17 3c.6 2.2 2.6 3 2.6 6a3 3 0 0 1-6 0c0-1.7.9-2 1.4-3.4.8.6 1.2 1.2 1.2 1.700C17 6.2 17.2 4.7 17 3zM13 17l3 0M19 13v3' },
  brittle: { color: COLORS.mix, icon: 'M12 3l7 5v8l-7 5-7-5V8zM12 3l-2 6 4 3-3 4 1 5' },
  plasma: { color: COLORS.mix, icon: 'M12 3a9 9 0 1 0 .01 0M13.5 6L9 13h3l-1.5 5L15.5 11h-3.200z' },
  napalm: { color: COLORS.mix, icon: 'M3 20h18M7 17c-1.5-2 0-4 0-6 2 1 3 3 2.5 6M13 17c-2-3 .5-6 0-10 3 2.5 4 6 2 10M18.5 17c.8-1.5.5-3 0-4' },
  storm: { color: COLORS.mix, icon: 'M12 9.500a2.5 2.5 0 1 0 .01 0M12 7V4l2-2M7.5 14.500L5 16l-1 3M16.5 14.500L19 16l1 3M7.5 9.500L5 8 4 5M16.5 9.500L19 8l1-3M12 17v3l-2 2' },
  shatter: { color: COLORS.mix, icon: 'M12 9l3 3-3 3-3-3zM12 6V2M12 22v-4M6 12H2M22 12h-4M7.5 7.500L4.5 4.500M16.5 7.500l3-3M7.5 16.500l-3 3M16.5 16.500l3 3' },
  superconductor: { color: COLORS.mix, icon: 'M3 12h4l2-4 3 8 3-8 2 4h4M12 2v3M12 19v3M10.5 3.500h3M10.5 20.500h3' },
  'thermal-shock': { color: COLORS.mix, icon: 'M12 3v18M7 5c-3 4 1 6 0 9-.5 2-2 3-2 5M16 7l3 2M19 5v4M16 12h5M16 17l3-2M19 19v-4' },
  'rail-barrel': { color: COLORS.fire, icon: 'M8 22V3M16 22V3M12 20v-5M12 12V9M12 6V3', turns: true },
  'nova-ring': { color: COLORS.fire, icon: 'M12 8a4 4 0 1 0 .01 0M12 5V2M12 22v-3M5 12H2M22 12h-3M7 7L5 5M17 7l2-2M7 17l-2 2M17 17l2 2' },
  'mine-layer': { color: COLORS.fire, icon: 'M12 9a4 4 0 1 0 .01 0M12 9V6M12 17v3M8 13H5M19 13h-3M8 3h8' },
  'long-barrel': { color: COLORS.fire, icon: 'M9 22V4h6v18M7 4h10M9 10h6', turns: true },
  'scatter-muzzle': { color: COLORS.fire, icon: 'M12 19V5M8.5 18L5 7M15.5 18L19 7', turns: true },
  radiator: { color: COLORS.cool, icon: 'M6 5v14M10 5v14M14 5v14M18 5v14M4 9h16M4 15h16' },
  'coolant-pump': { color: COLORS.cool, icon: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9' },
  'heat-pipe': { color: COLORS.cool, icon: 'M9 21V3M15 21V3M12 18v-3M12 11V8', turns: true },
  'heat-sink': { color: COLORS.cool, icon: 'M4 16h16v4H4zM6 16V5M10 16V5M14 16V5M18 16V5' },
  'heat-engine': { color: COLORS.cool, icon: 'M13 2L6 13h5l-1 9 8-12h-6z' },
  collector: { color: COLORS.shield, icon: 'M4 5l6 8v7h4v-7l6-8M9 5l3 3 3-3' },
  deflector: { color: COLORS.shield, icon: 'M4 9h16M4 13h16M8 20l4-4 4 4', turns: true },
  'pulse-emitter': { color: COLORS.shield, icon: 'M12 10a2 2 0 1 0 .01 0M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2' },
  absorber: { color: COLORS.shield, icon: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12h6' },
  overclocker: { color: COLORS.boost, icon: 'M4 18a9 9 0 1 1 16 0M12 14l5-6M12 13a1.5 1.5 0 1 0 .01 0' },
  amplifier: { color: COLORS.boost, icon: 'M12 20V5M6 11l6-6 6 6M4 20h16' },
  'twin-mount': { color: COLORS.boost, icon: 'M8 20V6M5 9l3-3 3 3M16 20v-9M13.5 13.500l2.500-2.500 2.500 2.500' },
  drill: { color: COLORS.boost, icon: 'M12 2l5 8H7zM8 10l1 4h6l1-4M9.500 14l.5 4h4l.5-4M12 18v4' },
  'servo-legs': { color: COLORS.shield, icon: 'M8 3l6 5-5 5 5 5M6 21h11M14 18l3 3' },
  plating: { color: COLORS.shield, icon: 'M4 5h16v14H4zM12 5v14M7.500 9v.01M7.500 15v.01M16.500 9v.01M16.500 15v.01' },
  medkit: { color: COLORS.shield, icon: 'M4 8h16v12H4zM9 8V4h6v4M12 11v6M9 14h6' },
  siphon: { color: COLORS.shield, icon: 'M12 21v-6M8 9V4M16 9V4M5 9h14v2a7 4 0 0 1-14 0zM12 21h7' },
  'echo-chamber': { color: COLORS.charge, icon: 'M7 12a2 2 0 1 0 .01 0M11 8a7 7 0 0 1 0 12M15 5a11 11 0 0 1 0 18M5 8V2' },
  sunheart: { color: COLORS.charge, icon: 'M12 7.5a4.5 4.5 0 1 0 .01 0M12 1.5V4M12 20v2.5M1.5 12H4M20 12h2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M19.4 4.6l-1.8 1.8M6.4 17.6l-1.8 1.8M12 10.5v3M10.5 12h3' },
  'singularity-barrel': { color: COLORS.fire, icon: 'M12 10.5a1.5 1.5 0 1 0 .01 0M12 5a7 7 0 0 1 7 7M12 19a7 7 0 0 1-7-7M12 1.5A10.5 10.5 0 0 1 22.5 12M12 22.5A10.5 10.5 0 0 1 1.5 12' },
  'phase-link': { color: COLORS.route, icon: 'M5 20c0-4 14-4 14 0M5 20c0 2 14 2 14 0M12 17V4M8 8l4-4 4 4', turns: true },
  'delay-coil': { color: COLORS.route, icon: 'M12 3a9 9 0 1 1-9 9M12 7v5l4 2M3 5v7h7' },
  reflector: { color: COLORS.shield, icon: 'M4 5h16M7 20l5-14 5 14M14.5 17.5L17 20l1.5-3' },
  conduit: { color: COLORS.route, icon: 'M12 19V6M8 10l4-4 4 4', turns: true },
  'conduit-right': { color: COLORS.route, icon: 'M9 19v-7h9M14 8l4 4-4 4', turns: true },
  'conduit-left': { color: COLORS.route, icon: 'M15 19v-7H6M10 8l-4 4 4 4', turns: true },
};

export function moduleColor(module: string): string {
  return ART[module as ModuleId].color;
}

interface ModuleShapeProps {
  module: string;
  shape: PlacedShape;
  rotation: Rotation;
  /** Which ports are connected. Leave out where connections mean nothing, as in the module list. */
  connected?: { inputs: boolean[]; outputs: boolean[] };
  /** Unconnected outputs are meant to be there, so they get no warning color. */
  openExits?: boolean;
  tone?: 'normal' | 'good' | 'bad';
  /** Leaves out the module's own colour, where colour means something else. */
  plain?: boolean;
}

export function ModuleShape({ module, shape, rotation, connected, openExits = false, tone = 'normal', plain = false }: ModuleShapeProps) {
  const art = ART[module as ModuleId];
  const color = tone === 'bad' ? '#ff5a4f' : art.color;
  const center = iconCenter(shape.cells);
  const outline = outlinePath(shape.cells);
  return (
    <g class={`module module-${tone} ${isLegendary(module as ModuleId) ? 'is-legendary' : ''}`} style={plain ? undefined : { color }}>
      <path class="module-body" d={outline} />
      <path
        class="module-icon"
        d={art.icon}
        transform={`translate(${center.x} ${center.y}) rotate(${art.turns ? rotation * 90 : 0}) translate(-12 -12)`}
      />
      {shape.inputs.map((port, i) => (
        <PortMark key={`in${i}`} port={port} flow={((port.dir + 2) % 4) as Dir} loose={connected?.inputs[i] === false} />
      ))}
      {shape.outputs.map((port, i) => (
        <PortMark key={`out${i}`} port={port} flow={port.dir} loose={!openExits && connected?.outputs[i] === false} out />
      ))}
    </g>
  );
}

function PortMark({ port, flow, loose, out }: { port: Port; flow: Dir; loose: boolean; out?: boolean }) {
  const x = (port.x + 0.5) * CELL;
  const y = (port.y + 0.5) * CELL;
  // Both marks sit just inside their own module, pointing the way packets travel.
  const tip = out ? -CELL / 2 + 1 : CELL / 2 - 8;
  return (
    <path
      class={`port ${loose ? (out ? 'port-loose-out' : 'port-loose') : ''}`}
      d={`M-5 ${tip + 7}L0 ${tip}L5 ${tip + 7}z`}
      transform={`translate(${x} ${y}) rotate(${flow * 90})`}
    />
  );
}

/** Rectangles get their icon in the middle; other shapes in the cell closest to it. */
function iconCenter(cells: readonly Cell[]): Cell {
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left + 1;
  const height = Math.max(...ys) - top + 1;
  if (width * height === cells.length) return { x: (left + width / 2) * CELL, y: (top + height / 2) * CELL };
  const mean = { x: sum(xs) / cells.length, y: sum(ys) / cells.length };
  const distance = (c: Cell) => Math.hypot(c.x - mean.x, c.y - mean.y);
  const nearest = cells.reduce((best, c) => (distance(c) < distance(best) ? c : best));
  return { x: (nearest.x + 0.5) * CELL, y: (nearest.y + 0.5) * CELL };
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

/** One line around all the cells, pulled in slightly so neighbouring modules stay distinct. */
export function outlinePath(cells: readonly Cell[]): string {
  const filled = new Set(cells.map((c) => `${c.x},${c.y}`));
  const has = (x: number, y: number) => filled.has(`${x},${y}`);
  // Edges run clockwise, keyed by where they start.
  const edges = new Map<string, { x: number; y: number; dx: number; dy: number }>();
  const add = (x: number, y: number, dx: number, dy: number) => edges.set(`${x},${y}`, { x, y, dx, dy });
  for (const { x, y } of cells) {
    if (!has(x, y - 1)) add(x, y, 1, 0);
    if (!has(x + 1, y)) add(x + 1, y, 0, 1);
    if (!has(x, y + 1)) add(x + 1, y + 1, -1, 0);
    if (!has(x - 1, y)) add(x, y + 1, 0, -1);
  }
  const points: string[] = [];
  const [first] = edges.values();
  let edge = first;
  do {
    const next = edges.get(`${edge.x + edge.dx},${edge.y + edge.dy}`)!;
    if (next.dx !== edge.dx || next.dy !== edge.dy) {
      const x = next.x * CELL + (-edge.dy - next.dy) * INSET;
      const y = next.y * CELL + (edge.dx + next.dx) * INSET;
      points.push(`${x} ${y}`);
    }
    edge = next;
  } while (edge !== first);
  return `M${points.join('L')}z`;
}
