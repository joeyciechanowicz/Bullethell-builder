import { memo } from 'preact/compat';
import { useMemo } from 'preact/hooks';
import { COOL_BELOW, HOT_ABOVE } from '../sim/content/tuning.ts';
import { MODULES } from '../sim/content/modules.ts';
import type { DebugRun } from '../sim/pipeline/debug-run.ts';
import { compileGrid, type GridNode } from '../sim/pipeline/grid.ts';
import type { CarriedPacket, ModuleStatus } from '../sim/pipeline/pipeline.ts';
import type { Build, Cell, Port } from '../sim/pipeline/types.ts';
import { gridLines, MARGIN } from './GridView.tsx';
import { CELL, ModuleShape, outlinePath } from './module-art.tsx';

const FLASH_TICKS = 12;
const EDGE = 0.42;

interface DebugGridProps {
  run: DebugRun;
  build: Build;
  status: ModuleStatus[];
  selected: string | null;
  followed: number | undefined;
  onSelect(id: string): void;
}

/** The gun while it runs: how hot each module is, and where every packet has got to. */
export function DebugGrid({ run, build, status, selected, followed, onSelect }: DebugGridProps) {
  const nodes = useMemo(() => compileGrid(build, MODULES), [build]);
  const width = build.width * CELL;
  const height = build.height * CELL;
  return (
    <svg class="grid" viewBox={`${-MARGIN} ${-MARGIN} ${width + MARGIN * 2} ${height + MARGIN * 2}`} role="group" aria-label="Running gun">
      <rect class="grid-floor" width={width} height={height} />
      <path class="grid-lines" d={gridLines(build)} />
      {nodes.map((node, i) => {
        const { id } = node.placement;
        const { temperature, state, overheated } = status[i];
        const classes = ['debug-module', state === 'blocked' && 'is-stuck', overheated && 'is-overheated'];
        return (
          <g
            key={id}
            class={classes.filter(Boolean).join(' ')}
            role="button"
            tabIndex={0}
            aria-label={node.def.name}
            aria-pressed={id === selected}
            onClick={() => onSelect(id)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              onSelect(id);
            }}
          >
            <Heat id={id} cells={node.shape.cells} temperature={temperature} />
            <ModuleArt node={node} />
          </g>
        );
      })}
      {nodes.map(({ placement, shape }) => {
        if (placement.id !== selected) return null;
        return (
          <g key="selection" class="selection">
            {shape.cells.map((c) => (
              <rect key={`${c.x},${c.y}`} x={c.x * CELL} y={c.y * CELL} width={CELL} height={CELL} />
            ))}
          </g>
        );
      })}
      {nodes.map((node, i) => {
        const since = run.tick - (run.lastShots.get(node.placement.id) ?? -Infinity);
        if (since >= FLASH_TICKS) return null;
        const at = middle(farthest(node));
        const age = since / FLASH_TICKS;
        return <circle key={`flash${i}`} class="muzzle-flash" cx={at.x} cy={at.y} r={8 + age * 18} opacity={1 - age} />;
      })}
      {/* The followed packet is drawn last, so nothing covers it. */}
      {nodes
        .flatMap((node, i) => status[i].packets.map((carried) => ({ node, carried, progress: status[i].progress })))
        .map((p) => ({ ...p, id: run.tracer.traceOf(p.carried.packet)?.id }))
        .sort((a, b) => Number(a.id === followed) - Number(b.id === followed))
        .map(({ node, carried, progress, id }) => (
          <PacketMark key={id} at={positionOf(node, carried, progress)} packet={carried.packet} followed={id === followed} />
        ))}
    </svg>
  );
}

/** The outlines never change while running, so there is no need to redraw them. */
const ModuleArt = memo(({ node }: { node: GridNode }) => (
  <ModuleShape
    module={node.placement.module}
    shape={node.shape}
    rotation={node.placement.rotation}
    connected={{ inputs: node.fedInputs, outputs: node.links.map((l) => l !== null) }}
    plain
  />
));

export function heatBand(temperature: number): 'cool' | 'warm' | 'hot' {
  if (temperature < COOL_BELOW) return 'cool';
  return temperature > HOT_ABOVE ? 'hot' : 'warm';
}

/** Fills the module like a thermometer. */
function Heat({ id, cells, temperature }: { id: string; cells: readonly Cell[]; temperature: number }) {
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const left = Math.min(...xs) * CELL;
  const right = (Math.max(...xs) + 1) * CELL;
  const bottom = (Math.max(...ys) + 1) * CELL;
  const full = bottom - Math.min(...ys) * CELL;
  const level = full * Math.min(1, temperature);
  return (
    <>
      <clipPath id={`clip-${id}`}>
        <path d={outlinePath(cells)} />
      </clipPath>
      {/* Invisible, so that tapping an empty module still counts. */}
      <path d={outlinePath(cells)} fill="transparent" />
      <rect
        class={`heat-fill heat-${heatBand(temperature)}`}
        clip-path={`url(#clip-${id})`}
        x={left}
        y={bottom - level}
        width={right - left}
        height={level}
      />
    </>
  );
}

function PacketMark({ at, packet, followed }: { at: Cell; packet: CarriedPacket['packet']; followed: boolean }) {
  const radius = Math.min(10, 3.5 + Math.sqrt(packet.momentum) * 0.55);
  return (
    <g data-packet>
      <circle class={`packet ${packet.burn > 0 ? 'packet-burning' : ''}`} cx={at.x} cy={at.y} r={radius} />
      {followed && (
        <>
          <circle class="packet-ring" cx={at.x} cy={at.y} r={radius + 3} />
          {/* Goes underneath in the top row, where there is no room above. */}
          <text class="packet-label" x={at.x} y={at.y < CELL ? at.y + radius + 16 : at.y - radius - 6}>
            {Math.round(packet.momentum)}
          </text>
        </>
      )}
    </g>
  );
}

function middle(cell: Cell): Cell {
  return { x: (cell.x + 0.5) * CELL, y: (cell.y + 0.5) * CELL };
}

function atEdge(port: Port): Cell {
  const { x, y } = middle(port);
  const across = [0, 1, 0, -1][port.dir] * EDGE * CELL;
  const down = [-1, 0, 1, 0][port.dir] * EDGE * CELL;
  return { x: x + across, y: y + down };
}

/** The end of a barrel. */
function farthest({ shape }: GridNode): Cell {
  const from = shape.inputs[0] ?? shape.cells[0];
  const distance = (c: Cell) => Math.hypot(c.x - from.x, c.y - from.y);
  return shape.cells.reduce((best, c) => (distance(c) > distance(best) ? c : best));
}

function positionOf(node: GridNode, { input, output, stage }: CarriedPacket, progress: number): Cell {
  const { inputs, outputs } = node.shape;
  if (stage === 'waiting') return atEdge(outputs[output!]);
  const from = inputs[input ?? 0];
  const path = [atEdge(from), middle(from)];
  if (output === null) path.push(middle(farthest(node)));
  else path.push(middle(outputs[output]), atEdge(outputs[output]));
  return along(path, stage === 'held' ? 1 : progress);
}

function along(path: Cell[], share: number): Cell {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p.x - path[i].x, p.y - path[i].y));
  let left = share * lengths.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) {
      const t = left / lengths[i];
      return { x: path[i].x + (path[i + 1].x - path[i].x) * t, y: path[i].y + (path[i + 1].y - path[i].y) * t };
    }
    left -= lengths[i];
  }
  return path[path.length - 1];
}
