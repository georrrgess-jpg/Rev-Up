import { describe, expect, it } from 'vitest';
import { ART_CARS, FACTORY_LOOKS, MID_ENGINE_CARS, PLATFORM_CARS, _geometryForTest, carAnchors, carLengthM, serviceZoneAt, serviceZones } from '../src/render/car';
import { ENGINES } from '../src/audio-voices';
import { REVEAL_SIGNATURE_CARS } from '../src/render/revealFx';
import { CARS, ENABLED_CARS } from '../src/data/tables';
import { bandOf, familyIcon, partArtKey, partArtUrl, partSvg, partTileHtml, qualityGlyph } from '../src/render/parts';
import type { Family, Quality } from '../src/data/tables';

describe('vehicle art', () => {
  it('draws every enabled car with its own body', () => {
    for (const c of ENABLED_CARS) expect(ART_CARS as readonly string[]).toContain(c.id);
    for (const id of ['vireo', 'mako', 'sovereign', 'ardent', 'meridian', 'tempest']) expect(ART_CARS as readonly string[]).toContain(id);
  });

  it('keeps the factory looks in step with the tables', () => {
    for (const id of PLATFORM_CARS) {
      const c = CARS.find((x) => x.id === id)!;
      expect(FACTORY_LOOKS[id]).toEqual({ paint: c.paint, trim: c.trim });
    }
  });

  it('gives every car a distinct length / wheelbase silhouette', () => {
    const sig = new Set(ART_CARS.map((id) => `${carLengthM(id)}`));
    // a few classic cars share lengths, but no two of the supercars do
    const supers = ['vireo', 'mako', 'sovereign', 'super', 'proto', 'ardent', 'meridian', 'tempest'];
    expect(new Set(supers.map((id) => carLengthM(id))).size).toBe(supers.length);
    expect(sig.size).toBeGreaterThan(8);
  });

  it('finds a front fascia near the nose for every car', () => {
    for (const id of ART_CARS) {
      const g = _geometryForTest(id);
      expect(g.front.length).toBeGreaterThan(0);
      // every fascia point sits at the nose (a zero-length arch edge once counted as front-facing)
      for (const p of g.front) expect(p.x, id).toBeGreaterThan(carLengthM(id) * 0.85);
    }
  });

  it('returns service zones inside the body, wheels on the ground', () => {
    for (const id of ART_CARS) {
      const x = 10, y = 300, w = 400;
      for (const hood of [0, 1]) {
        const z = serviceZones(id, x, y, w, hood);
        const { body } = z;
        expect(body.w).toBeGreaterThan(w * 0.95);
        for (const wh of z.wheels) {
          expect(wh.y + wh.h).toBeGreaterThan(y - 1);
          expect(wh.x).toBeGreaterThan(body.x - 1);
          expect(wh.x + wh.w).toBeLessThan(body.x + body.w + 1);
        }
        expect(z.wheels[0].x).toBeLessThan(z.wheels[1].x);
        // the engine box is where the hood is: over the front wheel on front-engined cars, behind the cabin otherwise
        const mid = MID_ENGINE_CARS.includes(id);
        const ec = z.engine.x + z.engine.w / 2;
        expect(mid ? ec < x + w * 0.5 : ec > x + w * 0.5).toBe(true);
        if (hood) expect(z.engine.y).toBeLessThan(serviceZones(id, x, y, w, 0).engine.y);
        expect(serviceZoneAt(z, ec, z.engine.y + z.engine.h / 2)).toBe('engine');
        expect(serviceZoneAt(z, z.wheels[0].x + z.wheels[0].w / 2, z.wheels[0].y + z.wheels[0].h / 2)).toBe('wheels');
        expect(serviceZoneAt(z, -50, -50)).toBe(null);
      }
    }
  });

  it('gives the Circuit supercars their own identities', () => {
    for (const id of ['ardent', 'meridian', 'tempest']) {
      expect(PLATFORM_CARS).toContain(id);
      expect(FACTORY_LOOKS[id]).toEqual({ paint: CARS.find((c) => c.id === id)!.paint, trim: CARS.find((c) => c.id === id)!.trim });
      expect(MID_ENGINE_CARS).toContain(id);
      expect(REVEAL_SIGNATURE_CARS).toContain(id);
      const a = carAnchors(id, 0, 100, 400);
      expect(a.front.x).toBeGreaterThan(a.rear.x);
      expect(a.nose.x).toBeGreaterThan(a.front.x);
      expect(a.roofY).toBeLessThan(a.sillY);
    }
    // the open-top Ardent has no side glass and the lowest roofline; the Meridian has the longest wheelbase
    expect(_geometryForTest('ardent').glass.length).toBe(0);
    const wb = (id: string) => { const a = carAnchors(id, 0, 0, carLengthM(id)); return a.front.x - a.rear.x; };
    for (const id of ART_CARS) if (id !== 'meridian') expect(wb('meridian')).toBeGreaterThan(wb(id));
    expect(carLengthM('meridian')).toBeGreaterThan(carLengthM('sovereign'));
  });

  it('voices the Circuit supercars: a screaming four, a smooth V12, an electric with no burble', () => {
    expect(ENGINES.ardent.cyl).toBe(4);
    expect(ENGINES.ardent.vtec).toBeGreaterThan(0);
    expect(ENGINES.meridian.cyl).toBe(12);
    expect(ENGINES.meridian.lope).toBe(0);
    const t = ENGINES.tempest;
    expect(t.whine).toBeGreaterThan(0.5);
    expect(t.turbo).toBeGreaterThan(0);
    expect(t.sub + t.lope + (t.crackle ?? 0) + (t.misfire ?? 0)).toBe(0);
  });
});

// ---------------------------------------------------------------- opponent-only cars
import { RIVAL_ART_IDS, drawCar } from '../src/render/car';
import { RIVAL_LOOKS, artOf, rivalCarModel } from '../src/data/rivalCars';
import { EVENTS, RIVALS } from '../src/data/tables';

/** A 2D context that accepts every call (gradients included) and counts fills, so drawing can run under Node. */
function fakeCtx() {
  let fills = 0;
  const grad = { addColorStop() {} };
  const target: Record<string, unknown> = { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', filter: 'none' };
  const ctx = new Proxy(target, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === 'fill') return () => { fills++; };
      if (k.startsWith('create')) return () => grad;
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'getTransform') return () => ({ a: 1, b: 0 });
      return () => undefined;
    },
    set(t, k: string, v) { t[k] = v; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, fills: () => fills };
}

describe('opponent-only cars', () => {
  it('has around twenty original designs, each drawn with its own body, model name and length', () => {
    expect(RIVAL_ART_IDS.length).toBeGreaterThanOrEqual(14);
    for (const id of RIVAL_ART_IDS) {
      const lk = RIVAL_LOOKS[id];
      expect(lk, id).toBeTruthy();
      expect(lk.model.length, id).toBeGreaterThan(3);
      expect(lk.L, id).toBe(carLengthM(id));
      expect(ART_CARS as readonly string[]).not.toContain(id);
      for (const o of [{ detail: true, headlights: 1 }, { detail: false, nitro: 1.2, brake: true, blur: 0.8 }, { silhouette: true }]) {
        const f = fakeCtx();
        drawCar(f.ctx, id, 0, 300, 400, { paint: lk.paint, trim: lk.trim, ...o });
        expect(f.fills(), id).toBeGreaterThan(10);
      }
      const g = _geometryForTest(id);
      expect(g.front.length, id).toBeGreaterThan(0);
      const a = carAnchors(id, 0, 100, 400);
      expect(a.nose.x).toBeGreaterThan(a.front.x);
      expect(ENGINES[lk.voice], `${id} voice ${lk.voice}`).toBeTruthy();
    }
    // every design has a different length / wheelbase signature from the roster and from each other
    const sig = (id: string) => { const a = carAnchors(id, 0, 0, carLengthM(id)); return `${carLengthM(id)}|${(a.front.x - a.rear.x).toFixed(2)}`; };
    const all = [...ART_CARS, ...RIVAL_ART_IDS].map(sig);
    expect(all.filter((s, i) => all.indexOf(s) !== i)).toEqual([]);
  });

  it('every look has a model, a length matching its body and a class; roster builds draw their roster body', () => {
    for (const lk of Object.values(RIVAL_LOOKS)) {
      expect(lk.model, lk.id).toBeTruthy();
      expect(lk.L, lk.id).toBe(carLengthM(lk.art));
      expect(ENGINES[lk.voice], lk.id).toBeTruthy();
      if (!RIVAL_ART_IDS.includes(lk.id)) expect(lk.art).toBe(lk.car);
    }
  });

  it('every rival look exists and belongs to the rival’s own performance class (balance unchanged)', () => {
    for (const r of Object.values(RIVALS)) {
      if (!r.look) continue;
      const lk = RIVAL_LOOKS[r.look];
      expect(lk, `${r.id} → ${r.look}`).toBeTruthy();
      expect(lk.car, r.id).toBe(r.car);
      expect(rivalCarModel(r)).toBe(lk.model);
    }
  });

  it('no race puts two rivals in the same-looking car, and the early races show three different bodies', () => {
    for (const e of EVENTS) {
      const looks = e.rivals.map((id) => RIVALS[id].look ?? RIVALS[id].car);
      expect(new Set(looks).size, `${e.id}: ${looks.join(', ')}`).toBe(looks.length);
    }
    for (const id of ['yard-sprint', 'crusher-run', 'rusty-ray', 'cul-de-sac', 'maple-mile', 'foundry-final', 'harbor-launch', 'cliff-esses', 'coast-crown']) {
      const e = EVENTS.find((x) => x.id === id)!;
      const bodies = e.rivals.map((r) => artOf(RIVALS[r]));
      expect(new Set(bodies).size, `${id}: ${bodies.join(', ')}`).toBe(3);
      // and none of them is the roster car the player has at that stage
      expect(bodies.filter((b) => b === 'junker').length, id).toBe(0);
    }
  });
});

// ---- Parts Progression: part art (one drawing per family × tier × quality, cached, the same everywhere)
describe('part art', () => {
  const FAMS: Family[] = ['engine', 'tires', 'turbo', 'transmission', 'aero'];
  const QS: Quality[] = ['std', 'polished', 'mint'];
  const svgOf = (u: string) => decodeURIComponent(u.slice('data:image/svg+xml,'.length)).replace(/'/g, '"');

  it('draws a different picture for every family, tier and quality', () => {
    const seen = new Set<string>();
    for (const f of FAMS) for (let t = 1; t <= 10; t++) for (const q of QS) seen.add(partArtUrl(f, t, q));
    expect(seen.size).toBe(FAMS.length * 10 * QS.length);
  });

  it('caches one self-contained image per part and keeps it small', () => {
    for (const f of FAMS) for (let t = 1; t <= 10; t++) {
      const u = partArtUrl(f, t, 'mint');
      expect(partArtUrl(f, t, 'mint')).toBe(u); // same string: tiles diff equal and never re-render
      const svg = svgOf(u);
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
      expect(u.length, `${f} T${t}`).toBeLessThan(16000); // 1.20: richer art, still one small cached string
      expect(u).not.toMatch(/["#<>]/); // safe inside the tile's src="…" attribute
      // every url(#id) resolves inside the same image
      for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) expect(svg).toContain(`id="${m[1]}"`);
      expect((svg.match(/</g) ?? []).length).toBe((svg.match(/>/g) ?? []).length);
    }
  });

  it('gives tiles a stable markup with the numeral, band and quality shape', () => {
    const a = partTileHtml('engine', 8, 'mint', 'up');
    expect(partTileHtml('engine', 8, 'mint', 'up')).toBe(a);
    expect(a).toContain('<span class="tier" aria-hidden="true">8</span>');
    expect(a).toContain('tb-3');
    expect(a).toContain('class="qtag"');
    expect(a).toContain('aria-label="T8 Engine, Mint"');
    expect(partTileHtml('tires', 2, 'std')).not.toContain('qtag');
    expect(partTileHtml('turbo', 10, 'polished')).toContain(' t10');
    expect([1, 3, 4, 6, 7, 8, 9, 10].map(bandOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('crowns T10 and lights the prototype tiers', () => {
    for (const f of FAMS) {
      expect(svgOf(partArtUrl(f, 10, 'std'))).toContain('#ffd75e'); // the crown
      expect(svgOf(partArtUrl(f, 9, 'std'))).toContain('#8af6ff'); // the glow
      expect(svgOf(partArtUrl(f, 3, 'std'))).not.toContain('#8af6ff');
    }
  });

  // 1.20 Parts & Polish
  it('draws every family × tier × quality without error, inline and cached, with distinct cache keys', () => {
    const keys = new Set<string>();
    for (const f of FAMS) for (let t = 1; t <= 10; t++) for (const q of QS) {
      expect(() => partSvg(f, t, q, { badge: true }), `${f} T${t} ${q}`).not.toThrow();
      const svg = svgOf(partArtUrl(f, t, q));
      expect(svg, `${f} T${t} ${q}`).not.toMatch(/NaN|undefined/);
      keys.add(partArtKey(f, t, q));
    }
    expect(keys.size).toBe(FAMS.length * 10 * QS.length);
    expect(partArtKey('engine', 4.4, 'mint')).toBe(partArtKey('engine', 4, 'mint')); // tiers round like the art
  });

  it('climbs a ladder: bigger, brighter, richer materials at every tier', () => {
    const scale = (svg: string) => Number(/scale\(([\d.]+)\)/.exec(svg)![1]);
    const glow = (svg: string) => Number(/r="31" fill="url\(#aglow\)" opacity="([\d.]+)"/.exec(svg)?.[1] ?? 0);
    for (const f of FAMS) for (let t = 2; t <= 10; t++) {
      const a = svgOf(partArtUrl(f, t - 1, 'std')), b = svgOf(partArtUrl(f, t, 'std'));
      expect(scale(b), `${f} T${t} size`).toBeGreaterThanOrEqual(scale(a));
      expect(glow(b), `${f} T${t} light`).toBeGreaterThanOrEqual(glow(a));
    }
    for (const f of ['engine', 'tires', 'turbo'] as Family[]) {
      expect(svgOf(partArtUrl(f, 1, 'std')), f).toContain('arust'); // T1 is rusty
      expect(svgOf(partArtUrl(f, 6, 'std')), f).toContain('achrome');
      expect(svgOf(partArtUrl(f, 8, 'std')), f).toContain('acarbon');
      expect(svgOf(partArtUrl(f, 9, 'std')), f).toMatch(/agold|ati/);
    }
  });

  it('keeps each tier\'s colour on the big surfaces (T2–T9 except white T5)', () => {
    const hue = (c: string) => { const n = parseInt(c.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 0.08) return -1;
      const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return h * 60; };
    const target: Record<number, number> = { 2: 25, 3: 218, 4: 43, 6: 163, 7: 272, 8: 352, 9: 193 };
    for (const f of ['engine', 'tires', 'turbo'] as Family[]) for (const [t, th] of Object.entries(target)) {
      const svg = svgOf(partArtUrl(f, Number(t), 'std'));
      const stops = [...svg.matchAll(/stop-color="(#[0-9a-f]{6})"/g)].map((m) => hue(m[1])).filter((h) => h >= 0);
      const near = stops.filter((h) => Math.min(Math.abs(h - th), 360 - Math.abs(h - th)) < 30).length;
      expect(near / stops.length, `${f} T${t}`).toBeGreaterThan(0.5);
    }
  });

  it('marks quality by shape and finish, not colour alone', () => {
    for (const f of FAMS) {
      const std = svgOf(partArtUrl(f, 5, 'std')), pol = svgOf(partArtUrl(f, 5, 'polished')), mint = svgOf(partArtUrl(f, 5, 'mint'));
      expect(std).not.toContain('mask=');
      expect(pol).toContain('mask='); // mirror sweep clipped to the part's own silhouette
      expect(mint).toContain('mask=');
    }
    expect(qualityGlyph('polished', 8, 8, 6)).not.toBe(qualityGlyph('mint', 8, 8, 6));
    expect((qualityGlyph('mint', 8, 8, 6).match(/L/g) ?? []).length).toBe(9); // a five-point star
    expect(qualityGlyph('std', 8, 8, 6)).toBe('');
    for (const q of ['polished', 'mint'] as Quality[]) expect(partTileHtml('engine', 3, q)).toContain('class="qfx"');
    expect(partTileHtml('engine', 3, 'std')).not.toContain('qfx');
  });

  it('keeps inline SVG ids unique per drawing (art sheet, family icons)', () => {
    const a = partSvg('tires', 10, 'std', { badge: true }), b = partSvg('tires', 10, 'std', { badge: true });
    expect(a).not.toBe(b);
    expect(a).toContain('>10</text>');
    expect(familyIcon('turbo')).toBe(familyIcon('turbo'));
    for (const f of FAMS) expect(familyIcon(f)).not.toMatch(/url\(#|id="/);
  });
});

// ---- 1.21 Signature parts: fifteen bespoke drawings beside the ladder
import { SIG_IDS, SIGS } from '../src/data/signature';
import { partTileArtUrl, sigEmblemSvg } from '../src/render/parts';

describe('signature part art', () => {
  const QS: Quality[] = ['std', 'polished', 'mint'];
  const svgOf = (u: string) => decodeURIComponent(u.slice('data:image/svg+xml,'.length)).replace(/'/g, '"');

  it('draws every signature part as a valid, self-contained SVG within the size limit', () => {
    for (const id of SIG_IDS) for (let t = 1; t <= 10; t++) for (const q of QS) {
      const f = SIGS[id].f, u = partArtUrl(f, t, q, id), svg = svgOf(u);
      expect(partArtUrl(f, t, q, id)).toBe(u); // cached: the same string every time
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), id).toBe(true);
      expect(svg, `${id} T${t} ${q}`).not.toMatch(/NaN|undefined/);
      expect(u.length, `${id} T${t} ${q}`).toBeLessThan(16000); // the same limit as the ladder art
      expect(u).not.toMatch(/["#<>]/);
      for (const m of svg.matchAll(/(?:url\(#|href="#)([^)"]+)/g)) expect(svg, `${id} ${m[1]}`).toContain(`id="${m[1]}"`);
      expect((svg.match(/</g) ?? []).length).toBe((svg.match(/>/g) ?? []).length);
      expect(() => partSvg(f, t, q, { badge: true, x: id })).not.toThrow();
    }
  });

  it('gives each signature its own picture, distinct from the plain part and from every other signature', () => {
    for (let t = 1; t <= 10; t++) for (const q of QS) {
      const seen = new Set<string>();
      for (const id of SIG_IDS) {
        const f = SIGS[id].f, u = partArtUrl(f, t, q, id);
        expect(u, `${id} T${t} ${q} vs plain`).not.toBe(partArtUrl(f, t, q));
        seen.add(u);
      }
      expect(seen.size).toBe(SIG_IDS.length);
    }
    // and every tier and quality of one signature differs too
    const one = new Set<string>();
    for (let t = 1; t <= 10; t++) for (const q of QS) one.add(partArtUrl('engine', t, q, 'bastion8'));
    expect(one.size).toBe(30);
  });

  it('keys the cache by signature, and leaves plain keys and tiles unchanged', () => {
    expect(partArtKey('engine', 5, 'std')).toBe('engine:5:std');
    expect(partArtKey('engine', 5, 'std', 'bastion8')).toBe('engine:5:std:bastion8');
    expect(partArtKey('engine', 5, 'std', undefined)).toBe(partArtKey('engine', 5, 'std'));
    const keys = new Set<string>();
    for (const id of SIG_IDS) for (let t = 1; t <= 10; t++) for (const q of QS) keys.add(partArtKey(SIGS[id].f, t, q, id));
    expect(keys.size).toBe(SIG_IDS.length * 30);
    expect(partTileArtUrl('turbo', 6, 'mint', 'lumina')).toBe(partArtUrl('turbo', 6, 'mint', 'lumina')); // no raster under Node: the vector
    // an unknown id draws the plain part
    expect(partArtUrl('tires', 4, 'std', 'nope' as never)).toBe(partArtUrl('tires', 4, 'std'));
  });

  it('marks a signature tile with its class, maker colours, emblem tab, and keeps tier and quality marks', () => {
    const a = partTileHtml('engine', 9, 'mint', 'up', '', 'bastion8');
    expect(a).toContain('class="part q-mint fam-engine tb-4 sig sig-bastion8 up"');
    expect(a).toContain('--sg1:#121417');
    expect(a).toContain('class="sigfx"');
    expect(a).toContain('class="sigtag"');
    expect(a).toContain('class="qtag"');
    expect(a).toContain('<span class="tier" aria-hidden="true">9</span>');
    expect(a).toContain('data-art="engine:9:mint:bastion8"');
    expect(a).toContain('aria-label="Bastion Big-Block V8, T9, Mint"');
    expect(partTileHtml('engine', 9, 'mint', 'up', 'Custom', 'bastion8')).toContain('aria-label="Custom"');
    expect(partTileHtml('engine', 9, 'mint', 'up')).not.toMatch(/sig/);
    for (const id of SIG_IDS) expect(sigEmblemSvg(id)).toMatch(/^<svg viewBox/);
    expect(new Set(SIG_IDS.map(sigEmblemSvg)).size).toBe(SIG_IDS.length);
  });

  it('climbs with the tier: larger, brighter, richer fittings, rays from T7, a crown at T10', () => {
    const scale = (svg: string) => Number(/scale\(([\d.]+)\) translate/.exec(svg)![1]);
    const glow = (svg: string) => Number(/r="31" fill="url\(#asg\)" opacity="([\d.]+)"/.exec(svg)![1]);
    for (const id of SIG_IDS) {
      const f = SIGS[id].f;
      for (let t = 2; t <= 10; t++) {
        const a = svgOf(partArtUrl(f, t - 1, 'std', id)), b = svgOf(partArtUrl(f, t, 'std', id));
        expect(scale(b), `${id} T${t}`).toBeGreaterThanOrEqual(scale(a));
        expect(glow(b), `${id} T${t}`).toBeGreaterThan(glow(a));
      }
      const t4 = svgOf(partArtUrl(f, 4, 'std', id)), t9 = svgOf(partArtUrl(f, 9, 'std', id)), t10 = svgOf(partArtUrl(f, 10, 'std', id));
      // the fittings: brushed alloy → polished → chrome → gold
      expect(svgOf(partArtUrl(f, 2, 'std', id)), id).toContain('aalu');
      expect(t4, id).toContain('apal');
      expect(svgOf(partArtUrl(f, 7, 'std', id)), id).toContain('achrome');
      expect(t9, id).toContain('agold');
      expect(t9.length, id).toBeGreaterThan(t4.length);
      expect(t10, id).toContain('aprism');
      expect(svgOf(partArtUrl(f, 5, 'std', id)), id).toContain('filter="url(#afx)"'); // the maker's aura and rim light
      expect(svgOf(partArtUrl(f, 5, 'std', id)), id).toContain(SIGS[id].colors[2]); // drawn in the maker's colours
      expect(svgOf(partArtUrl(f, 5, 'polished', id)), id).toContain('mask='); // quality finish still applies
    }
  });
});

// ---- 1.22 Beyond Ten: T11–T15 part art (a new era above the prism parts)
describe('beyond-ten part art', () => {
  const FAMS: Family[] = ['engine', 'tires', 'turbo', 'transmission', 'aero'];
  const QS: Quality[] = ['std', 'polished', 'mint'];
  const BEYOND = [11, 12, 13, 14, 15];
  const svgOf = (u: string) => decodeURIComponent(u.slice('data:image/svg+xml,'.length)).replace(/'/g, '"');
  const valid = (u: string, tag: string) => {
    const svg = svgOf(u);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), tag).toBe(true);
    expect(svg, tag).not.toMatch(/NaN|undefined|Infinity/);
    expect(u.length, tag).toBeLessThan(16000); // the same limit as T1–T10
    expect(u, tag).not.toMatch(/["#<>]/);
    for (const m of svg.matchAll(/(?:url\(#|href="#)([^)"]+)/g)) expect(svg, `${tag} ${m[1]}`).toContain(`id="${m[1]}"`);
    expect((svg.match(/</g) ?? []).length, tag).toBe((svg.match(/>/g) ?? []).length);
    return svg;
  };

  it('renders every family × T11–T15 × quality (and every signature part) as a valid SVG within the size limit', () => {
    for (const f of FAMS) for (const t of BEYOND) for (const q of QS) {
      valid(partArtUrl(f, t, q), `${f} T${t} ${q}`);
      expect(() => partSvg(f, t, q, { badge: true }), `${f} T${t} ${q}`).not.toThrow();
      expect(partSvg(f, t, q, { badge: true })).toContain(`>${t}</text>`);
    }
    for (const id of SIG_IDS) for (const t of BEYOND) for (const q of QS) valid(partArtUrl(SIGS[id].f, t, q, id), `${id} T${t} ${q}`);
  });

  it('no longer clamps at T10: keys, tiles and bands go to T15 (and clamp there)', () => {
    for (const t of BEYOND) {
      expect(partArtKey('engine', t, 'std')).toBe(`engine:${t}:std`);
      expect(bandOf(t)).toBe(5);
    }
    expect(partArtKey('engine', 99, 'std')).toBe('engine:15:std');
    expect(bandOf(10)).toBe(4);
    const a = partTileHtml('turbo', 13, 'mint', 'up');
    expect(a).toContain('class="part q-mint fam-turbo tb-5 tx t13 up"');
    expect(a).toContain('<span class="bfx" aria-hidden="true"></span>');
    expect(a).toContain('<span class="tier" aria-hidden="true">13</span>');
    expect(a).toContain('aria-label="T13 Turbo, Mint"');
    expect(partTileHtml('turbo', 10, 'mint')).not.toMatch(/bfx|\btx\b/);
    expect(partTileHtml('engine', 15, 'std', '', '', 'bastion8')).toContain('tb-5 tx t15 sig sig-bastion8');
  });

  it('draws a different picture for every family, tier and quality, and every signature at every Beyond tier', () => {
    const seen = new Set<string>();
    for (const f of FAMS) for (let t = 9; t <= 15; t++) for (const q of QS) seen.add(partArtUrl(f, t, q));
    expect(seen.size).toBe(FAMS.length * 7 * QS.length);
    for (const id of SIG_IDS) {
      const s = new Set(BEYOND.map((t) => partArtUrl(SIGS[id].f, t, 'std', id)));
      expect(s.size, id).toBe(BEYOND.length);
      for (const t of BEYOND) expect(partArtUrl(SIGS[id].f, t, 'std', id)).not.toBe(partArtUrl(SIGS[id].f, t, 'std'));
    }
  });

  it('keeps climbing past T10: never smaller, always brighter, each tier in its own material', () => {
    const scale = (svg: string) => Number(/scale\(([\d.]+)\) translate/.exec(svg)![1]);
    const glow = (svg: string) => Number(/r="31" fill="url\(#a(?:glow|sg)\)" opacity="([\d.]+)"/.exec(svg)![1]);
    for (const f of FAMS) for (let t = 11; t <= 15; t++) {
      const a = svgOf(partArtUrl(f, t - 1, 'std')), b = svgOf(partArtUrl(f, t, 'std'));
      expect(scale(b), `${f} T${t} size`).toBeGreaterThan(scale(a));
      expect(glow(b), `${f} T${t} light`).toBeGreaterThan(glow(a));
    }
    for (const id of SIG_IDS) for (let t = 11; t <= 15; t++) {
      const f = SIGS[id].f, a = svgOf(partArtUrl(f, t - 1, 'std', id)), b = svgOf(partArtUrl(f, t, 'std', id));
      expect(scale(b), `${id} T${t}`).toBeGreaterThan(scale(a));
      expect(glow(b), `${id} T${t}`).toBeGreaterThan(glow(a));
    }
    const mat: Record<number, string> = { 11: 'aobsid', 12: 'anavy', 13: 'aquartz', 14: 'avoid', 15: 'aastral' };
    for (const f of ['engine', 'turbo'] as Family[]) for (const t of BEYOND) expect(svgOf(partArtUrl(f, t, 'std')), `${f} T${t}`).toContain(mat[t]);
    for (const f of FAMS) for (const t of BEYOND) {
      const svg = svgOf(partArtUrl(f, t, 'std'));
      expect(svg, `${f} T${t}`).not.toContain('#ffd75e" stroke="#0d1014" stroke-width="1.5"'); // no T10 crown: each tier has its own mark
      expect(svg, `${f} T${t}`).not.toContain('aprism');
    }
  });

  it('leaves every T1–T10 picture and tile byte-identical (fingerprint of 1.21 output)', () => {
    const fnv = (s: string, h: number) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; return h; };
    let h = 0x811c9dc5;
    for (const f of FAMS) for (let t = 1; t <= 10; t++) for (const q of QS) h = fnv(partArtUrl(f, t, q) + partTileHtml(f, t, q, 'up'), h);
    for (const id of SIG_IDS) for (let t = 1; t <= 10; t++) for (const q of QS) h = fnv(partArtUrl(SIGS[id].f, t, q, id) + partTileHtml(SIGS[id].f, t, q, '', ' ', id), h);
    expect(h.toString(16)).toBe('69b85f57');
  });
});

// ---------------------------------------------------------------- 1.23 Supercar Six
import { SIX_ART, SIX_RIMS, SIX_RACE_RIMS } from '../src/render/supercarSix';
import { SIG_ART } from '../src/render/masteryKit';
import { SUPER_LOOK_CARS, kitFitBlock, kitItem } from '../src/data/kit';
import { drawRevealSignature } from '../src/render/revealFx';

describe('Supercar Six art', () => {
  // the cached race path builds its sprites on offscreen canvases
  (globalThis as unknown as { document: unknown }).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx().ctx }) };
  const SIX = ['spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex'];
  const wb = (id: string) => { const a = carAnchors(id, 0, 0, carLengthM(id)); return a.front.x - a.rear.x; };
  /** Bonnet length: from the base of the windscreen to the nose. */
  const bonnet = (id: string) => { const g = _geometryForTest(id); const i = g.tags.lastIndexOf('g'); return carLengthM(id) - g.out[(i + 1) % g.out.length].x; };

  it('gives all six their own body on the showroom platform, with the supercar look and a reveal moment', () => {
    for (const id of SIX) {
      expect(ART_CARS as readonly string[], id).toContain(id);
      expect(PLATFORM_CARS, id).toContain(id);
      expect(SUPER_LOOK_CARS as readonly string[], id).toContain(id);
      expect(REVEAL_SIGNATURE_CARS, id).toContain(id);
      expect(FACTORY_LOOKS[id], id).toEqual(SIX_ART[id].look);
    }
    // mid-engined wedges and track cars open the rear cover; the Raijin and the Nocturne lift a front bonnet
    for (const id of ['spectre', 'corsair', 'zephyr', 'vortex']) expect(MID_ENGINE_CARS).toContain(id);
    for (const id of ['raijin', 'nocturne']) expect(MID_ENGINE_CARS).not.toContain(id);
  });

  it('reads as itself: a distinct length and wheelbase from every car and rival, the Nocturne with the longest bonnet', () => {
    const sig = (id: string) => `${carLengthM(id)}|${wb(id).toFixed(2)}`;
    const others = [...ART_CARS.filter((id) => !SIX.includes(id)), ...RIVAL_ART_IDS].map(sig);
    for (const id of SIX) expect(others, id).not.toContain(sig(id));
    expect(new Set(SIX.map(sig)).size).toBe(6);
    for (const id of ART_CARS) if (id !== 'nocturne') expect(bonnet('nocturne'), id).toBeGreaterThan(bonnet(id));
    // the wedges carry their nose low: the Spectre's and the Corsair's fascia tops out under the Raijin's
    const faceTop = (id: string) => Math.max(..._geometryForTest(id).front.map((p) => p.y));
    expect(faceTop('corsair')).toBeLessThan(faceTop('raijin'));
    expect(faceTop('spectre')).toBeLessThan(faceTop('raijin'));
  });

  it('draws each one close up, lit, open in the bay, at race size, as a silhouette and under its cover', () => {
    for (const id of SIX) {
      const lk = SIX_ART[id].look;
      for (const o of [{ detail: true, headlights: 1, light: 0.7 }, { detail: true, hood: 1, focus: 'engine' as const }, { detail: false, nitro: 1.2, brake: true, blur: 0.8 }, { silhouette: true }, { cover: 1 }]) {
        const f = fakeCtx();
        drawCar(f.ctx, id, 0, 300, 400, { paint: lk.paint, trim: lk.trim, ...o });
        expect(f.fills(), `${id} ${JSON.stringify(o)}`).toBeGreaterThan(10);
      }
      const a = carAnchors(id, 0, 100, 400);
      expect(a.nose.x).toBeGreaterThan(a.front.x);
      expect(a.roofY).toBeLessThan(a.sillY);
    }
  });

  it('has six new rim designs, each readable blurred at race speed', () => {
    const kinds = SIX.map((id) => SIX_ART[id].def.wheel.kind);
    expect(new Set(kinds).size).toBe(6);
    for (const k of kinds) { expect(SIX_RIMS[k as keyof typeof SIX_RIMS], k).toBeTruthy(); expect(SIX_RACE_RIMS[k as keyof typeof SIX_RACE_RIMS].n, k).toBeGreaterThan(0); }
  });

  it('takes every customization: wheel sets, finishes, kits (no exhaust on the electric Zephyr), liveries and the mastery rewards', () => {
    const builds = [
      { wheel: 'forged' as const, livery: 'flames', material: 'chrome' as const, kit: { rimfin: 'gold', spoiler: 'swan', front: 'splitter', arches: 'widebody', hood: 'carbon', exhaust: 'quad', tint: 'dark', decal: 'number', underglow: 'violet', caliper: 'red', leds: 'gold' } },
      { wheel: 'disc' as const, livery: 'twotone', material: 'pearl' as const, kit: { spoiler: 'active', skirts: 'lit', decal: 'bolt' } },
    ];
    for (const id of SIX) {
      const v = `m-${id}`;
      const legend = { kit: { badge: v, underglow: v, caliper: v, rimfin: v, decal: v, flame: v, leds: v }, tier: 'legend' as const, material: 'legend' as const };
      for (const style of [...builds, legend]) for (const cache of [false, true]) {
        const f = fakeCtx();
        expect(() => drawCar(f.ctx, id, 0, 300, cache ? 120 : 400, { paint: SIX_ART[id].look.paint, trim: SIX_ART[id].look.trim, style, cache, nitro: 1, wheelAngle: 1, blur: cache ? 0.8 : 0 }), `${id}`).not.toThrow();
      }
      const art = SIG_ART[id];
      expect(art, id).toBeTruthy();
    }
    // the six signature liveries are new designs, not shared with any other car
    const mine = new Set(SIX.map((id) => SIG_ART[id].livery));
    expect(mine.size).toBe(6);
    for (const [car, a] of Object.entries(SIG_ART)) if (!SIX.includes(car)) expect(mine.has(a.livery), car).toBe(false);
    const ex = kitItem('kit:exhaust:quad');
    if (ex) { expect(kitFitBlock(ex, 'zephyr')).toBeTruthy(); expect(kitFitBlock(ex, 'nocturne')).toBeNull(); }
  });

  it('plays each reveal moment (and a still one with reduced motion)', () => {
    for (const id of SIX) for (const reduced of [false, true]) for (const [ph, t] of [['lights', 0.3], ['turn', 0.4], ['done', 0]] as const) {
      const f = fakeCtx();
      expect(() => drawRevealSignature(f.ctx, id, 0, 300, 400, ph, t, reduced), `${id} ${ph}`).not.toThrow();
    }
  });
});
