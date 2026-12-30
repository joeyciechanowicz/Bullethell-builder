import { MODULES } from '../sim/content/modules.ts';
import { resizeGrid } from '../sim/pipeline/arrange.ts';
import type { Build, GridSize, ModuleConfig, Placement } from '../sim/pipeline/types.ts';

const HISTORY_LIMIT = 200;

/** The gun being edited, what is selected, and every step needed to undo or redo. */
export interface Editor {
  build: Build;
  selected: string | null;
  past: Build[];
  future: Build[];
}

export type EditorAction =
  | { type: 'put'; placement: Placement }
  | { type: 'remove'; id: string }
  | { type: 'configure'; id: string; config: ModuleConfig }
  | { type: 'load'; build: Build }
  /** A bigger grid, for good, so undoing goes back to earlier builds but not to the old grid. */
  | { type: 'grow'; size: GridSize }
  | { type: 'select'; id: string | null }
  | { type: 'undo' }
  | { type: 'redo' };

export function createEditor(build: Build): Editor {
  return { build, selected: null, past: [], future: [] };
}

export function edit(state: Editor, action: EditorAction): Editor {
  const { build } = state;
  switch (action.type) {
    case 'put': {
      const { placement } = action;
      const old = build.placements.find((p) => p.id === placement.id);
      if (old && old.x === placement.x && old.y === placement.y && old.rotation === placement.rotation) {
        return { ...state, selected: placement.id };
      }
      const placements = old
        ? build.placements.map((p) => (p === old ? placement : p))
        : [...build.placements, placement];
      return change(state, { ...build, placements }, placement.id);
    }
    case 'remove':
      return change(state, { ...build, placements: build.placements.filter((p) => p.id !== action.id) }, null);
    case 'configure': {
      const placements = build.placements.map((p) => (p.id === action.id ? { ...p, config: action.config } : p));
      return change(state, { ...build, placements }, action.id);
    }
    case 'load':
      return change(state, action.build, null);
    case 'grow': {
      const grown = (b: Build) => resizeGrid(b, action.size, MODULES) ?? b;
      return { ...state, build: grown(build), past: state.past.map(grown), future: state.future.map(grown) };
    }
    case 'select':
      return { ...state, selected: action.id };
    case 'undo': {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return {
        build: previous,
        selected: stillThere(previous, state.selected),
        past: state.past.slice(0, -1),
        future: [build, ...state.future],
      };
    }
    case 'redo': {
      const [next, ...future] = state.future;
      if (!next) return state;
      return { build: next, selected: stillThere(next, state.selected), past: [...state.past, build], future };
    }
  }
}

function change(state: Editor, build: Build, selected: string | null): Editor {
  return { build, selected, past: [...state.past, state.build].slice(-HISTORY_LIMIT), future: [] };
}

function stillThere(build: Build, id: string | null): string | null {
  return build.placements.some((p) => p.id === id) ? id : null;
}

/** An id no module in this build uses. */
export function freshId(build: Build): string {
  const used = build.placements.map((p) => Number(/^m(\d+)$/.exec(p.id)?.[1] ?? 0));
  return `m${Math.max(0, ...used) + 1}`;
}
