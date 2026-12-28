// Lets PixiJS run on pages whose security policy forbids building code from strings.
import 'pixi.js/unsafe-eval';
import { Application } from 'pixi.js';

/** A PixiJS canvas that fills `parent` and draws only when asked to. */
export async function createApp(parent: HTMLElement, background: number): Promise<Application> {
  const app = new Application();
  await app.init({
    background,
    preference: 'webgl',
    resizeTo: parent,
    resolution: Math.min(window.devicePixelRatio, 2),
    autoDensity: true,
    autoStart: false,
  });
  parent.append(app.canvas);
  return app;
}
