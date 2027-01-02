/** A number, or a slide from one to another. */
type Slide = number | readonly [from: number, to: number];

/** One tone or hiss. A sound is a few of them together. */
export interface Layer {
  wave: 'sine' | 'triangle' | 'square' | 'saw' | 'noise';
  /** Pitch. Noise has none. */
  hz?: Slide;
  /** Seconds after the start. */
  at?: number;
  seconds: number;
  /** Seconds it takes to reach full volume. */
  attack?: number;
  /** How fast it dies away: 1 evenly, higher sooner. */
  decay?: number;
  volume?: number;
  /** Keeps only what is below, above or around a pitch. */
  filter?: { keep: 'low' | 'high' | 'band'; hz: Slide };
}

/** Enough for everything below 12,000 Hz, which is all these sounds have. */
export const SAMPLE_RATE = 24_000;
/** How sharply filters cut off. */
const RESONANCE = 0.9;
/** Every sound fades out over its last moments, so none ends in a click. */
const FADE = 0.004;

const slide = (value: Slide, share: number): number => (typeof value === 'number' ? value : value[0] * (value[1] / value[0]) ** share);

/** Draws the sound as a wave from -1 to 1, as loud as that allows. The same layers always sound the same. */
export function render(layers: readonly Layer[], rate = SAMPLE_RATE): Float32Array<ArrayBuffer> {
  const seconds = Math.max(...layers.map((l) => (l.at ?? 0) + l.seconds));
  const out = new Float32Array(Math.ceil(seconds * rate));
  layers.forEach((layer, i) => add(out, layer, rate, i + 1));
  const peak = out.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] /= peak;
  return out;
}

function add(out: Float32Array, { wave, hz = 440, at = 0, seconds, attack = 0.003, decay = 2, volume = 1, filter }: Layer, rate: number, seed: number): void {
  const start = Math.round(at * rate);
  const length = Math.min(out.length - start, Math.floor(seconds * rate));
  let phase = 0;
  let noise = seed * 7919;
  // The two halves of a state variable filter.
  let low = 0;
  let band = 0;
  for (let i = 0; i < length; i++) {
    const share = i / length;
    let v: number;
    if (wave === 'noise') {
      noise = (Math.imul(noise, 1_103_515_245) + 12_345) & 0x7fffffff;
      v = (noise / 0x3fffffff) - 1;
    } else {
      phase = (phase + slide(hz, share) / rate) % 1;
      if (wave === 'sine') v = Math.sin(phase * Math.PI * 2);
      else if (wave === 'triangle') v = 1 - 4 * Math.abs(phase - 0.5);
      else if (wave === 'square') v = phase < 0.5 ? 0.7 : -0.7;
      else v = phase * 2 - 1;
    }
    if (filter) {
      const cut = 2 * Math.sin(Math.PI * Math.min(slide(filter.hz, share) / rate, 1 / 6));
      low += cut * band;
      const high = v - low - RESONANCE * band;
      band += cut * high;
      v = filter.keep === 'low' ? low : filter.keep === 'high' ? high : band;
    }
    const t = i / rate;
    const rise = Math.min(1, t / attack);
    const fall = (1 - Math.max(0, t - attack) / Math.max(1 / rate, seconds - attack)) ** decay;
    out[start + i] += v * volume * rise * Math.max(0, fall) * Math.min(1, (length - i) / (FADE * rate));
  }
}
