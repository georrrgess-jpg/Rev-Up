// Title screen: a short, skippable cinematic opening for Rev Up. Lazy-loaded by main.ts so it never weighs on first
// paint, and precached with the rest of the build for offline play.
//
// First launch (about 7 s; Skip, a tap or a key jumps to the title): an edited sequence drawn in canvas by
// src/ui/introFilm.ts — a cold open on the flagship's light blade in the rain, a wheel at speed, the car blasting
// past on a wet night street, then braking into a low hero frame where REV UP slams down and Play appears. The
// letterbox bars, the wordmark's slam, film grain and the sound cues are driven from here, on the same clock.
// The tap on Play is also the gesture that lets the ignition cue and the soundtrack play.
// Repeat launches (settings.introSeen): about a second on the player's own car, then straight into the Garage.
// Reduced motion: one composed still and plain fades. Settings › "Watch the intro" replays the full first launch.
import './css/intro.css';
import { ignitionCue, introCue, music } from '../audio-api';
import { carStyle } from '../core/style';
import { carById, type CarId } from '../data/tables';
import { ART_CARS } from '../render/car';
import type { App } from './app';
import { fmt, h } from './dom';
import { IntroFilm, makeRain, QUICK, SEQ } from './introFilm';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

/** A small tile of film grain, made once (the overlay that shows it only moves on the compositor). */
function grainTile(): string {
  try {
    const n = 128, c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d')!, img = x.createImageData(n, n);
    for (let i = 0; i < n * n; i++) { const v = (Math.random() * 255) | 0; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
    x.putImageData(img, 0, 0);
    return `url(${c.toDataURL('image/png')})`;
  } catch { return 'none'; }
}

export function runIntro(app: App, opts: { replay?: boolean } = {}): Promise<void> {
  return new Promise((resolve) => {
    const s = app.game.state;
    const first = !s.settings.introSeen || !!opts.replay;
    const reduced = s.settings.reducedMotion || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // The hero: the flagship the whole garage builds toward on a first launch (the Tempest E4, else the Sovereign);
    // the player's own car afterwards.
    const flagship = ((ART_CARS as readonly string[]).includes('tempest') ? 'tempest' : 'sovereign') as CarId;
    let hero: CarId = first ? flagship : s.activeCar;
    try { carById(hero); } catch { hero = s.activeCar; }
    const car = carById(hero);
    const owned = s.owned.includes(hero);
    const paint = (owned && s.paints[hero]) || car.paint;
    const style = owned ? carStyle(s, hero) : undefined;
    const mode = reduced ? 'still' : first ? 'first' : 'quick';

    const stage = h('canvas', { class: 'intro-canvas', 'aria-hidden': 'true' });
    const street = h('canvas', { class: 'intro-canvas intro-street', 'aria-hidden': 'true' });
    // the camera: zoom, push-ins and shake are a transform on this layer, done by the compositor
    const cam = h('div', { class: 'intro-cam', 'aria-hidden': 'true' }, street, stage);
    const cta = h('button', { class: 'btn primary intro-go' }, first ? 'Play' : 'Continue');
    const skip = h('button', { class: 'intro-skip', 'aria-label': 'Skip intro' }, 'Skip');
    const level = s.owned.length;
    const meta = first
      ? h('p', { class: 'intro-tag' }, `Merge parts · win races · earn the ${car.model.split(' ')[0]}`)
      : h('p', { class: 'intro-tag own' }, h('b', {}, carById(s.activeCar).model), h('span', { class: 'dot', 'aria-hidden': 'true' }, '·'),
        `${level} car${level === 1 ? '' : 's'}`, h('span', { class: 'dot', 'aria-hidden': 'true' }, '·'), `${fmt(s.rep)} Rep`);
    const word = h('h1', { class: 'wordmark', 'aria-label': 'Rev Up' }, h('span', { class: 'w1' }, 'REV'), h('span', { class: 'w2' }, 'UP'), h('i', { class: 'glint', 'aria-hidden': 'true' }));
    const markBox = h('div', { class: 'intro-mark' }, word, meta);
    const barTop = h('div', { class: 'intro-bar top', 'aria-hidden': 'true' });
    const barBot = h('div', { class: 'intro-bar bottom', 'aria-hidden': 'true' });
    const grain = h('div', { class: 'intro-grain', 'aria-hidden': 'true' });
    const rain = h('div', { class: 'intro-rain', 'aria-hidden': 'true' });
    const el = h('div', { class: `intro ${mode}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Rev Up' },
      cam,
      rain,
      h('div', { class: 'intro-vignette', 'aria-hidden': 'true' }),
      grain, barTop, barBot,
      markBox,
      h('div', { class: 'intro-cta' }, cta, h('small', { class: 'intro-hint' }, first ? 'Tap anywhere to start' : 'Tap to continue')),
      skip,
    );
    app.root.append(el);

    const film = new IntroFilm(stage, street, { id: hero, paint, trim: car.trim, style }, mode);

    // ---------------- layout ----------------
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = el.getBoundingClientRect();
      film.resize(r.width, r.height, dpr);
      rain.replaceChildren(...makeRain(Math.round(r.width), Math.round(r.height)).map((c, i) => { c.className = i ? 'near' : 'far'; return c; }));
      // where the wordmark lands, for the impact's ring and sparks (layout offsets ignore the slam's transform)
      const mb = markBox.getBoundingClientRect();
      film.mark = { x: (mb.left - r.left + word.offsetLeft + word.offsetWidth / 2) * dpr, y: (mb.top - r.top + word.offsetTop + word.offsetHeight * 0.55) * dpr, w: word.offsetWidth * dpr };
    };

    // ---------------- the DOM side of the timeline ----------------
    let lastBar = -1;
    const setBars = (f: number) => {
      if (Math.abs(f - lastBar) < 0.0005) return;
      lastBar = f;
      barTop.style.transform = `scaleY(${f})`; barBot.style.transform = `scaleY(${f})`;
    };
    /** The wordmark drops onto the frame: from big, blurred and transparent to its place, with a small bounce. */
    const slam = (t: number) => {
      if (t < SEQ.slam) { word.style.opacity = '0'; return; }
      let sc = 1, blur = 0, op = 1;
      if (t < SEQ.impact) { const p = span(t, SEQ.slam, SEQ.impact); sc = lerp(2.8, 1, p * p); blur = 9 * (1 - p); op = clamp(p * 2.5); }
      else { const q = span(t, SEQ.impact, SEQ.impact + 0.2); sc = 1 - 0.045 * Math.sin(Math.PI * q); }
      word.style.opacity = String(op);
      word.style.transform = sc === 1 ? '' : `scale(${sc.toFixed(4)})`;
      word.style.filter = blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : '';
    };
    const clearSlam = () => { word.style.opacity = ''; word.style.transform = ''; word.style.filter = ''; };
    const reveal = (cls: string) => el.classList.add(cls);
    let lastCam = '', lastBg: boolean | null = null;
    /** Apply the film's camera (canvas px → CSS px) and show the street layer when the film needs it. */
    const setCam = (t: number, rest = false) => {
      const c = film.camera(t, rest), d = film.dpr;
      const v = `${(c.ox / d).toFixed(1)}px ${(c.oy / d).toFixed(1)}px|translate(${(c.sx / d).toFixed(1)}px,${(c.sy / d).toFixed(1)}px) scale(${c.z.toFixed(4)})`;
      if (v !== lastCam) { lastCam = v; const [o, tr] = v.split('|'); cam.style.transformOrigin = o; cam.style.transform = tr; }
      const bg = rest || film.bgOn(t);
      if (bg !== lastBg) { lastBg = bg; street.style.visibility = bg ? 'visible' : 'hidden'; }
    };
    let lastRain = -1, lastFast = false;
    /** Rain lives on the compositor: only its strength and its wind change with the shots. */
    const setRain = () => {
      const a = Math.round(film.rainA * 50) / 50;
      if (a !== lastRain) { lastRain = a; rain.style.opacity = String(a); }
      if (film.rainFast !== lastFast) { lastFast = film.rainFast; rain.classList.toggle('fast', lastFast); }
    };
    let cue = 0;
    const cues: [number, () => void][] = [
      [0, () => introCue('whine')], [SEQ.cut1, () => introCue('pass')], [SEQ.cut3, () => introCue('brake')],
      [SEQ.impact, () => { introCue('slam'); music.play('intro'); }],
    ];
    const dom = (t: number, sound: boolean) => {
      if (mode === 'quick') {
        if (t >= QUICK.mark) { reveal('mark-in'); reveal('tag-in'); }
        return;
      }
      setBars(film.bars(t));
      slam(t);
      if (t >= SEQ.slam) reveal('mark-on');
      if (t >= SEQ.impact) reveal('slam');
      if (t >= SEQ.tag) reveal('tag-in');
      if (t >= SEQ.cta) reveal('cta-in');
      while (cue < cues.length && t >= cues[cue][0]) { if (sound) cues[cue][1](); cue++; }
    };

    // ---------------- clock ----------------
    const END = mode === 'quick' ? QUICK.end : SEQ.end;
    let phase: 'film' | 'title' | 'go' | 'out' = 'film';
    let raf = 0, tl = 0, last = 0, restT0 = 0, lastRest = 0;
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));

    const loop = (now: number) => {
      raf = 0;
      if (phase !== 'film') return;
      // the clock never jumps more than 1/20 s, so a slow frame (or a sprite built mid-shot) slows rather than skips
      tl += Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
      if (!film.ready) film.prepare();
      if (tl >= END) { toTitle(); return; }
      setCam(tl); film.draw(tl);
      dom(tl, true); setRain();
      raf = requestAnimationFrame(loop);
    };
    /** The resting title: a light living loop (~30 fps) over one composed plate. */
    const restLoop = (now: number) => {
      raf = 0;
      if (phase === 'out') return;
      raf = requestAnimationFrame(restLoop);
      if (now - lastRest < 31) return;
      lastRest = now;
      film.drawRest((now - restT0) / 1000);
    };
    const toTitle = () => {
      if (phase !== 'film') return;
      phase = 'title';
      cancelAnimationFrame(raf); raf = 0;
      if (cue < cues.length) { cue = cues.length; music.play('intro'); }
      setBars(0); clearSlam();
      for (const c of ['mark-on', 'mark-in', 'slam', 'tag-in', 'cta-in', 'rest']) reveal(c);
      skip.hidden = true;
      restT0 = performance.now();
      setCam(END, true); film.drawRest(0, reduced); setRain();
      if (!reduced) raf = requestAnimationFrame(restLoop);
      cta.focus({ preventScroll: true });
      if (!first) later(finish, reduced ? 600 : 150); // return launch: straight on into the Garage
    };

    const onResize = () => {
      resize(); lastBar = -1; lastCam = ''; lastBg = null;
      if (phase === 'film') { film.prepare(true); setCam(tl); film.draw(tl); dom(tl, false); } else { setCam(END, true); film.drawRest((performance.now() - restT0) / 1000, reduced); }
    };
    const finish = () => {
      if (phase === 'out') return;
      phase = 'out';
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      el.classList.add('out');
      if (!s.settings.introSeen) app.game.setSetting('introSeen', true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
      later(() => { el.remove(); resolve(); }, reduced ? 120 : 320);
    };
    /** The player chose to play: the ignition cue, a surge of the car's lights, then the Garage. */
    const go = () => {
      if (phase === 'film') return toTitle();
      if (phase === 'go') return finish(); // a second tap skips the rest
      if (phase !== 'title') return;
      phase = 'go';
      el.classList.add('go');
      if (!s.settings.muted) ignitionCue(s.activeCar);
      if (!reduced) film.goAt = (performance.now() - restT0) / 1000;
      later(finish, first ? (reduced ? 450 : 950) : 200);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if (phase === 'film') toTitle(); else go();
    };
    skip.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); toTitle(); });
    skip.addEventListener('click', (e) => { e.stopPropagation(); if ((e as MouseEvent).detail === 0) toTitle(); });
    el.addEventListener('pointerup', (e) => { if (e.target === skip) return; e.preventDefault(); go(); });
    cta.addEventListener('click', (e) => { if ((e as MouseEvent).detail === 0) go(); }); // keyboard activation
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    el.tabIndex = -1;
    el.focus({ preventScroll: true });

    // First frame: the overlay is already black. Size the canvas and build the cold open's pieces on the next frame,
    // then start the clock; the street and the hero car are built during the cold open's first beats.
    requestAnimationFrame(() => {
      if (phase !== 'film') return;
      resize();
      if (mode !== 'first') film.prepare(true); else { film.prepare(); film.prepare(); }
      grain.style.backgroundImage = grainTile();
      if (reduced) { toTitle(); return; }
      // dev only: ?introT=1.2 holds the sequence at that second, for reviewing frames
      const hold = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('introT') ?? NaN) : NaN;
      if (hold >= 0) {
        film.prepare(true);
        if (hold >= END) { tl = END; toTitle(); return; }
        tl = hold; setCam(hold); film.draw(hold); dom(hold, false); setRain();
        return;
      }
      last = performance.now();
      setCam(0); film.draw(0); dom(0, true); setRain();
      raf = requestAnimationFrame(loop);
    });
  });
}
