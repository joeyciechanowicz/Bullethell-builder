import { StressView } from '../render/stress-view.ts';
import { StressWorld } from '../sim/combat/stress-world.ts';
import { TICKS_PER_SECOND } from '../sim/content/tuning.ts';
import { summarise, type FrameSample, type FrameSummary } from './frame-stats.ts';

const STEP = 1000 / TICKS_PER_SECOND;
/** After a long pause, skip ahead instead of trying to catch up on every step. */
const MAX_STEPS_PER_FRAME = 5;
const ARENA = { width: 1600, height: 900 };
const WARM_UP = 3000;
const TEST_LENGTH = 15_000;

const PRESETS = {
  phone: { label: 'Phone', enemies: 500, projectiles: 1000 },
  laptop: { label: 'Laptop', enemies: 500, projectiles: 3000 },
  extreme: { label: 'Extreme', enemies: 1000, projectiles: 6000 },
};
type PresetId = keyof typeof PRESETS;

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}
const live = element('live');
const presets = element<HTMLFieldSetElement>('presets');
const runButton = element<HTMLButtonElement>('run');
const result = element('result');

let presetId: PresetId = matchMedia('(pointer: coarse)').matches ? 'phone' : 'laptop';
let world = createWorld();
let recent: FrameSample[] = [];
let test: { startsAt: number; samples: FrameSample[] } | null = null;

function createWorld(): StressWorld {
  return new StressWorld(ARENA.width, ARENA.height, PRESETS[presetId]);
}

function addPresets(onChange: () => void): void {
  for (const id of Object.keys(PRESETS) as PresetId[]) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    const text = document.createElement('span');
    input.type = 'radio';
    input.name = 'preset';
    input.checked = id === presetId;
    text.textContent = PRESETS[id].label;
    input.addEventListener('change', () => {
      presetId = id;
      onChange();
    });
    label.append(input, text);
    presets.append(label);
  }
}

function setTesting(testing: boolean): void {
  presets.disabled = testing;
  runButton.disabled = testing;
  if (!testing) runButton.textContent = 'Run 15-second test';
}

function showResult(summary: FrameSummary): void {
  const preset = PRESETS[presetId];
  const figures: [string, string][] = [
    ['Load', `${preset.enemies} enemies, ${preset.projectiles} shots`],
    ['Average', `${summary.fps.toFixed(1)} fps`],
    ['95% of frames under', `${summary.slowInterval.toFixed(1)} ms`],
    ['Slowest frame', `${summary.worstInterval.toFixed(1)} ms`],
    ['Game logic', `${summary.simulate.toFixed(1)} ms per frame`],
    ['Drawing', `${summary.draw.toFixed(1)} ms per frame`],
    ['Screen', `${innerWidth} × ${innerHeight} at ${devicePixelRatio}x`],
  ];
  const verdict = summary.smooth ? 'Held 60 fps' : 'Did not hold 60 fps';
  element('verdict').textContent = verdict;
  element('figures').replaceChildren(
    ...figures.flatMap(([name, value]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      return [dt, dd];
    }),
  );
  const copy = element('copy');
  copy.textContent = 'Copy result';
  copy.onclick = async () => {
    const text = [`${verdict} (${preset.label})`, ...figures.map(([n, v]) => `${n}: ${v}`)].join('\n');
    copy.textContent = await navigator.clipboard.writeText(text).then(
      () => 'Copied',
      () => 'Copy blocked; screenshot instead',
    );
  };
  result.hidden = false;
}

async function start(): Promise<void> {
  const view = await StressView.create(element('arena'));
  view.show(world);
  addPresets(() => {
    world = createWorld();
    view.show(world);
    recent = [];
  });

  runButton.addEventListener('click', () => {
    result.hidden = true;
    test = { startsAt: performance.now() + WARM_UP, samples: [] };
    setTesting(true);
  });
  element('close').addEventListener('click', () => (result.hidden = true));
  document.addEventListener('visibilitychange', () => {
    // Browsers pause hidden pages, which would ruin the measurement.
    if (!document.hidden || !test) return;
    test = null;
    setTesting(false);
  });
  setTesting(false);

  let last = performance.now();
  let unspent = 0;
  let liveUpdatedAt = 0;

  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const interval = now - last;
    last = now;

    const began = performance.now();
    unspent += interval;
    let steps = 0;
    while (unspent >= STEP && steps < MAX_STEPS_PER_FRAME) {
      world.step();
      unspent -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) unspent = 0;
    const simulated = performance.now();
    view.draw(unspent / 1000);
    const sample = { interval, simulate: simulated - began, draw: performance.now() - simulated };

    recent.push(sample);
    if (test) {
      const elapsed = now - test.startsAt;
      if (elapsed >= 0) test.samples.push(sample);
      const left = Math.ceil((TEST_LENGTH - Math.max(0, elapsed)) / 1000);
      runButton.textContent = elapsed < 0 ? 'Warming up…' : `Testing… ${left}s`;
      if (elapsed >= TEST_LENGTH) {
        showResult(summarise(test.samples));
        test = null;
        setTesting(false);
      }
    }
    if (now - liveUpdatedAt > 500) {
      const { fps } = summarise(recent);
      live.textContent = `${fps.toFixed(0)} fps · ${world.enemies.count} enemies · ${world.projectiles.count} shots`;
      recent = [];
      liveUpdatedAt = now;
    }
  };
  requestAnimationFrame(frame);
}

start().catch((error: unknown) => {
  live.textContent = 'This browser could not start the test. It needs WebGL.';
  console.error(error);
});
