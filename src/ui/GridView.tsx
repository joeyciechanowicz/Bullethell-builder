import type { RefObject, TargetedPointerEvent } from 'preact';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { tierOf } from '../sim/content/loot.ts';
import { compileGrid, connections, placeShape } from '../sim/pipeline/grid.ts';
import type { Build, GridKind, Placement } from '../sim/pipeline/types.ts';
import { GRID_NAMES } from './kinds.ts';
import { CELL, ModuleShape } from './module-art.tsx';

/** Room around the grid, so edge outlines aren't cut off. */
export const MARGIN = 4;

export interface Zoom {
  scale: number;
  /** Offset in drawing units. */
  x: number;
  y: number;
}

export interface Ghost {
  placement: Placement;
  ok: boolean;
}

interface GridViewProps {
  kind: GridKind;
  build: Build;
  selected: string | null;
  /** The module being dragged is drawn as a ghost instead. */
  hidden: string | null;
  ghost: Ghost | null;
  /** How upgraded a module is, or null if it never can be. */
  gradeOf(module: ModuleId): number | null;
  zoom: Zoom;
  svgRef: RefObject<SVGSVGElement | null>;
  contentRef: RefObject<SVGGElement | null>;
  onPressGrid(event: TargetedPointerEvent<SVGSVGElement>): void;
  onPressModule(placement: Placement, event: TargetedPointerEvent<SVGGElement>): void;
  onFocusModule(placement: Placement): void;
}

export function GridView(props: GridViewProps) {
  const { kind, build, selected, hidden, ghost, gradeOf, zoom } = props;
  const width = build.width * CELL;
  const height = build.height * CELL;
  const nodes = compileGrid(build, MODULES);
  const chosen = nodes.find((n) => n.placement.id === selected && n.placement.id !== hidden);

  return (
    <svg
      ref={props.svgRef}
      class="grid"
      viewBox={`${-MARGIN} ${-MARGIN} ${width + MARGIN * 2} ${height + MARGIN * 2}`}
      role="group"
      aria-label={GRID_NAMES[kind]}
      onPointerDown={props.onPressGrid}
    >
      <g ref={props.contentRef} transform={`translate(${zoom.x} ${zoom.y}) scale(${zoom.scale})`}>
        <rect class="grid-floor" width={width} height={height} />
        <path class="grid-lines" d={gridLines(build)} />
        {nodes.map((node) => {
          const { placement, shape } = node;
          if (placement.id === hidden) return null;
          const grade = gradeOf(placement.module as ModuleId);
          const corner = shape.cells.reduce((a, b) => (b.y < a.y || (b.y === a.y && b.x < a.x) ? b : a));
          return (
            <g
              key={placement.id}
              class="placed"
              role="button"
              tabIndex={0}
              aria-label={`${node.def.name}, column ${placement.x + 1}, row ${placement.y + 1}`}
              aria-pressed={placement.id === selected}
              data-module={placement.module}
              onPointerDown={(e) => props.onPressModule(placement, e)}
              onFocus={() => props.onFocusModule(placement)}
            >
              <ModuleShape
                module={placement.module}
                shape={shape}
                rotation={placement.rotation}
                connected={connections(node)}
                openExits={kind === 'shield'}
              />
              {grade !== null && tierOf(grade) !== 'common' && (
                <path class={`tier-mark tier-${tierOf(grade)}`} d="M6 6h9l-9 9z" transform={`translate(${corner.x * CELL} ${corner.y * CELL})`} />
              )}
            </g>
          );
        })}
        {chosen && (
          <g class="selection" aria-hidden="true">
            {chosen.shape.cells.map((c) => (
              <rect key={`${c.x},${c.y}`} x={c.x * CELL} y={c.y * CELL} width={CELL} height={CELL} />
            ))}
          </g>
        )}
        {ghost && (
          <g class="ghost" data-testid="ghost" data-ok={ghost.ok}>
            <ModuleShape
              module={ghost.placement.module}
              shape={placeShape(MODULES[ghost.placement.module as ModuleId], ghost.placement)}
              rotation={ghost.placement.rotation}
              tone={ghost.ok ? 'good' : 'bad'}
            />
          </g>
        )}
      </g>
    </svg>
  );
}

export function gridLines({ width, height }: Build): string {
  let path = '';
  for (let x = 0; x <= width; x++) path += `M${x * CELL} 0V${height * CELL}`;
  for (let y = 0; y <= height; y++) path += `M0 ${y * CELL}H${width * CELL}`;
  return path;
}
