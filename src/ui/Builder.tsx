import type { ComponentChildren, TargetedPointerEvent } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { sound } from '../audio/player.ts';
import { benchTest, type BenchResult, type ShieldBenchResult, shieldTest } from '../sim/bench.ts';
import { addTrait, gradeIn, type Loot, missing, owned, readyUpgrades, resetTraits, wear } from '../sim/collection.ts';
import { isLootModule } from '../sim/content/levels.ts';
import { isLegendary, LEGENDARIES, MODULES, type ModuleId } from '../sim/content/modules.ts';
import { FIRST_GUN } from '../sim/content/starters.ts';
import { traitName } from '../sim/content/traits.ts';
import { GRID_SIZES, SUITS } from '../sim/content/tuning.ts';
import { gridAt, suitAt, SUIT_STEP } from '../sim/content/suit-parts.ts';
import { firstFreeSpot, resizeGrid, rotateInPlace } from '../sim/pipeline/arrange.ts';
import { hundredths } from '../sim/pipeline/graded.ts';
import { buildLoad, checkPlacement, compileGrid, helpFor, layoutWarnings, type Load, placeShape } from '../sim/pipeline/grid.ts';
import type { Build, GridKind, Placement, Rotation, Suit } from '../sim/pipeline/types.ts';
import { DebugScreen } from './DebugScreen.tsx';
import { BuildsDialog, ReadyDot, sameSize, sizeText, type SuitId, UpgradesDialog } from './Dialogs.tsx';
import { createEditor, edit, freshId } from './editor.ts';
import { GridView, type Ghost, type Zoom } from './GridView.tsx';
import { ExpeditionScreen } from './ExpeditionScreen.tsx';
import { HordeScreen } from './HordeScreen.tsx';
import { CELL, ModuleShape } from './module-art.tsx';
import type { IconName } from '../icons.ts';
import { Icon } from './Icon.tsx';
import { KIND_NAMES } from './kinds.ts';
import { Palette } from './Palette.tsx';
import { BenchPanel, Inspector, percent, ShieldPanel } from './Panels.tsx';
import { RangeScreen } from './RangeScreen.tsx';
import { Shaper } from './Shaper.tsx';
import { SuitShop } from './SuitShop.tsx';
import { type Builds, loadLabGrade, loadLabTraits, loadGear, loadLoot, loadWork, type Mode, NO_SHIELD, saveLabGrade, saveLabTraits, saveLoot, saveWork } from '../storage/saves.ts';
import { Tool, usePress } from './Tool.tsx';
import { type Preview, Workshop } from './Workshop.tsx';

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

function describe(unfound: readonly ModuleId[]): string {
  return unfound.length === 0 ? '' : `Missing: ${unfound.map((module) => MODULES[module].name).join(', ')}`;
}

/** The lowest limit you can get that is enough. */
const limitFor = (needed: number, first: number): number => first + Math.ceil((needed - first) / SUIT_STEP) * SUIT_STEP;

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

/** Anyone from before there was gear to own, or suits to pay for, will wonder where their work went. */
function welcome(replaced: readonly GridKind[]): string {
  if (replaced.length > 0) return `Old ${replaced.map((kind) => KIND_NAMES[kind]).join(' and ')} moved to Builds`;
  return !loadWork('gear') && loadWork('lab') ? 'Old builds: see Builds, Test lab' : '';
}

/** In the lab everything is free, so nothing needs pointing out. */
const NOTHING_READY = { modules: false, legendary: false, suit: false };

export function Builder({ mode, onMode }: BuilderProps) {
  const [loot, setLoot] = useState(loadLoot);
  const [work] = useState(() => {
    if (mode === 'lab') return { suit: SUITS.early, notice: '', ...(loadWork('lab') ?? { builds: { gun: FIRST_GUN.build, shield: NO_SHIELD } }) };
    const { builds, replaced } = loadGear(loot);
    return { suit: SUITS.early, builds, notice: welcome(replaced) };
  });
  /** Which grid is open. Everything on screen but the suit's limits belongs to it. */
  const [kind, setKind] = useState<GridKind>('gun');
  const [gun, changeGun] = useReducer(edit, work.builds.gun, createEditor);
  const [shield, changeShield] = useReducer(edit, work.builds.shield, createEditor);
  const change = { gun: changeGun, shield: changeShield };
  const editor = { gun, shield }[kind];
  const dispatch = change[kind];
  const builds = useMemo<Builds>(() => ({ gun: gun.build, shield: shield.build }), [gun.build, shield.build]);
  const [labGrade, setLabGrade] = useState(loadLabGrade);
  const [labTraits, setLabTraits] = useState(loadLabTraits);
  /** How upgraded a module is. Null for conduits, which never are, and legendaries, which have traits. */
  const gradeOf = (module: ModuleId): number | null => (!isLootModule(module) ? null : mode === 'lab' ? labGrade : gradeIn(loot, module));
  const traitsOf = (module: ModuleId) => (mode === 'lab' ? labTraits : loot.traits)[module];
  const nameOf = (module: ModuleId): string => traitName(MODULES[module], traitsOf(module) ?? []);
  const asWorn = (p: Placement): Placement => ({ ...p, grade: gradeOf(p.module as ModuleId) ?? 0, traits: traitsOf(p.module as ModuleId) });
  /** These builds as you would wear them, upgrades and all. */
  const dress = (next: Builds): Builds => {
    if (mode === 'gear') return wear(loot, next);
    const level = (b: Build): Build => ({
      ...b,
      placements: b.placements.map(asWorn),
    });
    return { gun: level(next.gun), shield: level(next.shield) };
  };
  const worn = useMemo(() => dress(builds), [builds, loot, labGrade, labTraits]);
  const [labSuit, setLabSuit] = useState<Suit>(work.suit);
  const suit = useMemo(() => (mode === 'lab' ? labSuit : suitAt(loot.suit)), [labSuit, loot.suit]);
  const [drag, showDrag] = useState<Drag | null>(null);
  const [armed, setArmed] = useState<{ module: ModuleId; rotation: Rotation } | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  const [bench, setBench] = useState<BenchResult | null>(null);
  const [shieldBench, setShieldBench] = useState<ShieldBenchResult | null>(null);
  const [notice, setNotice] = useState(work.notice);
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
  /** What its neighbours do for the one you touched last. */
  const help = useMemo(() => {
    const nodes = compileGrid(worn[kind], MODULES);
    const node = nodes.find((n) => n.placement.id === selected);
    return node && helpFor(node, nodes.map((n) => n.def));
  }, [worn, kind, selected]);
  /** What the details are about: what you touched last, placed or not. */
  const inspected = chosen ?? (armed && { ...armed, id: '', x: 0, y: 0 });
  let tab = openTab === 'details' && !inspected ? 'modules' : openTab;
  // Held sideways, the modules are always in view and need no tab.
  if (tab === 'modules' && !upright) tab = 'results';
  const otherKind = kind === 'gun' ? 'shield' : 'gun';
  /** Weight and power are shared, so the other grid's modules count too. */
  const otherLoad = useMemo(() => buildLoad(worn[otherKind], MODULES), [worn, kind]);
  /** Whether there is no more of a legendary to place. */
  const usedUp = (module: ModuleId): boolean => build.placements.filter((p) => p.module === module).length >= (MODULES[module].most ?? Infinity);
  /** What you still need before you can use this, or nothing if you have it all. */
  const lacking = (next: Build): string => {
    if (mode === 'lab') return '';
    const mine = gridAt(loot.suit, kind);
    const enough = GRID_SIZES[kind].slice(loot.suit[kind]).find((size) => resizeGrid(next, size, MODULES)) ?? mine;
    const { weight, idlePower } = buildLoad({ ...next, placements: next.placements.map(asWorn) }, MODULES);
    const needs = [
      !sameSize(enough, mine) && `${sizeText(enough)} grid`,
      weight > suit.weightCap && `weight limit ${limitFor(weight, SUITS.early.weightCap)}`,
      idlePower > suit.idlePowerCap && `power limit ${limitFor(idlePower, SUITS.early.idlePowerCap)}`,
    ].filter(Boolean);
    return [describe(missing(loot, next)), needs.length > 0 && `Needs ${needs.join(', ')}`].filter(Boolean).join('. ');
  };
  const load = addLoads(buildLoad(worn[kind], MODULES), otherLoad);
  const warnings = useMemo(() => {
    const list = layoutWarnings(worn[kind], MODULES, kind);
    if (load.weight > suit.weightCap) list.unshift({ placementId: null, message: 'Too heavy' });
    if (load.idlePower > suit.idlePowerCap) list.unshift({ placementId: null, message: 'Not enough power' });
    const short = mode === 'gear' && describe(missing(loot, build));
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
    // Only shown on the suit's tab.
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
    const isNew = !build.placements.some((p) => p.id === placement.id);
    return checkPlacement(worn[kind], isNew ? asWorn(placement) : placement, MODULES, suit, otherLoad);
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

  const refuse = (why: string) => {
    setNotice(why);
    sound.play('refuse');
  };

  const place = (placement: Placement) => {
    const result = check(placement);
    if (result.ok) {
      dispatch({ type: 'put', placement });
      sound.play('place');
      // That was the last one, so there is nothing left to tap with.
      const rest = build.placements.filter((p) => p.module === placement.module && p.id !== placement.id);
      if (rest.length + 1 >= (MODULES[placement.module as ModuleId].most ?? Infinity)) setArmed(null);
    } else refuse(result.message);
    return result.ok;
  };

  const discard = (id: string) => {
    dispatch({ type: 'remove', id });
    sound.play('remove');
  };

  const armedPlacement = (a: { module: ModuleId; rotation: Rotation }): Placement => ({
    id: freshId(build),
    ...a,
    x: 0,
    y: 0,
  });

  /** Points out where the only one there is has gone. */
  const showPlaced = (module: ModuleId) => {
    setArmed(null);
    dispatch({ type: 'select', id: build.placements.find((p) => p.module === module)!.id });
    setNotice('Already placed');
  };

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
        if (usedUp(module)) {
          showPlaced(module);
          return;
        }
        dispatch({ type: 'select', id: null });
        setNotice('');
        setArmed((a) => (a?.module === module ? null : { module, rotation: 0 }));
      } else {
        const { id } = d.placement;
        const now = performance.now();
        const again = lastPress.current?.id === id && now - lastPress.current.at < DOUBLE_PRESS;
        // Forgotten once used, so a third press starts a new pair.
        lastPress.current = again ? null : { id, at: now };
        dispatch({ type: 'select', id });
        setTab('details');
        if (again) turn(d.placement);
      }
      return;
    }
    const spot = landing(d.placement, d.grab, heldAt(d));
    if (spot) place(spot.placement);
    else if (!d.isNew && document.elementFromPoint(d.at.x, d.at.y)?.closest('.palette')) {
      discard(d.placement.id);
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
    // Or the details would push the list away once it is placed.
    if (upright) setTab('modules');
    startDrag(e, { id: freshId(build), module, x: 0, y: 0, rotation: 0 }, true);
  };

  const pressModule = (placement: Placement, e: TargetedPointerEvent<SVGGElement>) => {
    if (touches.current.size > 0) return; // The second finger of a pinch.
    setArmed(null);
    startDrag(e, placement, false);
  };

  const addFromKeyboard = (module: ModuleId) => {
    if (usedUp(module)) return showPlaced(module);
    const base = { id: freshId(build), module, rotation: 0 as Rotation };
    const next = asWorn({ ...base, x: 0, y: 0 });
    const spot = firstFreeSpot({ build: worn[kind], catalog: MODULES, suit, otherLoad }, next);
    if (spot) {
      dispatch({ type: 'put', placement: { ...base, x: spot.x, y: spot.y } });
      sound.play('place');
      return;
    }
    // Room is not the only limit, so ask why the corner was refused.
    const result = checkPlacement({ ...build, placements: [] }, next, MODULES, suit, load);
    refuse(result.ok ? 'No room' : result.message);
  };

  const turn = (placement: Placement): Placement | null => {
    const next = rotateInPlace({ build, catalog: MODULES, suit, otherLoad }, placement);
    if (next) {
      dispatch({ type: 'put', placement: next });
      sound.play('turn');
    } else refuse('No room to rotate');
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

  const remove = () => chosen && discard(chosen.id);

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
      if (key === 'z') dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
      else if (key === 'y') dispatch({ type: 'redo' });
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
  const about = !hint && armed ? armed.module : null;

  const keep = (next: Loot): boolean => {
    setLoot(next);
    return saveLoot(next);
  };

  const over = [load.weight > suit.weightCap && 'weight', load.idlePower > suit.idlePowerCap && 'power'].filter(Boolean).join(' and ');
  const blocked = mode === 'gear' && over ? `Over your ${over} limit` : '';

  /** What you wear would do with a module at this grade, or null if it isn't in it. */
  const preview = useCallback(
    (module: ModuleId, grade: number): Preview | null => {
      const at = (b: Build): Build => ({ ...b, placements: b.placements.map((p) => (p.module === module ? { ...p, grade } : p)) });
      const has = (b: Build) => b.placements.some((p) => p.module === module);
      if (has(worn.gun)) {
        const { damagePerSecond, burnPerSecond } = benchTest(at(worn.gun), MODULES, suit);
        return { icon: 'damage', value: Math.round(damagePerSecond + burnPerSecond) };
      }
      // These do nothing that the test could show.
      if (MODULES[module].stride || MODULES[module].mends) return null;
      return has(worn.shield) ? { icon: 'shield', value: Math.round(shieldTest(at(worn.shield), worn.gun, MODULES, suit).stopped * 100) } : null;
    },
    [worn, suit],
  );

  const shapeInLab = (next: Loot['traits']) => {
    setLabTraits(next);
    saveLabTraits(next);
  };

  const panel = {
    build: worn[kind],
    suit,
    warnings,
    onFight: () => setScreen('horde'),
    onSelect: (id: string) => dispatch({ type: 'select', id }),
  };

  const ready = mode === 'lab' ? NOTHING_READY : readyUpgrades(loot);

  return (
    <>
      <div inert={screen !== null} data-tab={tab} class={`builder ${held ? 'is-dragging' : ''} ${held && !held.isNew ? 'is-removing' : ''} ${armed ? 'is-armed' : ''}`}>
        <header class="top">
          <h1 class="unseen">Gun and suit builder</h1>
          <div class="kinds" role="group" aria-label="What to build">
            <TabButton active={kind === 'gun'} onPress={() => open('gun')}>
              Gun
            </TabButton>
            <TabButton active={kind === 'shield'} onPress={() => open('shield')}>
              Suit
            </TabButton>
          </div>
          <p class={`hint ${about ? 'about-module' : ''}`} role="status">
            {about ? (
              <>
                <b class="roomy-only">{nameOf(about)}: </b>
                {MODULES[about].description}
              </>
            ) : (
              hint
            )}
          </p>
          <Meter icon="weight" label="Weight" value={Math.max(0, load.weight)} cap={suit.weightCap} />
          <Meter icon="power" label="Power" value={Math.max(0, load.idlePower)} cap={suit.idlePowerCap} />
          <button
            type="button"
            onClick={() => {
              setImproving(null);
              setDialog('upgrades');
            }}
          >
            Upgrades
            {Object.values(ready).includes(true) && <ReadyDot />}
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
          gradeOf={gradeOf}
          traitsOf={traitsOf}
          owned={(module) => mode === 'lab' || owned(loot, module)}
          usedUp={usedUp}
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
              gradeOf={gradeOf}
              zoom={zoom}
              svgRef={svgRef}
              contentRef={contentRef}
              onPressGrid={pressGrid}
              onPressModule={pressModule}
              onFocusModule={(p) => !dragRef.current && !armed && dispatch({ type: 'select', id: p.id })}
            />
          </div>
          <div class="tools" role="toolbar" aria-label="Edit">
            <Tool label="Undo" icon="M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2" disabled={editor.past.length === 0} onPress={() => dispatch({ type: 'undo' })} />
            <Tool label="Redo" icon="M15 7l5 5-5 5M20 12H10a5 5 0 0 0 0 10h2" disabled={editor.future.length === 0} onPress={() => dispatch({ type: 'redo' })} />
            <Tool label="Rotate" icon="M19 12a7 7 0 1 1-2-5M17 2v5h-5" disabled={!drag && !armed && !chosen} onPress={rotate} />
            <Tool label="Remove" icon="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" disabled={!chosen} onPress={remove} />
            {zoom.scale > 1 && <Tool label="Fit" icon="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" onPress={() => setZoom(NO_ZOOM)} />}
          </div>
        </main>

        <div class="tabs" role="group" aria-label="Show">
          <TabButton class="upright-only" active={tab === 'modules'} onPress={() => setTab('modules')}>
            Modules
          </TabButton>
          <TabButton active={tab === 'details'} disabled={!inspected} onPress={() => setTab('details')}>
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
          {inspected && (
            <Inspector
              placement={worn[kind].placements.find((p) => p.id === inspected.id) ?? asWorn(inspected)}
              placed={chosen !== null}
              help={help}
              onConfigure={(config) => dispatch({ type: 'configure', id: inspected.id, config })}
              onUpgrade={
                isLegendary(inspected.module as ModuleId) || (mode === 'gear' && isLootModule(inspected.module as ModuleId))
                  ? () => {
                      setImproving(inspected.module as ModuleId);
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
            workshop={
              mode === 'gear' && <Workshop loot={loot} first={improving} preview={preview} onLoot={keep} />
            }
            shaper={
              <Shaper
                have={mode === 'lab' ? LEGENDARIES : loot.legendaries}
                traits={mode === 'lab' ? labTraits : loot.traits}
                purse={mode === 'lab' ? null : loot}
                first={improving}
                onAdd={(module, trait) =>
                  mode === 'lab' ? shapeInLab({ ...labTraits, [module]: [...(labTraits[module] ?? []), trait] }) : keep(addTrait(loot, module, trait))
                }
                onReset={(module) => (mode === 'lab' ? shapeInLab({ ...labTraits, [module]: [] }) : keep(resetTraits(loot, module)))}
              />
            }
            suitShop={
              mode === 'gear' && (
                <SuitShop
                  loot={loot}
                  onBuy={(part, next) => {
                    keep(next);
                    if (part === 'gun' || part === 'shield') change[part]({ type: 'grow', size: gridAt(next.suit, part) });
                  }}
                />
              )
            }
            ready={ready}
            first={improving && isLegendary(improving) ? 'legendary' : null}
            labGrade={labGrade}
            onLabGrade={(grade) => {
              setLabGrade(grade);
              saveLabGrade(grade);
            }}
            suit={suit}
            builds={builds}
            onChange={setLabSuit}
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
            gradeOf={gradeOf}
            onClose={() => setDialog(null)}
            onLoad={(next: Build, name, suitId) => {
              const dressed = dress({ ...builds, [kind]: next });
              const both = addLoads(buildLoad(dressed.gun, MODULES), buildLoad(dressed.shield, MODULES));
              const carries = (s: Suit) => both.weight <= s.weightCap && both.idlePower <= s.idlePowerCap;
              const weak = mode === 'lab' && !carries(suit);
              if (suitId && weak) {
                const stages = Object.keys(SUITS) as SuitId[];
                const enough = stages.slice(stages.indexOf(suitId)).find((id) => carries(SUITS[id])) ?? 'late';
                setLabSuit({ ...SUITS[enough] });
              }
              // Keep the grid you have if it fits, or take the one it came with.
              const fitted = resizeGrid(next, build, MODULES);
              dispatch({ type: 'load', build: fitted ?? next });
              setArmed(null);
              setDialog(null);
              const extras = [suitId && weak && 'limits', !fitted && 'grid'].filter(Boolean).join(' and ');
              setNotice(`Loaded ${name}${extras && ` and its ${extras}`}`);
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
          blocked={blocked}
          onLoot={keep}
          onLeave={() => setScreen(null)}
          onUpgrade={() => {
            setScreen(null);
            setImproving(null);
            setDialog('upgrades');
          }}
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

function Meter({ icon, label, value: exact, cap }: { icon: IconName; label: string; value: number; cap: number }) {
  // Rounded up, so it never looks as if a build that is too heavy would fit.
  const value = Math.ceil(exact * 10) / 10;
  return (
    <div class={`meter ${value > cap ? 'over' : ''}`} role="group" aria-label={`${label}: ${value} of ${cap}`}>
      <span>
        <Icon name={icon} /> <b>{value}</b>/{cap}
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
