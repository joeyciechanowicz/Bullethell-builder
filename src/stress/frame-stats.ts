export interface FrameSample {
  /** Time since the previous frame, in milliseconds. */
  interval: number;
  /** Time spent on game logic. */
  simulate: number;
  /** Time spent preparing and submitting the picture. */
  draw: number;
}

export interface FrameSummary {
  fps: number;
  /** 95% of frames were at least this quick. */
  slowInterval: number;
  worstInterval: number;
  simulate: number;
  draw: number;
  /** Whether it held 60 fps with only the odd late frame. */
  smooth: boolean;
}

export function summarise(samples: readonly FrameSample[]): FrameSummary {
  const mean = (key: keyof FrameSample) => samples.reduce((sum, s) => sum + s[key], 0) / samples.length;
  const intervals = samples.map((s) => s.interval).sort((a, b) => a - b);
  const slowInterval = intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * 0.95))];
  const fps = 1000 / mean('interval');
  return {
    fps,
    slowInterval,
    worstInterval: intervals[intervals.length - 1],
    simulate: mean('simulate'),
    draw: mean('draw'),
    smooth: fps >= 57 && slowInterval <= 20,
  };
}
