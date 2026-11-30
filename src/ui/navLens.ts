// 1.24 Liquid glass tab bar: hold or drag along the bottom nav and the tab pill lifts into a glass lens that follows
// the finger, stretches with its speed, magnifies the tab beneath it and takes that tab's colour; let go and it springs
// onto the nearest tab and opens it. A plain tap still just switches tabs (the button's own click). Transform-only
// motion on one element; with reduced motion the lens still follows the finger but does not stretch or wobble.
type Route = 'garage' | 'race' | 'showroom';

export interface NavLensOpts {
  nav: HTMLElement;
  pill: HTMLElement;
  buttons: HTMLButtonElement[];
  routes: Route[];
  current: () => Route;
  go: (r: Route) => void;
  reduced: () => boolean;
  tick?: () => void;
}

const HOLD_MS = 170; // a press held this long becomes a lens even without moving
const MOVE_PX = 7; // or a drag this far

export function installNavLens(o: NavLensOpts) {
  const { nav, pill, buttons, routes } = o;
  let id = -1; // active pointer
  let lens = false;
  let startX = 0, lastX = 0, lastT = 0, vx = 0;
  let geo = { left: 0, w: 0, off: 0 };
  let over = -1;
  let holdTimer = 0, settleTimer = 0, raf = 0;
  let suppressClick = false;

  const measure = () => {
    // the pill's CSS left is the offset of tab 0; its layout width is one tab (transforms don't change either)
    geo = { left: nav.getBoundingClientRect().left, w: pill.offsetWidth || buttons[0].offsetWidth, off: parseFloat(getComputedStyle(pill).left) || 0 };
  };
  const idxAt = (x: number) => Math.max(0, Math.min(routes.length - 1, Math.floor((x - geo.left - geo.off) / geo.w)));

  const paint = () => {
    raf = 0;
    const max = (routes.length - 1) * geo.w;
    let tx = lastX - geo.left - geo.off - geo.w / 2;
    // rubber-band past the ends, like a glass bead held against the edge
    if (tx < 0) tx = -Math.pow(-tx, 0.7);
    else if (tx > max) tx = max + Math.pow(tx - max, 0.7);
    const sp = o.reduced() ? 0 : Math.min(1, Math.abs(vx) / 2.2);
    const sx = 1.14 + sp * 0.32, sy = 1.14 - sp * 0.16;
    pill.style.transform = `translate3d(${tx}px,0,0) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
    const i = idxAt(lastX);
    if (i !== over) {
      if (over >= 0) buttons[over].classList.remove('lens-over');
      buttons[i].classList.add('lens-over');
      if (over >= 0) { o.tick?.(); try { navigator.vibrate?.(6); } catch { /* not supported */ } }
      over = i;
      pill.dataset.route = routes[i];
    }
    // the stretch relaxes while the finger rests on the glass
    if (lens && Math.abs(vx) > 0.02) { vx *= 0.85; schedule(); }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(paint); };

  const enter = () => {
    if (lens) return;
    lens = true;
    // capture only once it is a lens: capturing on press would retarget a plain tap's click away from the button
    try { nav.setPointerCapture(id); } catch { /* ignore */ }
    clearTimeout(settleTimer);
    measure();
    nav.classList.add('lensing');
    pill.style.transition = 'transform .16s cubic-bezier(.2,.9,.3,1.2)';
    paint();
    // after the lift, follow the finger directly
    settleTimer = window.setTimeout(() => { if (lens) pill.style.transition = 'none'; }, 160);
  };

  const finish = (commit: boolean) => {
    clearTimeout(holdTimer);
    if (!lens) return;
    lens = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    const target = commit ? routes[idxAt(lastX)] : o.current();
    buttons.forEach((b) => b.classList.remove('lens-over'));
    over = -1;
    nav.classList.remove('lensing');
    // spring home: hand the transform back to the CSS (--ni from data-route) with an overshooting curve
    pill.style.transition = o.reduced() ? 'transform .18s ease-out' : 'transform .52s cubic-bezier(.28,1.65,.42,1)';
    pill.style.transform = '';
    pill.dataset.route = target;
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => { pill.style.transition = ''; }, 560);
    if (commit) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); if (target !== o.current()) o.go(target); }
  };

  nav.addEventListener('pointerdown', (e) => {
    if (id !== -1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    id = e.pointerId; startX = lastX = e.clientX; lastT = e.timeStamp; vx = 0;
    clearTimeout(holdTimer);
    holdTimer = window.setTimeout(() => { if (id !== -1) enter(); }, HOLD_MS);
  });
  nav.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dt = Math.max(1, e.timeStamp - lastT);
    vx = vx * 0.6 + ((e.clientX - lastX) / dt) * 0.4;
    lastX = e.clientX; lastT = e.timeStamp;
    if (!lens && Math.abs(lastX - startX) > MOVE_PX) enter();
    if (lens) schedule();
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    finish(e.type === 'pointerup');
  };
  nav.addEventListener('pointerup', up);
  nav.addEventListener('pointercancel', up);
  // a lens gesture already chose the tab: swallow the click that follows the release
  nav.addEventListener('click', (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
}
