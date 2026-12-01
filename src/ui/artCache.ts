// Smoothness helpers shared by the menus: canvases sized from a watched box (no layout reads in the middle of a
// change), a small cache of rendered car art (a car is drawn once per look and size, then copied), and an idle-time
// scheduler for work that can wait until the screen is still.

/** The CSS size of an element, kept current by a ResizeObserver so drawing never has to read layout. */
export function watchBox(el: Element, onChange: (w: number, h: number) => void): { w: number; h: number } {
  const box = { w: 0, h: 0 };
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver((en) => {
      const r = en[0].contentRect;
      if (Math.abs(r.width - box.w) < 0.5 && Math.abs(r.height - box.h) < 0.5) return;
      box.w = r.width;
      box.h = r.height;
      onChange(box.w, box.h);
    }).observe(el);
  }
  return box;
}

/** Size a canvas's backing store for a CSS box; returns its device-pixel size (like render/car fitCanvas, no layout read). */
export function sizeCanvas(c: HTMLCanvasElement, box: { w: number; h: number }, maxDpr = 2): { w: number; h: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const w = Math.max(1, Math.round(box.w * dpr));
  const h = Math.max(1, Math.round(box.h * dpr));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return { w, h };
}

/**
 * Rendered art by key (car, look and pixel size): drawn once into an offscreen canvas, then copied with one
 * drawImage. Least-recently-used entries go first; the budget is in pixels (~24 MB of RGBA at the default).
 */
export class ArtCache {
  private map = new Map<string, HTMLCanvasElement>();
  private px = 0;
  constructor(private budgetPx = 6_000_000) {}
  has(key: string) { return this.map.has(key); }
  get(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): HTMLCanvasElement {
    let cv = this.map.get(key);
    if (cv) { this.map.delete(key); this.map.set(key, cv); return cv; }
    cv = document.createElement('canvas');
    cv.width = Math.max(1, w);
    cv.height = Math.max(1, h);
    draw(cv.getContext('2d')!, cv.width, cv.height);
    this.map.set(key, cv);
    this.px += cv.width * cv.height;
    for (const [k, c] of this.map) {
      if (this.px <= this.budgetPx || this.map.size <= 1) break;
      this.map.delete(k);
      this.px -= c.width * c.height;
    }
    return cv;
  }
}

/** Copy cached art onto a visible canvas of the same pixel size. */
export function blit(dst: HTMLCanvasElement, src: HTMLCanvasElement) {
  if (dst.width !== src.width || dst.height !== src.height) { dst.width = src.width; dst.height = src.height; }
  const ctx = dst.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, dst.width, dst.height);
  ctx.drawImage(src, 0, 0);
}

type Idle = (fn: (d?: { timeRemaining(): number }) => void, opts?: { timeout: number }) => number;
/** requestIdleCallback where there is one (Safari has none: a short timeout instead). */
export const onIdle: Idle = (fn, opts) => (typeof requestIdleCallback === 'function'
  ? requestIdleCallback(fn as IdleRequestCallback, opts)
  : window.setTimeout(() => fn({ timeRemaining: () => 8 }), Math.min(opts?.timeout ?? 50, 50)));

/**
 * Run `fn` once the screen has been still for `quietMs` (each call pushes it back), in idle time: used to
 * re-render hidden screens after play, so switching to them later finds them ready.
 */
export function quietly(quietMs = 700): (fn: () => void) => void {
  let t = 0;
  return (fn) => {
    clearTimeout(t);
    const run = () => {
      // 1.32 a hidden screen's rebuild never lands under the player's next tap: wait until they have stopped too
      const since = performance.now() - lastInputAt;
      if (since < INPUT_QUIET_MS) { t = window.setTimeout(run, INPUT_QUIET_MS - since + 50); return; }
      onIdle(() => fn(), { timeout: 2500 });
    };
    t = window.setTimeout(run, quietMs);
  };
}

/** 1.32 The last tap, drag or key anywhere (background rebuilds wait until the player has paused this long). */
const INPUT_QUIET_MS = 1500;
let lastInputAt = -1e9;
if (typeof document !== 'undefined') {
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const) document.addEventListener(ev, () => { lastInputAt = performance.now(); }, { capture: true, passive: true });
}

/** 1.32 Lay a hidden screen out once in idle time after it was rebuilt (it keeps that layout while hidden), so the next
 *  switch to it paints instead of doing a full style and layout of the new screen under the slide. */
export function prewarmLayout(view: HTMLElement, stillHidden: () => boolean) {
  onIdle(() => {
    if (!stillHidden()) return;
    view.classList.add('prewarm');
    void view.offsetHeight;
    view.classList.remove('prewarm');
  }, { timeout: 3000 });
}
