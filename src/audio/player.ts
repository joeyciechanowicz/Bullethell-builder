import { SOUNDS, type SoundName } from './sounds.ts';
import { render, SAMPLE_RATE } from './synth.ts';

export interface PlayOptions {
  /** Multiplies the sound's own volume. */
  volume?: number;
  /** 2 is an octave higher, and twice as short. */
  pitch?: number;
  /** Seconds from now. */
  delay?: number;
}
export type Play = (name: SoundName, options?: PlayOptions) => void;

/** More at once only gets louder, not clearer. */
const MOST_AT_ONCE = 24;
const LOUDNESS = 1.4;
/** How long a sound takes to fade when it is cut short. */
const CUT = 0.06;
const UNLOCKS = ['pointerup', 'touchend', 'click', 'keydown'] as const;

/** Keeps sounds from piling up. */
export class Throttle {
  private readonly last = new Map<SoundName, number>();

  allow(name: SoundName, now: number): boolean {
    if (now - (this.last.get(name) ?? -Infinity) < SOUNDS[name].gap) return false;
    this.last.set(name, now);
    return true;
  }
}

/** Plays sounds, once the browser lets it. Without sound it does nothing, and nothing else has to know. */
export class SoundPlayer {
  private context: AudioContext | null = null;
  private out: AudioNode | null = null;
  private readonly buffers = new Map<SoundName, AudioBuffer>();
  private readonly throttle = new Throttle();
  private playing = 0;
  private isOn = true;
  private listening = false;
  private readonly listeners = new Set<() => void>();

  get on(): boolean {
    return this.isOn;
  }

  set on(on: boolean) {
    this.isOn = on;
    if (!on) void this.context?.suspend();
    // Before that, nobody has tapped anything yet.
    else if (this.listening) this.wake();
    for (const listener of this.listeners) listener();
  }

  /** Calls back whenever sound goes on or off, until the returned function is called. */
  watch(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Browsers only allow sound after a tap or a key, and phones can take it away again. */
  listen(): void {
    this.listening = true;
    for (const event of UNLOCKS) addEventListener(event, () => this.wake(), { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? void this.context?.suspend() : this.wake()));
  }

  /** `stop` cuts it short. */
  play(name: SoundName, { volume = 1, pitch = 1, delay = 0 }: PlayOptions = {}): { stop(): void } {
    const { context, out } = this;
    const silent = { stop() {} };
    if (!this.isOn || !context || !out || context.state !== 'running' || this.playing >= MOST_AT_ONCE) return silent;
    if (!this.throttle.allow(name, context.currentTime + delay)) return silent;
    const source = new AudioBufferSourceNode(context, { buffer: this.buffer(name), playbackRate: pitch });
    const gain = new GainNode(context, { gain: SOUNDS[name].volume * volume });
    source.connect(gain).connect(out);
    source.start(context.currentTime + delay);
    this.playing++;
    source.onended = () => {
      this.playing--;
      gain.disconnect();
    };
    return {
      stop: () => {
        gain.gain.setTargetAtTime(0, context.currentTime, CUT / 3);
        source.stop(context.currentTime + CUT);
      },
    };
  }

  private wake(): void {
    if (!this.isOn || document.hidden) return;
    if (!this.context) this.open();
    if (this.context && this.context.state !== 'running') this.context.resume().catch(() => {});
  }

  private open(): void {
    if (typeof AudioContext === 'undefined') return;
    try {
      // Lets your own music play on, and keeps quiet on a phone that is set to silent.
      const { audioSession } = navigator as { audioSession?: { type: string } };
      if (audioSession) audioSession.type = 'ambient';
      const context = new AudioContext({ latencyHint: 'interactive' });
      const gain = new GainNode(context, { gain: LOUDNESS });
      // Keeps a busy fight from distorting.
      const limit = new DynamicsCompressorNode(context, { threshold: -14, ratio: 8, attack: 0.003, release: 0.15 });
      gain.connect(limit).connect(context.destination);
      this.context = context;
      this.out = gain;
      this.prepare();
    } catch {
      // No sound here, and the game is fine without.
    }
  }

  /** Draws the sounds one by one in between everything else, so the first shot doesn't have to wait. */
  private prepare(): void {
    const names = Object.keys(SOUNDS) as SoundName[];
    const next = () => {
      const name = names.shift();
      if (!name) return;
      this.buffer(name);
      setTimeout(next, 10);
    };
    next();
  }

  private buffer(name: SoundName): AudioBuffer {
    let buffer = this.buffers.get(name);
    if (!buffer) {
      const wave = render(SOUNDS[name].layers);
      buffer = new AudioBuffer({ length: wave.length, sampleRate: SAMPLE_RATE });
      buffer.copyToChannel(wave, 0);
      this.buffers.set(name, buffer);
    }
    return buffer;
  }
}

/** The one everything plays through. */
export const sound = new SoundPlayer();
