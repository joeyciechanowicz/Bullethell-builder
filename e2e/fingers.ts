import type { CDPSession, Page } from '@playwright/test';

export interface Finger {
  id: number;
  x: number;
  y: number;
}

/** Real touch input, which the browser also uses for scrolling and cancelling. */
export class Fingers {
  private readonly cdp: CDPSession;
  private constructor(cdp: CDPSession) {
    this.cdp = cdp;
  }
  static async on(page: Page): Promise<Fingers> {
    return new Fingers(await page.context().newCDPSession(page));
  }
  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Finger[]) {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  down = (...f: Finger[]) => this.send('touchStart', f);
  move = (...f: Finger[]) => this.send('touchMove', f);
  /** Lifts one finger and leaves the rest down. */
  lift = (f: Finger) => this.send('touchEnd', [f]);
  /** Lifts every finger. */
  up = () => this.send('touchEnd', []);

  async glide(id: number, from: { x: number; y: number }, to: { x: number; y: number }, steps = 8): Promise<void> {
    for (let i = 1; i <= steps; i++) {
      await this.move({ id, x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
    }
  }
}
