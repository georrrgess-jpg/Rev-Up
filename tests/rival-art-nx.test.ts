// 1.23 Supercar Six: the twelve new opponent-only bodies (src/render/rivalArt.ts, looks in src/data/rivalCars.ts).
// The generic opponent-only checks in tests/art.test.ts cover them too (they iterate every RIVAL_ART_IDS entry); this
// file pins the contract with the new races (ids, models and classes) and the details that are new in these designs.
import { describe, expect, it } from 'vitest';
import { ART_CARS, RIVAL_ART_IDS, _geometryForTest, carAnchors, carLengthM, drawCar } from '../src/render/car';
import { RIVAL_ART } from '../src/render/rivalArt';
import { RIVAL_LOOKS, artOf, rivalCarModel } from '../src/data/rivalCars';
import { ENGINES } from '../src/audio-voices';
import { LAUNCH_FX } from '../src/render/raceFx';
import { CARS } from '../src/data/tables';

/** The contract table from the brief: look id → model and performance class. */
const NX: Record<string, [string, string]> = {
  'nx-kei': ['Pocket Kei', 'junker'],
  'nx-pickup': ['Haybale Ranger', 'beater'],
  'nx-wagon': ['Longroof Estate', 'hothatch'],
  'nx-sleeper': ['Sleeper Van', 'muscle'],
  'nx-stallion': ['Stallion GT', 'muscle'],
  'nx-kaze': ['Kaze RX', 'tuner'],
  'nx-brake': ['Brake Royale', 'tourer'],
  'nx-gremlin': ['Gravel Gremlin', 'rally'],
  'nx-gt3': ['Wingman GT3', 'gt'],
  'nx-lmp': ['Endura LMP', 'proto'],
  'nx-monaco': ['Monaco ’62', 'vireo'],
  'nx-volt': ['Volt Arrow', 'tempest'],
};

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

describe('1.23 opponent-only bodies', () => {
  it('registers the twelve looks with exactly the ids, models and classes the new races use', () => {
    for (const [id, [model, car]] of Object.entries(NX)) {
      const lk = RIVAL_LOOKS[id];
      expect(lk, id).toBeTruthy();
      expect(lk.id).toBe(id);
      expect(lk.art, id).toBe(id);
      expect(lk.model, id).toBe(model);
      expect(lk.car, id).toBe(car);
      expect(CARS.some((c) => c.id === car), `${id} class ${car}`).toBe(true);
      expect(RIVAL_ART_IDS, id).toContain(id);
      expect(rivalCarModel({ car: lk.car, look: id })).toBe(model);
      expect(artOf({ car: lk.car, look: id })).toBe(id);
    }
    expect(RIVAL_ART_IDS.length).toBeGreaterThanOrEqual(32);
  });

  it('each has its own body length, a voice, a launch effect and sane lamps', () => {
    for (const id of Object.keys(NX)) {
      const lk = RIVAL_LOOKS[id], a = RIVAL_ART[id];
      expect(lk.L, id).toBe(carLengthM(id));
      expect(a.def.L, id).toBe(lk.L);
      expect(ENGINES[lk.voice], `${id} voice ${lk.voice}`).toBeTruthy();
      expect(LAUNCH_FX[lk.fx], `${id} fx ${lk.fx}`).toBeTruthy();
      expect(lk.trim).toMatch(/^#[0-9a-f]{6}$/i);
      expect(lk.paint).toMatch(/^#[0-9a-f]{6}$/i);
      expect(lk.blurb.length, id).toBeGreaterThan(20);
      // wheels inside the body, lamps on the body
      expect(a.def.rx).toBeGreaterThan(a.def.r);
      expect(a.def.fx).toBeLessThan(a.def.L - a.def.r * 0.8);
      expect(a.lampY).toBeGreaterThan(a.def.sill);
      expect(a.tail.y).toBeGreaterThan(a.def.sill);
      expect(ART_CARS as readonly string[]).not.toContain(id);
    }
  });

  it('draws every one in any paint at close-up, race (lit, boosting, braking) and silhouette', () => {
    for (const id of Object.keys(NX)) {
      const lk = RIVAL_LOOKS[id];
      for (const paint of [lk.paint, '#111111', '#f4f4f4', '#e0b020'])
        for (const o of [{ detail: true, headlights: 1 }, { detail: true, headlights: 0 }, { detail: false, nitro: 1.2, brake: true, blur: 0.8 }, { silhouette: true }]) {
          const f = fakeCtx();
          drawCar(f.ctx, id, 0, 300, 400, { paint, trim: lk.trim, ...o });
          expect(f.fills(), `${id} ${paint}`).toBeGreaterThan(10);
        }
      expect(_geometryForTest(id).front.length, id).toBeGreaterThan(0);
      const an = carAnchors(id, 0, 100, 400);
      expect(an.nose.x, id).toBeGreaterThan(an.front.x);
    }
  });

  it('no two bodies share a length / wheelbase silhouette, new or old', () => {
    const sig = (id: string) => { const a = carAnchors(id, 0, 0, carLengthM(id)); return `${carLengthM(id)}|${(a.front.x - a.rear.x).toFixed(2)}`; };
    const all = [...ART_CARS, ...RIVAL_ART_IDS].map(sig);
    expect(all.filter((s, i) => all.indexOf(s) !== i)).toEqual([]);
  });
});
