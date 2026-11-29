// 1.18 Mastery Tiers (REWARDFX): every car's tier rewards are defined and placed, the medal draws for every tier, and
// a fully mastered car costs about what a stock one costs per race frame (the rewards bake into the cached sprites).
import { describe, expect, it } from 'vitest';
import { EARNED_ONLY_SLOTS, KIT_SLOT_IDS, SIGNATURE_KIT, kitFitBlock, kitItemFor } from '../src/data/kit';
import { MASTERY } from '../src/data/mastery';
import { TIERS } from '../src/data/masteryTiers';
import { ENABLED_CARS, type CarId } from '../src/data/tables';
import { SLOT_ANCHORS } from '../src/render/carKit';
import { type CarStyle, drawCar, kitAnchors } from '../src/render/car';
import { RIM_DESIGNS, SIG_ART, sigRimArt, tierKit } from '../src/render/masteryKit';
import { drawMasteryMedal, drawMasteryStage } from '../src/render/masteryFx';
import { renderCeremonyFrame } from '../src/ui/masteryCeremony';

const PLAYER_CARS = ENABLED_CARS.map((c) => c.id);
const PATH_CARS = Object.keys(MASTERY) as CarId[];

/** A 2D context that accepts every call and counts the drawing ones (node has no canvas). */
function mockCtx() {
  const ops = { n: 0 };
  const grad = { addColorStop() {} };
  const target: Record<string, unknown> = {
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => null,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), measureText: () => ({ width: 10 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  };
  const DRAW = new Set(['fill', 'stroke', 'fillRect', 'strokeRect', 'drawImage', 'fillText', 'clearRect']);
  const ctx = new Proxy(target, {
    get(t, p: string) {
      if (p in t) return t[p];
      return (..._a: unknown[]) => { if (DRAW.has(p)) ops.n++; };
    },
    set(t, p: string, v) { t[p] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}
// the cached race path builds its sprites on offscreen canvases
(globalThis as unknown as { document: unknown }).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => mockCtx().ctx }) };

describe('mastery tier rewards', () => {
  it('every car with a mastery path has its own rim, livery, flame and underglow tone', () => {
    for (const car of PATH_CARS) {
      const a = SIG_ART[car];
      expect(a, car).toBeTruthy();
      expect(RIM_DESIGNS).toContain(a.rim);
      expect(a.liv.every((c) => /^#[0-9a-f]{6}$/i.test(c)), car).toBe(true);
      expect(a.fc.every((c) => /^#[0-9a-f]{6}$/i.test(c)), car).toBe(true);
      expect(sigRimArt(car)!.rimAccent).not.toBe(sigRimArt(car)!.rimBase);
    }
    for (const c of PLAYER_CARS) expect(MASTERY[c], c).toBeTruthy();
    // at least eight distinct forged designs, and no livery shared by more than two cars
    expect(new Set(PATH_CARS.map((c) => SIG_ART[c].rim)).size).toBeGreaterThanOrEqual(8);
    const liv = new Map<string, number>();
    for (const c of PATH_CARS) liv.set(SIG_ART[c].livery, (liv.get(SIG_ART[c].livery) ?? 0) + 1);
    for (const [, n] of liv) expect(n).toBeLessThanOrEqual(2);
  });

  it('grants every tier piece as a car-locked signature item (badge, glow, callipers, rims, livery, flame, blades)', () => {
    for (const car of PATH_CARS) {
      for (const tier of TIERS) for (const [slot, v] of Object.entries(tierKit(car, tier))) {
        const item = kitItemFor(slot as never, v!);
        expect(item, `${car} ${slot}`).toBeTruthy();
        expect(item!.car).toBe(car);
        expect(kitFitBlock(item!, car), `${car} ${slot}`).toBeNull(); // light blades fit any car at Legend
      }
    }
    expect(SIGNATURE_KIT.filter((i) => i.slot === 'badge').length).toBe(PATH_CARS.length);
    expect(SIGNATURE_KIT.filter((i) => i.slot === 'flame').length).toBe(PATH_CARS.length);
    expect(EARNED_ONLY_SLOTS).toEqual(['badge']);
    expect(KIT_SLOT_IDS).toContain('badge');
    expect(KIT_SLOT_IDS).toContain('flame');
  });

  it('places the badge on the rear quarter of every car (and the flame at the tail)', () => {
    for (const car of PLAYER_CARS) {
      const a = kitAnchors(car);
      for (const key of [...SLOT_ANCHORS.badge, ...SLOT_ANCHORS.flame]) expect(a[key], `${car} ${key}`).toBeTruthy();
      const { x, y, s } = a.badge;
      expect(s, car).toBeGreaterThan(0.12);
      expect(x - s * 0.41, car).toBeGreaterThan(a.arches.r + a.arches.rr); // clear of the rear arch
      expect(x + s * 0.41, car).toBeLessThan(a.arches.f - a.arches.fr);
      expect(y - s / 2, car).toBeGreaterThan(a.sill.y - 0.02);
      expect(y + s / 2, car).toBeLessThan(a.door.y + a.door.h / 2 + 0.12);
    }
  });
});

describe('mastery drawing', () => {
  it('draws the medal for every tier, still and animated, at every size', () => {
    for (const tier of TIERS) for (const size of [12, 24, 48, 160]) for (const t of [0, 0.7, 3.3]) {
      const { ctx, ops } = mockCtx();
      expect(() => drawMasteryMedal(ctx, 50, 50, size, tier, t)).not.toThrow();
      expect(ops.n).toBeGreaterThan(3);
    }
  });

  it('draws every car at every tier, the showroom stage and the ceremony frames without errors', () => {
    for (const car of PATH_CARS) for (const tier of TIERS) {
      const style: CarStyle = { kit: tierKit(car, tier), tier, ...(tier === 'legend' ? { material: 'legend' as const } : {}) };
      const { ctx } = mockCtx();
      expect(() => drawCar(ctx, car, 0, 100, 300, { paint: '#336699', style, detail: true, nitro: 1, light: 0.6 }), `${car} ${tier}`).not.toThrow();
      expect(() => drawCar(ctx, car, 0, 100, 90, { paint: '#336699', style, cache: true, blur: 0.8, wheelAngle: 2, nitro: 1 })).not.toThrow();
      expect(() => { drawMasteryStage(ctx, 'behind', car, 0, 100, 300, style, 1200, 200); drawMasteryStage(ctx, 'front', car, 0, 100, 300, style, 1200, 200); }).not.toThrow();
    }
    const { ctx } = mockCtx();
    for (const ms of [0, 300, 800, 1000, 1600, 4000]) expect(() => renderCeremonyFrame(ctx, 390, 844, { car: 'muscle', tier: 'legend', paint: '#1f3b73', trim: '#111111' }, ms)).not.toThrow();
  });

  it('a fully mastered car costs about what a stock car costs per race frame', () => {
    const frame = (style?: CarStyle) => {
      const { ctx, ops } = mockCtx();
      const o = { paint: '#336699', trim: '#222222', style, cache: true, blur: 0.8, wheelAngle: 3, nitro: 1 };
      drawCar(ctx, 'muscle', 0, 100, 96, o); // builds the sprites
      ops.n = 0;
      const t0 = performance.now();
      for (let i = 0; i < 400; i++) drawCar(ctx, 'muscle', 0, 100, 96, { ...o, wheelAngle: i * 0.1 });
      return { ops: ops.n / 400, ms: (performance.now() - t0) / 400 };
    };
    const stock = frame(), legend = frame({ kit: tierKit('muscle', 'legend'), tier: 'legend', material: 'legend' });
    // logged for the report (draw calls per frame, ms per frame in node with a mock context)
    console.log(`race frame: stock ${stock.ops} draws ${stock.ms.toFixed(4)} ms · legend ${legend.ops} draws ${legend.ms.toFixed(4)} ms`);
    expect(legend.ops).toBeLessThanOrEqual(stock.ops * 1.35 + 2);
  });
});
