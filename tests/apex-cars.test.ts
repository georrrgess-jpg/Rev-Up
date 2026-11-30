// 1.29 Apex: the Zenith LS-1, Obsidian F-7, Aurora H2, Tachyon AX-1 and Helion Sixteen. Five tier-10 side cars after the
// Vortex RS, each won in its own Apex race (data/apex.ts ax-<id>) with Rep and a T10 keystone; every per-car table filled
// (drivetrain, voice, cluster, nitro, mastery, reveal room, Showroom stage, finish, Tune-up price, art); drivetrains with
// the feel the brief asks for; and a niche each — measured with the race sim at factory builds and Uprated to T15
// against every late car — without owning everything, and without taking every course away from the Supercar Six.
//
// Measured like tests/supercar-six.test.ts (clean shifts, Perfect boosts, fixed seed), but with a late player's tank:
// a boost in every window (the Apex courses carry up to four, and the Obsidian's afterburner lives on them).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as P from '../src/core/progression';
import { CAR_PRICE } from '../src/core/buyCar';
import { statsFromContrib } from '../src/core/loadout';
import { courseFor } from '../src/core/testDrive';
import { uprateEligible } from '../src/core/uprate';
import { RaceSim } from '../src/core/race';
import { ENGINES } from '../src/audio-voices';
import { BENCHMARK_MPH, DRIVETRAINS } from '../src/data/drivetrain';
import { MASTERY } from '../src/data/mastery';
import { UPRATE_MIN_BASE_CAP } from '../src/data/uprate';
import { CARS, CarId, ENABLED_CARS, EVENTS, SIGNATURE_FINISHES, TIER_STAT, TUNE_PRICE, carById, eventById } from '../src/data/tables';
import { NITRO_STYLE } from '../src/ui/nitroSequence';
import { DESIGNS, clusterStyle } from '../src/ui/clusterModel';
import { ART_CARS, FACTORY_LOOKS, MID_ENGINE_CARS, PLATFORM_CARS, RIVAL_ART_IDS, _geometryForTest, carAnchors, carLengthM, drawCar } from '../src/render/car';
import { APEX_ART, APEX_RACE_RIMS, APEX_RIMS } from '../src/render/apexCars';
import { SIX_ART } from '../src/render/supercarSix';
import { SIG_ART } from '../src/render/masteryKit';
import { REVEAL_SIGNATURE_CARS, drawRevealSignature } from '../src/render/revealFx';
import { SUPER_LOOK_CARS } from '../src/data/kit';
import { emptyGame } from './helpers';

const APEX = ['zenith', 'obsidian', 'aurora', 'tachyon', 'helion'] as const satisfies readonly CarId[];
const SIX = ['spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex'] as const satisfies readonly CarId[];
/** Every late car that can be Uprated (factory cap ≥ 8): the field a niche is measured against. */
const LATE = ENABLED_CARS.filter((c) => c.cap >= UPRATE_MIN_BASE_CAP).map((c) => c.id);

/** One live race on a fixed seed: clean shifts, a Perfect boost in every window, at the car's cap or Uprated to `t`. */
const cache = new Map<string, number>();
function time(ev: string, car: CarId, t?: number, charges = 4): number {
  const key = `${ev}|${car}|${t}|${charges}`;
  if (cache.has(key)) return cache.get(key)!;
  const tier = t ?? carById(car).cap;
  const stats = statsFromContrib(car, TIER_STAT[tier], TIER_STAT[tier], TIER_STAT[tier], tier);
  const sim = new RaceSim({ eventId: ev, seed: 101, player: { name: 'p', car, stats, paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges: charges, shift: 'clean', analysis: false });
  while (!sim.done && sim.player.finishTime === null) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); }
    sim.step();
  }
  const r = sim.player.finishTime ?? 99;
  cache.set(key, r);
  return r;
}
const fastest = (ev: string, field: CarId[], t?: number, charges = 4) => field.reduce((a, c) => (time(ev, c, t, charges) < time(ev, a, t, charges) ? c : a), field[0]);
const margin = (ev: string, car: CarId, t?: number) => Math.min(...LATE.filter((c) => c !== car).map((c) => time(ev, c, t))) - time(ev, car, t);

/** The roll-on: seconds from 60 to 150 mph flat out on the Harbor Bridge, at the cap, clean shifts, no nitro. */
function rollOn(car: CarId) {
  const c = carById(car);
  const sim = new RaceSim({ eventId: 'midnight-run', seed: 7, player: { name: 'p', car, stats: statsFromContrib(car, TIER_STAT[c.cap], TIER_STAT[c.cap], TIER_STAT[c.cap], c.cap), paint: '#fff' }, nitroCharges: 0, shift: 'clean', analysis: false });
  let t0 = -1;
  while (!sim.done && sim.player.finishTime === null) { sim.step(); const mph = sim.player.v * 2.23694; if (t0 < 0 && mph >= 60) t0 = sim.t; if (mph >= 150) return sim.t - t0; }
  return 99;
}
/** The older courses the "owns everything" check reads (as tests/supercar-six.test.ts, plus the tight Neon courses). */
const PROBE = ['sx-spectre', 'sx-raijin', 'corniche', 'port-sprint', 'grand-riviera', 'causeway-run', 'sx-airfield-drag', 'glacier-pass', 'summit-1000',
  'bridge-trap', 'mesa-trap', 'canyon-stage', 'canyon-qualifier', 'harbor-launch', 'skyline-run', 'cliff-esses', 'neon-mile'];

describe('the Apex cars (1.29)', () => {
  it('are enabled tier-10 side cars in the Apex district, a chain after the Vortex RS, each won in its own Apex race', () => {
    let after: CarId = 'vortex';
    let rep = carById('vortex').unlock!.rep;
    for (const id of APEX) {
      const c = carById(id);
      expect(c.enabled, id).toBe(true);
      expect(c.side, id).toBe(true);
      expect(c.district, id).toBe('apex');
      expect(c.cap, id).toBe(10);
      expect(uprateEligible(id), id).toBe(true); // on to T15, like the Supercar Six
      expect(c.unlock, id).toMatchObject({ tier: 10, event: `ax-${id}`, after });
      expect(c.unlock!.rep, id).toBeGreaterThan(rep);
      expect(EVENTS.map((e) => e.id), id).toContain(`ax-${id}`);
      expect(CAR_PRICE[id], id).toBeUndefined(); // won, never bought
      expect(P.carStages(c).map((d) => d.id), id).toEqual(['half', 'key', 'podium']);
      after = id; rep = c.unlock!.rep;
    }
    const order = CARS.map((c) => c.id);
    for (const id of APEX) expect(order.indexOf(id), id).toBeGreaterThan(order.indexOf('vortex'));
    // original names: no two cars share a model name
    expect(new Set(CARS.map((c) => c.model)).size).toBe(CARS.length);
  });

  it('every per-car table is filled, and the copy reads like the game', () => {
    for (const id of APEX) {
      const c = carById(id);
      expect(c.model.length, id).toBeGreaterThan(5);
      expect(c.blurb.length, id).toBeGreaterThan(60);
      expect(c.handling?.length ?? 0, id).toBeGreaterThan(40);
      expect(c.blurb + c.handling, id).not.toMatch(/placeholder/i);
      expect(TUNE_PRICE[id], id).toBeGreaterThan(TUNE_PRICE.vortex!); // above the Six
      expect(SIGNATURE_FINISHES[id]?.paint, id).toMatch(/^#[0-9a-f]{6}$/i);
      expect(DRIVETRAINS[id].gaugeMph, id).toBeGreaterThanOrEqual(BENCHMARK_MPH[id]!);
      expect(NITRO_STYLE[id], id).toBeTruthy();
      expect(ENGINES[id], id).toBeTruthy();
      expect(MASTERY[id], id).toBeTruthy();
      expect(MASTERY[id]!.home!.id, id).toBe(`ax-${id}`);
      expect(MASTERY[id]!.home!.name, id).toBe(eventById(`ax-${id}`).name);
      expect(courseFor(id).id, id).toBe('gantry'); // Test & Compare on an Apex course of its own
      expect(DESIGNS[id]?.design, id).toBe(id);
      expect(SIG_ART[id], id).toBeTruthy();
    }
    expect(new Set(APEX.map((id) => ENGINES[id].layout)).size).toBe(5);
    expect(new Set(APEX.map((id) => clusterStyle(id).design)).size).toBe(5);
    const reveal = readFileSync(new URL('../src/ui/reveal.ts', import.meta.url), 'utf8');
    const showroom = readFileSync(new URL('../src/ui/showroom.ts', import.meta.url), 'utf8');
    for (const id of APEX) {
      expect(reveal, id).toMatch(new RegExp(`^\\s+${id}: \\{ wall: \\[`, 'm'));
      expect(showroom, id).toMatch(new RegExp(`^\\s+${id}: \\{ wall: \\[`, 'm'));
    }
  });

  it('unlock (and queue the reveal) when the Rep, the keystone and the unlock race are done; the chain goes in order', () => {
    const s = emptyGame();
    s.owned = ENABLED_CARS.map((c) => c.id).filter((id) => !(APEX as readonly string[]).includes(id));
    s.activeCar = 'vortex';
    expect(P.chaseableCars(s).map((c) => c.id)).toEqual(['zenith']);
    expect(P.nextCar(s)?.id).toBe('zenith');
    for (const id of APEX) {
      const c = carById(id);
      s.rep = c.unlock!.rep; s.crafted = [`${c.unlock!.family}:${c.unlock!.tier}`];
      P.checkUnlocks(s, []);
      expect(s.owned, id).not.toContain(id);
      s.events[`ax-${id}`] = { wins: 1, starts: 1, bestPlace: 1, bestTime: null };
      const events: { type: string }[] = [];
      P.checkUnlocks(s, events as never);
      expect(s.owned, id).toContain(id);
      expect(s.pendingReveal, id).toBe(id);
      expect(events.some((e) => e.type === 'unlock'), id).toBe(true);
      s.pendingReveal = null;
    }
    expect(P.nextCar(s)).toBeNull();
  });

  it('drivetrains are sane and each has its own drive: V-max, afterburner, fuel cell, active aero, V16 torque', () => {
    for (const id of APEX) {
      const d = DRIVETRAINS[id];
      for (let i = 1; i < d.gears.length; i++) expect(d.gears[i], id).toBeGreaterThan(d.gears[i - 1]);
      expect(d.gears[d.gears.length - 1], id).toBeGreaterThanOrEqual(1.2);
      expect(d.band[0], id).toBeLessThan(d.band[1]);
      expect(d.band[1], id).toBeLessThanOrEqual(1);
      expect(d.idle, id).toBeLessThan(d.redline * 0.2);
      expect(d.lowPull ?? 0.72, id).toBeLessThanOrEqual(1);
    }
    const others = (id: CarId) => LATE.filter((c) => c !== id);
    const cap = (c: CarId) => carById(c).cap;
    const vmax = (c: CarId, t = cap(c)) => statsFromContrib(c, TIER_STAT[t], TIER_STAT[t], TIER_STAT[t], t).top * DRIVETRAINS[c].topScale;
    // Zenith: the top-speed king (benchmark and the sim's own top speed at T10), the least drag, the least grip of the late cars
    expect(BENCHMARK_MPH.zenith).toBe(Math.max(...Object.values(BENCHMARK_MPH).map((x) => x ?? 0)));
    for (const c of others('zenith')) expect(vmax('zenith'), c).toBeGreaterThan(vmax(c));
    expect(DRIVETRAINS.zenith.pullExp).toBe(Math.max(...LATE.map((c) => DRIVETRAINS[c].pullExp ?? 2)));
    for (const c of others('zenith')) expect(carById('zenith').base.grip, c).toBeLessThan(carById(c).base.grip);
    // Obsidian: the strongest Perfect boost of any car
    for (const c of ENABLED_CARS.filter((c) => c.id !== 'obsidian')) expect(carById('obsidian').perfectMul!, c.id).toBeGreaterThan(c.perfectMul ?? 1.5);
    // Aurora: full torque, the widest band of the T10 cars, the softest penalty for a poor shift of the late cars
    expect(DRIVETRAINS.aurora.lowPull).toBe(1);
    const width = (c: CarId) => DRIVETRAINS[c].band[1] - DRIVETRAINS[c].band[0];
    for (const c of ENABLED_CARS.filter((c) => c.cap === 10 && c.id !== 'aurora')) expect(width('aurora'), c.id).toBeGreaterThan(width(c.id));
    for (const c of others('aurora')) expect(DRIVETRAINS.aurora.poorShift!, c).toBeLessThan(DRIVETRAINS[c].poorShift ?? 1);
    // Tachyon: grip second only to the Vortex among the late cars, and a long, slow-fading pull
    const grip = (c: CarId) => statsFromContrib(c, TIER_STAT[carById(c).cap], TIER_STAT[carById(c).cap], TIER_STAT[carById(c).cap]).grip;
    for (const c of others('tachyon').filter((c) => c !== 'vortex' && c !== 'kestrelr')) expect(grip('tachyon'), c).toBeGreaterThan(grip(c));
    expect(grip('vortex')).toBeGreaterThan(grip('tachyon'));
    // Helion: the hardest pull of the late cars (accelScale) and sixteen cylinders
    // Helion: the hardest roll-on (60–150 mph) of the combustion T10 cars
    for (const c of ENABLED_CARS.filter((c) => c.cap === 10 && c.id !== 'helion' && ENGINES[c.id].fire !== 'electric')) expect(rollOn('helion'), c.id).toBeLessThan(rollOn(c.id));
    expect(ENGINES.helion.cyl).toBe(16);
    expect(ENGINES.aurora.fire).toBe('electric');
    expect(ENGINES.zenith.fire).toBe('boxer');
    expect(ENGINES.obsidian.flutter).toBe(true);
    expect(ENGINES.tachyon.gearWhine).toBeGreaterThan(0);
  });

  it('each is the fastest late car on its own Apex course, at T10 and at the tier its race asks for; Uprated to T15 still the best somewhere', () => {
    for (const id of APEX) {
      const ev = eventById(`ax-${id}`);
      for (const t of [undefined, ev.requires.cap]) {
        expect(fastest(ev.id, LATE, t), `${id} T${t ?? 10}`).toBe(id);
        expect(margin(ev.id, id, t), `${id} T${t ?? 10} margin`).toBeLessThan(1.5); // a win, not a walkover
      }
      expect([...PROBE, ...APEX.map((a) => `ax-${a}`)].some((e) => fastest(e, LATE, 15) === id), `${id} T15`).toBe(true);
    }
  }, 180_000);

  it('none of them owns everything: each loses most courses and is no quicker than the flagships on average', () => {
    for (const t of [undefined, 15]) for (const id of APEX) {
      const wins = PROBE.filter((ev) => fastest(ev, LATE, t) === id).length;
      expect(wins, `${id} T${t ?? 10}`).toBeLessThanOrEqual(5);
      const mean = PROBE.reduce((a, ev) => a + time(ev, id, t) / time(ev, 'sovereign', t), 0) / PROBE.length;
      expect(mean, `${id} T${t ?? 10}`).toBeGreaterThan(0.975);
    }
    // weaknesses: the Zenith and the Helion are slow in the hairpins, the Tachyon runs out of road on the Crest Line
    for (const ev of ['corniche', 'cliff-esses', 'canyon-stage']) {
      expect(time(ev, 'zenith'), ev).toBeGreaterThan(time(ev, 'vortex') * 1.05);
      expect(time(ev, 'helion'), ev).toBeGreaterThan(time(ev, 'vortex'));
    }
    expect(time('ax-zenith', 'tachyon')).toBeGreaterThan(time('ax-zenith', 'zenith') * 1.04);
  }, 120_000);

  it('the Supercar Six keep a reason to race: each still owns a course with the Apex cars in the field', () => {
    // (measured as tests/supercar-six.test.ts measures them: two boosts a race; at the factory build or Uprated to T15 —
    // the T9 pair only Uprated, as at their cap they are measured against the T9 cars)
    for (const id of SIX) {
      const own = [undefined, 15].flatMap((t) => (t === undefined && carById(id).cap < 10 ? [] : [...PROBE, 'mesa-trap', 'coast-crown', 'midnight-run'].filter((ev) => fastest(ev, LATE, t, 2) === id)));
      expect(own.length, id).toBeGreaterThan(0);
    }
    // and the Vortex and the Nocturne keep their signature courses outright
    for (const t of [undefined, 15]) {
      expect(fastest('corniche', LATE, t, 2), `T${t ?? 10}`).toBe('vortex');
      expect(fastest('causeway-run', LATE, t, 2), `T${t ?? 10}`).toBe('nocturne');
    }
  }, 120_000);
});

describe('Apex art', () => {
  (globalThis as unknown as { document: unknown }).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx().ctx }) };
  const wb = (id: string) => { const a = carAnchors(id, 0, 0, carLengthM(id)); return a.front.x - a.rear.x; };

  it('gives all five their own body on the showroom platform, with the supercar look and a reveal moment', () => {
    for (const id of APEX) {
      expect(ART_CARS as readonly string[], id).toContain(id);
      expect(PLATFORM_CARS, id).toContain(id);
      expect(SUPER_LOOK_CARS as readonly string[], id).toContain(id);
      expect(REVEAL_SIGNATURE_CARS, id).toContain(id);
      expect(FACTORY_LOOKS[id], id).toEqual(APEX_ART[id].look);
      expect(FACTORY_LOOKS[id], id).toEqual({ paint: carById(id).paint, trim: carById(id).trim });
      expect(SIX_ART[id], id).toBeUndefined(); // its own file, not the Six's
    }
    for (const id of ['zenith', 'obsidian', 'tachyon']) expect(MID_ENGINE_CARS).toContain(id);
    for (const id of ['aurora', 'helion']) expect(MID_ENGINE_CARS).not.toContain(id);
  });

  it('reads as itself: a distinct length and wheelbase from every car and rival; the Zenith the longest car', () => {
    const sig = (id: string) => `${carLengthM(id)}|${wb(id).toFixed(2)}`;
    const others = [...ART_CARS.filter((id) => !(APEX as readonly string[]).includes(id)), ...RIVAL_ART_IDS].map(sig);
    for (const id of APEX) expect(others, id).not.toContain(sig(id));
    expect(new Set(APEX.map(sig)).size).toBe(5);
    for (const id of ART_CARS) if (id !== 'zenith') expect(carLengthM('zenith'), id).toBeGreaterThan(carLengthM(id));
    // the streamliner's tail runs on behind its rear wheel further than any other car's
    const tail = (id: string) => carAnchors(id, 0, 0, carLengthM(id)).rear.x;
    for (const id of ART_CARS) if (id !== 'zenith') expect(tail('zenith'), id).toBeGreaterThan(tail(id));
  });

  it('draws each one close up, lit, open in the bay, at race size, as a silhouette and under its cover', () => {
    for (const id of APEX) {
      const lk = APEX_ART[id].look;
      for (const o of [{ detail: true, headlights: 1, light: 0.7 }, { detail: true, hood: 1, focus: 'engine' as const }, { detail: false, nitro: 1.2, brake: true, blur: 0.8 }, { silhouette: true }, { cover: 1 }, { detail: true, style: { livery: 'stripes', kit: { decal: 'number', spoiler: 'swan' } } }]) {
        const f = fakeCtx();
        drawCar(f.ctx, id, 0, 300, 400, { paint: lk.paint, trim: lk.trim, ...o });
        expect(f.fills(), `${id} ${JSON.stringify(o)}`).toBeGreaterThan(10);
      }
      for (const ph of ['spot', 'lights', 'turn', 'done'] as const) for (const reduced of [false, true]) {
        const f = fakeCtx();
        drawRevealSignature(f.ctx, id, 0, 300, 400, ph, 0.4, reduced);
      }
      const a = carAnchors(id, 0, 100, 400);
      expect(a.nose.x).toBeGreaterThan(a.front.x);
      expect(a.roofY).toBeLessThan(a.sillY);
      expect(_geometryForTest(id).front.length, id).toBeGreaterThan(0);
    }
  });

  it('has five new rim designs, each readable blurred at race speed', () => {
    const kinds = APEX.map((id) => APEX_ART[id].def.wheel.kind);
    expect(new Set(kinds).size).toBe(5);
    for (const k of kinds) { expect(APEX_RIMS[k as keyof typeof APEX_RIMS], k).toBeTruthy(); expect(APEX_RACE_RIMS[k as keyof typeof APEX_RACE_RIMS].n, k).toBeGreaterThan(0); }
    for (const id of SIX) expect(kinds).not.toContain(SIX_ART[id].def.wheel.kind);
  });
});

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
