/** Buckets circles by position so collision checks only look at what is nearby. */
export class SpatialGrid {
  private readonly columns: number;
  private readonly rows: number;
  /** Where each bucket starts in `items`; one extra entry marks the end. */
  private readonly starts: Uint32Array;
  private readonly items: Uint32Array;
  private readonly cellOf: Uint32Array;
  private readonly cellSize: number;

  constructor(width: number, height: number, cellSize: number, capacity: number) {
    this.cellSize = cellSize;
    this.columns = Math.ceil(width / cellSize);
    this.rows = Math.ceil(height / cellSize);
    this.starts = new Uint32Array(this.columns * this.rows + 1);
    this.items = new Uint32Array(capacity);
    this.cellOf = new Uint32Array(capacity);
  }

  rebuild(x: Float32Array, y: Float32Array, count: number): void {
    const { starts, items, cellOf } = this;
    starts.fill(0);
    for (let i = 0; i < count; i++) {
      const cell = this.row(y[i]) * this.columns + this.column(x[i]);
      cellOf[i] = cell;
      starts[cell]++;
    }
    let end = 0;
    for (let c = 0; c < starts.length; c++) {
      end += starts[c];
      starts[c] = end;
    }
    for (let i = count - 1; i >= 0; i--) items[--starts[cellOf[i]]] = i;
  }

  /**
   * Calls `visit` for every item in the buckets within `reach` of a point, in a fixed
   * order. Return true from `visit` to stop early.
   */
  near(x: number, y: number, reach: number, visit: (item: number) => boolean | void): void {
    const left = this.column(x - reach);
    const right = this.column(x + reach);
    const bottom = this.row(y + reach);
    for (let row = this.row(y - reach); row <= bottom; row++) {
      const from = this.starts[row * this.columns + left];
      const to = this.starts[row * this.columns + right + 1];
      for (let i = from; i < to; i++) if (visit(this.items[i])) return;
    }
  }

  private column(x: number): number {
    return Math.max(0, Math.min(this.columns - 1, Math.floor(x / this.cellSize)));
  }

  private row(y: number): number {
    return Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize)));
  }
}
