import type { ComponentChildren, TargetedPointerEvent } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { benchTest, type BenchResult, type ShieldBenchResult, shieldTest } from '../sim/bench.ts';
import { copies, type Loot, owned, placedCount, type Shortage, shortages, wear } from '../sim/collection.ts';
import { zoneOf } from '../sim/content/loot.ts';
import { MODULES, type ModuleId } from '../sim/content/modules.ts';
import { STARTER_SHIELDS, STARTERS } from '../sim/content/starters.ts';
import { SUITS } from '../sim/content/tuning.ts';
import { firstFreeSpot, resizeGrid, rotateInPlace } from '../sim/pipeline/arrange.ts';
import { hundredths } from '../sim/pipeline/graded.ts';
import { buildLoad, checkPlacement, layoutWarnings, type Load, placeShape } from '../sim/pipeline/grid.ts';
import type { Build, GridKind, Placement, Rotation, Suit } from '../sim/pipeline/types.ts';
import { DebugScreen } from './DebugScreen.tsx';
import { BuildsDialog, type SuitId, UpgradesDialog } from './Dialogs.tsx';
import { createEditor, edit, freshId } from './editor.ts';
import { GridView, type Ghost, type Zoom } from './GridView.tsx';
import { ExpeditionScreen } from './ExpeditionScreen.tsx';
import { HordeScreen } from './HordeScreen.tsx';
import { CELL, ModuleShape } from './module-art.tsx';
import { Palette } from './Palette.tsx';
import { BenchPanel, Inspector, percent, ShieldPanel } from './Panels.tsx';
import { RangeScreen } from './RangeScreen.tsx';
import { type Builds, loadLabGrade, loadLoot, loadWork, type Mode, NO_SHIELD, saveLabGrade, saveLoot, saveWork } from './storage.ts';
import { Tool, usePress } from './Tool.tsx';
import { Workshop } from './Workshop.tsx';

/** Fingers wobble, so a press must move this far before it counts as a drag. */
const DRAG_DISTANCE = { mouse: 4, touch: 10 };
/** How far above a finger the module is held, so it stays visible. */
const TOUCH_LIFT = 56;
const MAX_ZOOM = 4;
const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };
const NOTICE_TIME = 3500;
/** Two presses on a module within this many milliseconds turn it. */
const DOUBLE_PRESS = 400;

/** Matches the style sheet. */
const UPRIGHT_PHONE = '(max-width: 700px) and (orientation: portrait)';

type Tab = 'modules' | 'details' | 'results';

interface Point {
  x: number;
  y: number;
}

interface Drag {
  pointerId: number;
  touch: boolean;
  placement: Placement;
  isNew: boolean;
  /** From the module's corner to where it is held, in cells. */
  grab: Point;
  start: Point;
  at: Point;
  moved: boolean;
}

function middleOf(module: string, rotation: Rotation): Point {
  const { cells } = placeShape(MODULES[module as ModuleId], { x: 0, y: 0, rotation });
  return {
    x: (Math.max(...cells.map((c) => c.x)) + 1) / 2,
    y: (Math.max(...cells.map((c) => c.y)) + 1) / 2,
  };
}

/** Shrinks towards the bottom of the screen, or the lowest rows would be out of reach. */
function touchLift(y: number): number {
  return TOUCH_LIFT * Math.max(0, Math.min(1, (innerHeight - y) / (TOUCH_LIFT * 2)));
}

function useMedia(query: string): boolean {
  const [media] = useState(() => matchMedia(query));
  const [matches, setMatches] = useState(media.matches);
  useEffect(() => {
    const update = () => setMatches(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return matches;
}

const plural = (module: ModuleId) => `${MODULES[module].name}s`;

function describe(short: readonly Shortage[]): string {
  if (short.length === 0) return '';
  return `Needs ${short.map(({ module, count }) => `${count} more ${count === 1 ? MODULES[module].name : plural(module)}`).join(', ')}`;
}

const addLoads = (a: Load, b: Load): Load => ({
  weight: hundredths(a.weight + b.weight),
  idlePower: hundredths(a.idlePower + b.idlePower),
});

function turned(rotation: Rotation): Rotation {
  return ((rotation + 1) % 4) as Rotation;
}

interface BuilderProps {
  mode: Mode;
  onMode(mode: Mode): void;
}

/** What you wear the first time. The starting set has everything it needs. */
function firstBuilds(mode: Mode): Builds {
  return { gun: STARTERS[0].build, shield: mode === 'gear' ? STARTER_SHIELDS[0].build : NO_SHIELD };
}

export function Builder({ mode, onMode }: BuilderProps) {
  const [work] = useState(() => loadWork(mode) ?? { builds: firstBuilds(mode), suit: { ...SUITS.early } });
  const [loot, setLoot] = useState(loadLoot);
  /** Which grid is open. Everything on screen but the suit's limits belongs to it. */
  const [kind, setKind] = useState<GridKind>('gun');
  const [gun, changeGun] = useReducer(edit, work.builds.gun, createEditor);
  const [shield, changeShield] = useReducer(edit, work.builds.shield, createEditor);
  const change = { gun: changeGun, shield: changeShield };
  const editor = { gun, shield }[kind];
  const dispatch = change[kind];
  const builds = useMemo<Builds>(() => ({ gun: gun.build, shield: shield.build }), [gun.build, shield.build]);
  const [labGrade, setLabGrade] = useState(loadLabGrade);
  /** These builds with the copies you would wear, upgrades and all. */
  const dress = (next: Builds): Builds => {
    if (mode === 'gear') return wear(loot, next);
    const level = (b: Build): Build => ({
      ...b,
      placements: b.placements.map((p) => (zoneOf(p.module as ModuleId) < 0 ? p : { ...p, grade: labGrade })),
    });
    return { gun: level(next.gun), shield: level(next.shield) };
  };
  const worn = useMemo(() => dress(builds), [builds, loot, labGrade]);
  const [suit, setSuit] = useState<Suit>(work.suit);
  const [drag, showDrag] = useState<Drag | null>(null);
  const [armed, setArmed] = useState<{ module: ModuleId; rotation: Rotation } | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  const [bench, setBench] = useState<BenchResult | null>(null);
  const [shieldBench, setShieldBench] = useState<ShieldBenchResult | null>(null);
  // Anyone who was here before there was gear to own will wonder where their work went.
  const [notice, setNotice] = useState(() => (mode === 'gear' && !loadWork('gear') && loadWork('lab') ? 'Your earlier builds are in the test lab, under Builds' : ''));
  const [screen, setScreen] = useState<'range' | 'horde' | 'expedition' | 'debug' | null>(null);
  /** What phones show beside or below the grid. Larger screens show everything. */
  const [openTab, setTab] = useState<Tab>('modules');
  const [dialog, setDialog] = useState<'upgrades' | 'builds' | null>(null);
  /** The module to upgrade, if the workshop was opened for one. */
  const [improving, setImproving] = useState<ModuleId | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const contentRef = useRef<SVGGElement>(null);

  const { build, selected } = editor;
  const chosen = build.placements.find((p) => p.id === selected) ?? null;
  const upright = useMedia(UPRIGHT_PHONE);
  let tab = openTab === 'details' && !chosen ? 'modules' : openTab;
  // Held sideways, the modules are always in view and need no tab.
  if (tab === 'modules' && !upright) tab = 'results';
  const otherKind = kind === 'gun' ? 'shield' : 'gun';
  const other = builds[otherKind];
  /** Weight and power are shared, so the other grid's modules count too. */
  const otherLoad = useMemo(() => buildLoad(worn[otherKind], MODULES), [worn, kind]);
  /** Copies you could still place. The lab never runs out. */
  const left = (module: ModuleId) => (mode === 'lab' ? Infinity : owned(loot, module) - placedCount(module, [build, other]));
  /** How upgraded the next copy to be placed is. The best go first. */
  const nextGrade = (module: ModuleId): number => {
    if (mode === 'lab') return zoneOf(module) < 0 ? 0 : labGrade;
    const mine = copies(loot, module);
    return mine[Math.min(mine.length - 1, placedCount(module, [build, other]))] ?? 0;
  };
  /** What you would need to wear this along with the other grid, or nothing if you have it all. */
  const lacking = (next: Build): string => (mode === 'lab' ? '' : describe(shortages(loot, [next, other])));
  const load = addLoads(buildLoad(worn[kind], MODULES), otherLoad);
  const warnings = useMemo(() => {
    const list = layoutWarnings(build, MODULES, kind);
    if (load.weight > suit.weightCap) list.unshift({ placementId: null, message: 'Too heavy for this suit' });
    if (load.idlePower > suit.idlePowerCap) list.unshift({ placementId: null, message: 'Needs more power than this suit has' });
    const short = lacking(build);
    if (short) list.unshift({ placementId: null, message: short });
    return list;
  }, [worn, kind, suit]);

  // Saved along with the edit itself, so closing the page straight after loses nothing.
  useLayoutEffect(() => saveWork(mode, builds, suit), [builds, suit]);

  useEffect(() => {
    // Let the edit appear before spending time on the test.
    const timer = setTimeout(() => setBench(benchTest(worn.gun, MODULES, suit)), 30);
    return () => clearTimeout(timer);
  }, [worn, suit]);

  useEffect(() => {
    // Only shown on the shield's tab.
    if (kind !== 'shield' || builds.shield.placements.length === 0) return;
    const timer = setTimeout(() => setShieldBench(shieldTest(worn.shield, worn.gun, MODULES, suit)), 30);
    return () => clearTimeout(timer);
  }, [worn, suit, kind]);

  // A zoomed view of the old grid could leave the new one out of sight.
  useLayoutEffect(() => setZoom(NO_ZOOM), [kind, build.width, build.height]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), NOTICE_TIME);
    return () => clearTimeout(timer);
  }, [notice]);

  /** Screen position to grid position, in cells. */
  const toCells = useCallback((p: Point): Point => {
    const matrix = contentRef.current!.getScreenCTM()!.inverse();
    const at = new DOMPoint(p.x, p.y).matrixTransform(matrix);
    return { x: at.x / CELL, y: at.y / CELL };
  }, []);

  const check = (placement: Placement): { ok: true } | { ok: false; message: string } => {
    const module = placement.module as ModuleId;
    const isNew = !build.placements.some((p) => p.id === placement.id);
    if (isNew && left(module) <= 0) return { ok: false, message: allPlaced(module) };
    return checkPlacement(worn[kind], isNew ? { ...placement, grade: nextGrade(module) } : placement, MODULES, suit, otherLoad);
  };

  const allPlaced = (module: ModuleId) => {
    const count = owned(loot, module);
    return count === 1 ? `Your only ${MODULES[module].name} is in use` : `All ${count} of your ${plural(module)} are in use`;
  };

  /** Where a held module would land, or null when it is away from the grid. */
  const landing = (placement: Placement, grab: Point, at: Point): Ghost | null => {
    const cell = toCells(at);
    const frame = svgRef.current!.getBoundingClientRect();
    const inFrame = at.x >= frame.left && at.x <= frame.right && at.y >= frame.top && at.y <= frame.bottom;
    if (!inFrame || cell.x < 0 || cell.y < 0 || cell.x > build.width || cell.y > build.height) return null;
    const { cells } = placeShape(MODULES[placement.module as ModuleId], { ...placement, x: 0, y: 0 });
    // Holding a module near the edge should still place it fully inside.
    const keepInside = (value: number, size: number, axis: 'x' | 'y') =>
      Math.max(0, Math.min(size - 1 - Math.max(...cells.map((c) => c[axis])), Math.round(value)));
    const spot = {
      ...placement,
      x: keepInside(cell.x - grab.x, build.width, 'x'),
      y: keepInside(cell.y - grab.y, build.height, 'y'),
    };
    return { placement: spot, ok: check(spot).ok };
  };

  const heldAt = (d: Drag): Point => ({ x: d.at.x, y: d.at.y - (d.touch ? touchLift(d.at.y) : 0) });

  const place = (placement: Placement) => {
    const result = check(placement);
    const isNew = !build.placements.some((p) => p.id === placement.id);
    if (result.ok) dispatch({ type: 'put', placement });
    else setNotice(result.message);
    // That was the last one, so there is nothing more to place.
    if (result.ok && isNew && left(placement.module as ModuleId) === 1) setArmed(null);
    return result.ok;
  };

  /** A module taken off here can be in the other grid by now, so there may be no going back. */
  const travel = (type: 'undo' | 'redo') => {
    const short = lacking(edit(editor, { type }).build);
    if (short && short !== lacking(build)) setNotice(`Can't ${type}. ${short}`);
    else dispatch({ type });
  };

  const armedPlacement = (a: { module: ModuleId; rotation: Rotation }): Placement => ({
    id: freshId(build),
    ...a,
    x: 0,
    y: 0,
  });

  // A quick click can end before the next render, so the ref is the truth and state follows it.
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (next: Drag | null) => {
    dragRef.current = next;
    showDrag(next);
  };
  const lastPress = useRef<{ id: string; at: number } | null>(null);
  const finishDrag = useRef<(d: Drag) => void>(() => {});
  finishDrag.current = (d) => {
    if (!d.moved) {
      if (d.isNew) {
        const module = d.placement.module as ModuleId;
        dispatch({ type: 'select', id: null });
        setArmed((a) => (a?.module === module ? null : { module, rotation: 0 }));
      } else {
        const { id } = d.placement;
        const now = performance.now();
        const again = lastPress.current?.id === id && now - lastPress.current.at < DOUBLE_PRESS;
        // Forgotten once used, so a third press starts a new pair.
        lastPress.current = again ? null : { id, at: now };
        dispatch({ type: 'select', id });
        if (again) turn(d.placement);
      }
      return;
    }
    const spot = landing(d.placement, d.grab, heldAt(d));
    if (spot) place(spot.placement);
    else if (!d.isNew && document.elementFromPoint(d.at.x, d.at.y)?.closest('.palette')) {
      dispatch({ type: 'remove', id: d.placement.id });
    }
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      const at = { x: e.clientX, y: e.clientY };
      const far = Math.hypot(at.x - d.start.x, at.y - d.start.y) >= DRAG_DISTANCE[d.touch ? 'touch' : 'mouse'];
      setDrag({ ...d, at, moved: d.moved || far });
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      setDrag(null);
      finishDrag.current({ ...d, at: { x: e.clientX, y: e.clientY } });
    };
    // The browser cancels the pointer when it decides a touch is scrolling the module list.
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === dragRef.current?.pointerId) setDrag(null);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    return () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', cancel);
    };
  }, []);

  const startDrag = (e: TargetedPointerEvent<Element>, placement: Placement, isNew: boolean) => {
    if (e.button !== 0 || dragRef.current) return;
    const at = { x: e.clientX, y: e.clientY };
    const cell = toCells(at);
    const grab = isNew
      ? middleOf(placement.module, placement.rotation)
      : { x: cell.x - placement.x, y: cell.y - placement.y };
    const touch = e.pointerType !== 'mouse';
    setDrag({ pointerId: e.pointerId, touch, placement, isNew, grab, start: at, at, moved: false });
  };

  const pressPalette = (module: ModuleId, e: TargetedPointerEvent<HTMLElement>) => {
    if (left(module) <= 0) return setNotice(allPlaced(module));
    startDrag(e, { id: freshId(build), module, x: 0, y: 0, rotation: 0 }, true);
  };

  const pressModule = (placement: Placement, e: TargetedPointerEvent<SVGGElement>) => {
    if (touches.current.size > 0) return; // The second finger of a pinch.
    setArmed(null);
    startDrag(e, placement, false);
  };

  const addFromKeyboard = (module: ModuleId) => {
    if (left(module) <= 0) return setNotice(allPlaced(module));
    const base = { id: freshId(build), module, rotation: 0 as Rotation };
    const next = { ...base, grade: nextGrade(module) };
    const spot = firstFreeSpot({ build: worn[kind], catalog: MODULES, suit, otherLoad }, next);
    if (spot) {
      dispatch({ type: 'put', placement: { ...base, x: spot.x, y: spot.y } });
      return;
    }
    // Room is not the only limit, so ask why the corner was refused.
    const result = checkPlacement({ ...build, placements: [] }, { ...next, x: 0, y: 0 }, MODULES, suit, load);
    setNotice(result.ok ? `There is no room for ${MODULES[module].name}` : result.message);
  };

  const turn = (placement: Placement): Placement | null => {
    const next = rotateInPlace({ build, catalog: MODULES, suit, otherLoad }, placement);
    if (next) dispatch({ type: 'put', placement: next });
    else setNotice(`There is no room to turn ${MODULES[placement.module as ModuleId].name}`);
    return next;
  };

  const rotate = () => {
    if (drag) {
      const rotation = turned(drag.placement.rotation);
      setDrag({ ...drag, placement: { ...drag.placement, rotation }, grab: middleOf(drag.placement.module, rotation) });
    } else if (chosen) {
      const next = turn(chosen);
      // Just placed from the list, so any more copies should match it.
      if (armed && next) setArmed({ ...armed, rotation: next.rotation });
    } else if (armed) {
      setArmed({ ...armed, rotation: turned(armed.rotation) });
    }
  };

  const open = (next: GridKind) => {
    if (next === kind) return;
    setDrag(null);
    setArmed(null);
    setNotice('');
    lastPress.current = null;
    setKind(next);
  };

  const remove = () => chosen && dispatch({ type: 'remove', id: chosen.id });

  // Zooming and panning. One finger pans once zoomed in; two fingers zoom and pan.
  const touches = useRef(new Map<number, Point>());
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const zoomAround = (from: Point, to: Point, factor: number) => {
    const svg = svgRef.current!;
    const inverse = svg.getScreenCTM()!.inverse();
    const a = new DOMPoint(from.x, from.y).matrixTransform(inverse);
    const b = new DOMPoint(to.x, to.y).matrixTransform(inverse);
    const old = zoomRef.current;
    const scale = Math.max(1, Math.min(MAX_ZOOM, old.scale * factor));
    const ratio = scale / old.scale;
    // Never let the grid drift out of view.
    const limit = (value: number, size: number) => Math.max(size * (1 - scale), Math.min(0, value));
    const next = {
      scale,
      x: limit(b.x - (a.x - old.x) * ratio, build.width * CELL),
      y: limit(b.y - (a.y - old.y) * ratio, build.height * CELL),
    };
    zoomRef.current = next;
    setZoom(next);
  };
  const zoomAroundRef = useRef(zoomAround);
  zoomAroundRef.current = zoomAround;

  const pressGrid = (e: TargetedPointerEvent<SVGSVGElement>) => {
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 2) {
      setDrag(null);
      return;
    }
    if (dragRef.current || (e.target as Element).closest('.placed')) return;
    if (armed && e.button === 0) {
      const spot = landing(armedPlacement(armed), middleOf(armed.module, armed.rotation), { x: e.clientX, y: e.clientY });
      if (spot) place(spot.placement);
    } else {
      dispatch({ type: 'select', id: null });
    }
  };

  useEffect(() => {
    const svg = svgRef.current!;
    const move = (e: PointerEvent) => {
      const before = touches.current.get(e.pointerId);
      if (!before) return;
      const now = { x: e.clientX, y: e.clientY };
      touches.current.set(e.pointerId, now);
      if (dragRef.current) return;
      const other = [...touches.current].find(([id]) => id !== e.pointerId)?.[1];
      if (!other) {
        if (zoomRef.current.scale > 1) zoomAroundRef.current(before, now, 1);
        return;
      }
      const middle = (p: Point) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
      const gap = (p: Point) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      zoomAroundRef.current(middle(before), middle(now), gap(now) / gap(before));
    };
    const end = (e: PointerEvent) => void touches.current.delete(e.pointerId);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const at = { x: e.clientX, y: e.clientY };
      zoomAroundRef.current(at, at, Math.exp(-e.deltaY * 0.0015));
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      svg.removeEventListener('wheel', wheel);
    };
  }, []);

  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e) => {
    // The page knows a dialog has closed slightly before this component does.
    const dialogOpen = document.querySelector('dialog[open]') !== null;
    if (dialogOpen || screen || (e.target as Element).closest?.('input')) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') travel(e.shiftKey ? 'redo' : 'undo');
      else if (key === 'y') travel('redo');
      else return;
      e.preventDefault();
      return;
    }
    const nudge = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (key === 'r') rotate();
    else if (key === 'delete' || key === 'backspace') remove();
    else if (key === 'escape') {
      setDrag(null);
      setArmed(null);
      dispatch({ type: 'select', id: null });
    } else if (nudge && chosen && !drag) place({ ...chosen, x: chosen.x + nudge[0], y: chosen.y + nudge[1] });
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey.current(e);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  const held = drag?.moved ? drag : null;
  let ghost: Ghost | null = null;
  if (held) ghost = landing(held.placement, held.grab, heldAt(held));
  else if (armed && hover) ghost = landing(armedPlacement(armed), middleOf(armed.module, armed.rotation), hover);

  const shownShield = builds.shield.placements.length > 0 ? shieldBench : null;
  let hint = notice;
  if (ghost && !ghost.ok) {
    const result = check(ghost.placement);
    if (!result.ok) hint = result.message;
  }
  if (!hint && armed) hint = `Tap the grid to place ${MODULES[armed.module].name}`;

  const keep = (next: Loot): boolean => {
    setLoot(next);
    return saveLoot(next);
  };

  const panel = {
    build,
    suit,
    warnings,
    onFight: () => setScreen('horde'),
    onSelect: (id: string) => dispatch({ type: 'select', id }),
  };

  return (
    <>
      <div inert={screen !== null} data-tab={tab} class={`builder ${held ? 'is-dragging' : ''} ${held && !held.isNew ? 'is-removing' : ''}`}>
        <header class="top">
          <h1 class="unseen">Gun and shield builder</h1>
          <div class="kinds" role="group" aria-label="What to build">
            <TabButton active={kind === 'gun'} onPress={() => open('gun')}>
              Gun
            </TabButton>
            <TabButton active={kind === 'shield'} onPress={() => open('shield')}>
              Shield
            </TabButton>
          </div>
          <p class="hint" role="status">
            {hint}
          </p>
          <Meter label="Weight" value={load.weight} cap={suit.weightCap} />
          <Meter label="Power" value={load.idlePower} cap={suit.idlePowerCap} />
          <button
            type="button"
            onClick={() => {
              setImproving(null);
              setDialog('upgrades');
            }}
          >
            Upgrades
          </button>
          <button type="button" onClick={() => setDialog('builds')}>
            Builds
          </button>
          <button type="button" onClick={() => setScreen('range')}>
            Test fire
          </button>
          <button type="button" class="primary" onClick={() => setScreen('expedition')}>
            {mode === 'lab' ? 'Practice' : 'Explore'}
          </button>
        </header>

        <Palette
          kind={kind}
          left={left}
          nextGrade={nextGrade}
          owned={(module) => mode === 'lab' || owned(loot, module) > 0}
          armed={armed?.module ?? null}
          removing={held !== null && !held.isNew}
          onPress={pressPalette}
          onKeyboardAdd={addFromKeyboard}
        />

        <main>
          <div
            class="grid-frame"
            onPointerMove={(e) => e.pointerType === 'mouse' && setHover({ x: e.clientX, y: e.clientY })}
            onPointerLeave={() => setHover(null)}
          >
            <GridView
              kind={kind}
              build={build}
              selected={selected}
              hidden={held && !held.isNew ? held.placement.id : null}
              ghost={ghost}
              zoom={zoom}
              svgRef={svgRef}
              contentRef={contentRef}
              onPressGrid={pressGrid}
              onPressModule={pressModule}
              onFocusModule={(p) => !dragRef.current && !armed && dispatch({ type: 'select', id: p.id })}
            />
          </div>
          <div class="tools" role="toolbar" aria-label="Edit">
            <Tool label="Undo" icon="M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2" disabled={editor.past.length === 0} onPress={() => travel('undo')} />
            <Tool label="Redo" icon="M15 7l5 5-5 5M20 12H10a5 5 0 0 0 0 10h2" disabled={editor.future.length === 0} onPress={() => travel('redo')} />
            <Tool label="Rotate" icon="M19 12a7 7 0 1 1-2-5M17 2v5h-5" disabled={!drag && !armed && !chosen} onPress={rotate} />
            <Tool label="Remove" icon="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" disabled={!chosen} onPress={remove} />
            {zoom.scale > 1 && <Tool label="Fit" icon="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" onPress={() => setZoom(NO_ZOOM)} />}
          </div>
        </main>

        <div class="tabs" role="group" aria-label="Show">
          <TabButton class="upright-only" active={tab === 'modules'} onPress={() => setTab('modules')}>
            Modules
          </TabButton>
          <TabButton active={tab === 'details'} disabled={!chosen} onPress={() => setTab('details')}>
            Details
          </TabButton>
          <TabButton active={tab === 'results'} onPress={() => setTab('results')}>
            <span class="tab-name">Results </span>
            {kind === 'gun' ? <b>{bench ? Math.round(bench.damagePerSecond) : 0}</b> : <b>{percent(shownShield?.stopped ?? 0)}</b>}
            <span class="tab-unit">{kind === 'gun' ? ' damage/s' : ' blocked'}</span>
            {warnings.length > 0 && <i title="Has problems">!</i>}
          </TabButton>
        </div>

        <aside>
          {chosen && (
            <Inspector
              placement={worn[kind].placements.find((p) => p.id === chosen.id) ?? chosen}
              onConfigure={(config) => dispatch({ type: 'configure', id: chosen.id, config })}
              onUpgrade={
                mode === 'gear' && zoneOf(chosen.module as ModuleId) >= 0
                  ? () => {
                      setImproving(chosen.module as ModuleId);
                      setDialog('upgrades');
                    }
                  : undefined
              }
            />
          )}
          {kind === 'gun' ? (
            <BenchPanel bench={bench} onWatch={() => setScreen('debug')} {...panel} />
          ) : (
            <ShieldPanel bench={shownShield} {...panel} />
          )}
        </aside>

        {held && !ghost && <Floating drag={held} at={heldAt(held)} cell={(contentRef.current?.getScreenCTM()?.a ?? 1) * CELL} />}

        {dialog === 'upgrades' && (
          <UpgradesDialog
            mode={mode}
            workshop={
              mode === 'gear' && <Workshop loot={loot} placed={(module) => placedCount(module, [build, other])} first={improving} onLoot={keep} />
            }
            labGrade={labGrade}
            onLabGrade={(grade) => {
              setLabGrade(grade);
              saveLabGrade(grade);
            }}
            suit={suit}
            builds={builds}
            onChange={setSuit}
            onResize={(which, next) => change[which]({ type: 'load', build: next })}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog === 'builds' && (
          <BuildsDialog
            kind={kind}
            build={build}
            mode={mode}
            onMode={onMode}
            lacking={lacking}
            onClose={() => setDialog(null)}
            onLoad={(next: Build, name, suitId) => {
              const dressed = dress({ ...builds, [kind]: next });
              const both = addLoads(buildLoad(dressed.gun, MODULES), buildLoad(dressed.shield, MODULES));
              const carries = (s: Suit) => both.weight <= s.weightCap && both.idlePower <= s.idlePowerCap;
              const weak = !carries(suit);
              if (suitId && weak) {
                const stages = Object.keys(SUITS) as SuitId[];
                const enough = stages.slice(stages.indexOf(suitId)).find((id) => carries(SUITS[id])) ?? 'late';
                setSuit({ ...SUITS[enough] });
              }
              // Keep the grid you have if it fits, or take the one it came with.
              const fitted = resizeGrid(next, build, MODULES);
              dispatch({ type: 'load', build: fitted ?? next });
              setArmed(null);
              setDialog(null);
              const extras = [suitId && weak && 'suit', !fitted && 'grid'].filter(Boolean).join(' and ');
              setNotice(`Loaded ${name}${extras && ` and the ${extras} it needs`}`);
            }}
          />
        )}
      </div>
      {screen === 'range' && (
        <RangeScreen loadout={worn} suit={suit} bench={bench} onLeave={() => setScreen(null)} onFight={() => setScreen('horde')} />
      )}
      {screen === 'horde' && <HordeScreen loadout={worn} suit={suit} bench={bench} onLeave={() => setScreen(null)} />}
      {screen === 'expedition' && (
        <ExpeditionScreen
          loadout={worn}
          suit={suit}
          loot={loot}
          practice={mode === 'lab'}
          onLoot={keep}
          onLeave={() => setScreen(null)}
        />
      )}
      {screen === 'debug' && <DebugScreen build={worn.gun} suit={suit} onLeave={() => setScreen(null)} />}
    </>
  );
}

interface TabButtonProps {
  class?: string;
  active: boolean;
  disabled?: boolean;
  onPress(): void;
  children: ComponentChildren;
}

function TabButton({ class: extra, active, disabled, onPress, children }: TabButtonProps) {
  return (
    <button type="button" class={extra} aria-pressed={active} disabled={disabled} {...usePress(onPress)}>
      {children}
    </button>
  );
}

function Meter({ label, value: exact, cap }: { label: string; value: number; cap: number }) {
  // Rounded up, so it never looks as if a build that is too heavy would fit.
  const value = Math.ceil(exact * 10) / 10;
  return (
    <div class={`meter ${value > cap ? 'over' : ''}`} role="group" aria-label={`${label}: ${value} of ${cap}`}>
      <span>
        {label} <b>{value}</b>/{cap}
      </span>
      <i style={{ width: `${Math.min(100, (value / cap) * 100)}%` }} />
    </div>
  );
}

/** What you are carrying while it is away from the grid. */
function Floating({ drag, at, cell }: { drag: Drag; at: Point; cell: number }) {
  const { module, rotation } = drag.placement;
  const shape = placeShape(MODULES[module as ModuleId], { x: 0, y: 0, rotation });
  return (
    <svg class="floating" style={{ left: `${at.x - drag.grab.x * cell}px`, top: `${at.y - drag.grab.y * cell}px` }} width={cell * 3} height={cell * 3} viewBox={`0 0 ${CELL * 3} ${CELL * 3}`}>
      <ModuleShape module={module} shape={shape} rotation={rotation} />
    </svg>
  );
}
