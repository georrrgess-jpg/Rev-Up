// scratch probe (deleted before finishing): legacy vs new camera and physics transitions
import { it } from 'vitest';
import { LADDER_BUILDS, buildStats } from './ladder';
import { accelSteps, brakingZones, drive, judder, screenMotion, type Clock } from './raceFrames';
import { RaceCamera, type CamInput, type CamView } from '../src/ui/raceCamera';
import { carById, eventById } from '../src/data/tables';
import type { RaceSetup } from '../src/core/race';

/** The 1.13 camera, copied from raceScreen.draw (per-frame easing, instantaneous-speed look-ahead, no smoothing). */
function legacy() {
  let zoom = 0, zoomTarget = 0, lookT = 0, finishLock = 0;
  return (i: CamInput): CamView => {
    const { W, H } = i;
    const player = i.racers.find((r) => r.isPlayer)!;
    const ppm0 = Math.min(W * 0.42, H * 0.27) / 4.3;
    const rivals = i.racers.filter((r) => !r.isPlayer);
    const nearest = rivals.reduce((b, r) => (Math.abs(r.x - player.x) < Math.abs(b.x - player.x) ? r : b), rivals[0] ?? player);
    const xs = i.racers.map((r) => r.x);
    const packSpan = Math.max(...xs) - Math.min(...xs);
    const span = packSpan * ppm0 * 0.45 < W * 0.8 ? packSpan : Math.abs(nearest.x - player.x);
    const launchDrama = i.drama && (i.countdown > 0 || i.simT < 0.9);
    const passDrama = i.drama && !launchDrama && !!i.foe && Math.abs(i.foe.x - player.x) < 14;
    const finishDrama = i.drama && !launchDrama && i.length - player.x < 45;
    const dramaMul = launchDrama ? 1.22 : passDrama || finishDrama ? 1.12 : 1;
    const target = Math.max(ppm0 * 0.5, Math.min(ppm0, (W * 0.78) / (span + 9))) * dramaMul;
    if (!zoomTarget || Math.abs(target / zoomTarget - 1) > 0.1) zoomTarget = target;
    zoom = zoom ? zoom + (zoomTarget - zoom) * 0.03 : target;
    const ppm = zoom;
    const focus = launchDrama ? [player.x] : passDrama && i.foe ? [player.x, i.foe.x] : packSpan * ppm < W * 0.8 ? xs : [player.x, nearest.x];
    const mid = (Math.max(...focus) + Math.min(...focus)) / 2;
    lookT += ((i.zoneEta < 2.5 && player.v > 1 ? 0.12 : 0) - lookT) * 0.05;
    const pace = Math.min(1, player.v / (i.vGauge * 0.8));
    const lookAhead = lookT - 0.05 * i.surge + 0.08 * pace * pace;
    let camX = mid - (W * (0.48 - lookAhead)) / ppm;
    camX = Math.min(camX, player.x - (W * 0.18) / ppm);
    camX = Math.max(camX, player.x - (W * (0.62 - lookAhead)) / ppm);
    camX = Math.min(camX, player.x - (i.playerLen + i.room) * i.playerDepth - (W * 0.04) / ppm);
    const lockX = i.length - (W * 0.62) / ppm;
    if (i.drama && player.x > i.length - (W * 0.55) / ppm) finishLock = Math.min(1, finishLock + 1 / 60 / 0.18);
    if (finishLock > 0) camX = camX + (Math.min(camX, lockX) - camX) * finishLock;
    return { camX, ppm, dramaMul, u: ((player.x - camX) * ppm) / W };
  };
}

const CASES: [string, number][] = [['stock-cup', 0], ['cliff-esses', 1], ['canyon-stage', 1], ['corniche', 0]];

it.skipIf(!process.env.PROBE)('camera probe', () => {
  const rows: string[] = [];
  for (const [id, bi] of CASES) {
    const b = LADDER_BUILDS[id][bi];
    const e = eventById(id);
    const setup: RaceSetup = { eventId: id, seed: 707, player: { name: 'p', car: b.car, stats: buildStats(b, e.partCap), paint: '#fff', perfectMul: carById(b.car).perfectMul }, nitroCharges: 2 };
    for (const clock of ['steady', 'phone', 'slow'] as Clock[]) for (const mode of ['legacy', 'new'] as const) {
      const cam = mode === 'legacy' ? legacy() : (() => { const c = new RaceCamera(); return (i: CamInput) => c.update(i); })();
      const { frames, steps } = drive(setup, cam, { clock, interpolate: mode === 'new' });
      const zones = brakingZones(steps);
      let range = 0, jerk = 0, rev = 0, move = 0;
      for (const [s0, s1] of zones) {
        const m = screenMotion(frames, steps[s0].t - 0.3, Math.min(steps[s1].t + 1.2, frames[frames.length - 1].t - 1));
        range = Math.max(range, m.range); jerk = Math.max(jerk, m.maxJerk); rev = Math.max(rev, m.reversals); move = Math.max(move, m.maxMove);
      }
      const all = screenMotion(frames, 1.2, frames[frames.length - 1].t - 1);
      const j = judder(frames.filter((f) => f.t > 1));
      const downs = steps.filter((s) => s.down).length;
      const zr = frames.filter((f) => f.t > 3).map((f) => f.ppm); rows.push(`zoom ${Math.min(...zr).toFixed(1)}-${Math.max(...zr).toFixed(1)} ` + `${id.padEnd(13)} ${clock.padEnd(6)} ${mode.padEnd(6)} zones ${zones.length} downs ${downs} | per zone: range ${range.toFixed(1)} px, max move ${move.toFixed(2)} px/f, jerk ${jerk.toFixed(2)} px, reversals ${rev} | race: jerk ${all.maxJerk.toFixed(2)} rev ${all.reversals} | judder worst ${(j.worst * 100).toFixed(0)}% mean ${(j.mean * 100).toFixed(1)}%`);
      if (clock === 'steady' && mode === 'new') {
        const a = accelSteps(steps.filter((s) => s.t > 1));
        rows.push(`   accel steps (m/s² per step): brake on ${a.brakeOn.toFixed(1)} off ${a.brakeOff.toFixed(1)} downshift ${a.down.toFixed(1)} cut ${a.cut.toFixed(1)} bog ${a.bog.toFixed(1)} any ${a.any.toFixed(1)}`);
      }
    }
  }
  console.log(rows.join('\n'));
}, 600_000);
