import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { trackFor } from '../src/audio-tracks';
import { CHUNK_LEN, CHUNK_PAD, CHUNK_SR, CHUNKS } from '../src/audio-chunks';
import { chunkAt, chunkSpan, due, leadMax, passPos, pieceGain, planPiece, SEAM_LEN, tableFor, trackSeconds } from '../src/audio-stream';

const IDS = ['garage', 'race', 'show'] as const;

describe('recorded soundtrack', () => {
  it('maps every scene to a track', () => {
    expect(trackFor('garage')).toBe('garage');
    expect(trackFor('race')).toBe('race');
    expect(trackFor('intro')).toBe('show');
    expect(trackFor('results', true)).toBe('show');
    expect(trackFor('results', false)).toBe('garage');
    expect(trackFor('off')).toBeNull();
  });

  it('ships each track as short chunks, small enough for a phone, and no media element anywhere', () => {
    for (const id of IDS) {
      const files = readdirSync(`public/media/music/${id}`).filter((f) => f.endsWith('.mp3')).sort();
      expect(files.length).toBe(CHUNKS[id].count);
      const bytes = files.reduce((a, f) => a + statSync(`public/media/music/${id}/${f}`).size, 0);
      expect(bytes).toBeLessThan(3_000_000);
      expect(trackSeconds(tableFor(id))).toBeGreaterThan(100);
      // one decoded chunk (stereo float at 48 kHz) stays a few MB, never the whole track
      expect(((CHUNK_LEN + 2 * CHUNK_PAD) / CHUNK_SR) * 48000 * 2 * 4).toBeLessThan(5_000_000);
    }
    expect(existsSync('public/media/music/garage.mp3')).toBe(false); // the whole-track files are gone from the build
    for (const f of readdirSync('src').filter((f) => f.startsWith('audio'))) {
      const src = readFileSync(`src/${f}`, 'utf8').replace(/\/\/.*$/gm, '');
      expect(src, f).not.toMatch(/new Audio\(|createElement\(['"](audio|video)|createMediaElementSource|HTMLAudioElement/);
    }
  });
});

describe('chunk streaming maths', () => {
  const t = { n: CHUNK_LEN * 3 + 5 * CHUNK_SR, count: 4, len: CHUNK_LEN, pad: CHUNK_PAD, sr: CHUNK_SR };

  it('chunks cover the track with an overlap of 2P around every boundary', () => {
    expect(chunkSpan(0, t)).toEqual({ s: 0, e: CHUNK_LEN + CHUNK_PAD });
    expect(chunkSpan(1, t)).toEqual({ s: CHUNK_LEN - CHUNK_PAD, e: 2 * CHUNK_LEN + CHUNK_PAD });
    expect(chunkSpan(3, t)).toEqual({ s: 3 * CHUNK_LEN - CHUNK_PAD, e: t.n });
    expect(chunkAt(0, t)).toBe(0);
    expect(chunkAt(CHUNK_LEN - 1, t)).toBe(0);
    expect(chunkAt(CHUNK_LEN, t)).toBe(1);
    expect(chunkAt(t.n + 5, t)).toBe(3);
  });

  it('every seam cross-fade sums to exactly 1 and sits inside the overlap for any decoder lead up to leadMax', () => {
    expect(leadMax()).toBeGreaterThan(0.06); // LAME's delay plus a decoder's own (≈1105 samples ≈ 25 ms) fits easily
    const t0 = 10;
    for (let k = 0; k < t.count - 1; k++) {
      const a = planPiece(k, t0, t, k === 0, 0), b = planPiece(k + 1, t0, t, false, 0);
      expect(a.fadeOut).toEqual(b.fadeIn);
      const [f0, f1] = b.fadeIn!;
      expect(f1 - f0).toBeCloseTo(SEAM_LEN, 9);
      for (let x = f0 - 0.05; x <= f1 + 0.05; x += 0.001) expect(pieceGain(a, x) + pieceGain(b, x)).toBeCloseTo(1, 9);
      for (const lead of [0, 0.025, leadMax()]) {
        // real audio of chunk k ends at t0 + e/sr + lead; chunk k+1's starts at t0 + s/sr + lead
        expect(t0 + chunkSpan(k + 1, t).s / CHUNK_SR + lead).toBeLessThanOrEqual(f0 + 1e-9);
        expect(t0 + chunkSpan(k, t).e / CHUNK_SR + lead).toBeGreaterThanOrEqual(f1);
      }
      expect(a.stop).toBeGreaterThan(f1);
      expect(a.stop).toBeLessThan(t0 + chunkSpan(k, t).e / CHUNK_SR);
    }
    expect(planPiece(t.count - 1, t0, t, false, 0).stop).toBe(Infinity);
  });

  it('a pass started mid-chunk (Garage resume) starts at once with the right offset and no fade', () => {
    const pos = CHUNK_LEN + 4 * CHUNK_SR; // 4 s into chunk 1
    const now = 50;
    const t0 = now - pos / CHUNK_SR;
    const p = planPiece(chunkAt(pos, t), t0, t, true, now);
    expect(p.k).toBe(1);
    expect(p.start).toBe(now);
    expect(p.offset).toBeCloseTo(4 + CHUNK_PAD / CHUNK_SR, 9);
    expect(p.fadeIn).toBeNull();
    expect(passPos(now, t0, t)).toBe(pos);
    expect(passPos(t0 + trackSeconds(t) + 1, t0, t)).toBe(CHUNK_SR);
  });

  it('decodes at most a couple of chunks ahead and schedules only what is due', () => {
    const t0 = 0;
    const d = due(0, t0, t, 1.5, 6);
    expect(d.schedule).toEqual([0]);
    expect(d.decode).toEqual([0]);
    const later = due(1, t0, t, CHUNK_LEN / CHUNK_SR - 0.2, CHUNK_LEN / CHUNK_SR + 4);
    expect(later.schedule).toEqual([1]); // chunk 1 starts P before the boundary
    expect(later.decode).toEqual([1]);
    expect(due(0, t0, t, 1e9, 1e9).decode.length).toBe(4);
  });
});

// Render a real seam from the shipped chunks (decoded by ffmpeg) with the player's own plan and compare with the
// master: no gap, no click, whether or not the decoder trims the MP3 encoder delay.
let ffmpeg = true;
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { ffmpeg = false; }
const pcm = (f: string): Float32Array => {
  const b: Buffer = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-ac', '1', '-ar', String(CHUNK_SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
};

describe.runIf(ffmpeg && existsSync('media-src/music/garage.mp3'))('seam render', () => {
  it('chunk seams are continuous against the master (lead 0 and a 1105-sample decoder lead)', () => {
    const tab = tableFor('garage');
    const master = pcm('media-src/music/garage.mp3');
    const chunks = [0, 1, 2].map((k) => pcm(`public/media/music/garage/${String(k).padStart(2, '0')}.mp3`));
    for (const lead of [0, 1105]) {
      for (const k of [0, 1]) {
        const a = planPiece(k, 0, tab, k === 0, 0), b = planPiece(k + 1, 0, tab, false, 0);
        const boundary = (k + 1) * CHUNK_LEN;
        const sa = chunkSpan(k, tab).s, sb = chunkSpan(k + 1, tab).s;
        // output sample i (source position) plays at context time (i + lead)/sr, as every chunk is shifted alike
        const out = (i: number) => {
          const x = (i + lead) / CHUNK_SR;
          const va = i - sa >= 0 && i - sa < chunks[k].length ? chunks[k][i - sa] : 0;
          const vb = i - sb >= 0 && i - sb < chunks[k + 1].length ? chunks[k + 1][i - sb] : 0;
          return va * pieceGain(a, x) + vb * pieceGain(b, x);
        };
        const stats = (from: number, to: number) => {
          let err = 0, jump = 0, ref = 0;
          for (let i = from; i < to; i++) {
            err += (out(i) - master[i]) ** 2;
            jump = Math.max(jump, Math.abs(out(i) - out(i - 1)));
            ref = Math.max(ref, Math.abs(master[i] - master[i - 1]));
          }
          return { rms: Math.sqrt(err / (to - from)), jump, ref };
        };
        // the cross-fade window in source samples (its times shifted back by the lead), with a margin
        const f0 = Math.floor(b.fadeIn![0] * CHUNK_SR) - lead - 400, f1 = Math.ceil(b.fadeIn![1] * CHUNK_SR) - lead + 400;
        expect(f0).toBeLessThan(boundary);
        const seam = stats(f0, f1);
        const inner = stats(f0 - 60000, f1 - 60000); // the same length well inside chunk k
        expect(seam.rms, `seam ${k + 1} lead ${lead}`).toBeLessThan(inner.rms * 1.6 + 0.002); // lossy re-encode only
        // level through the fade, in 5 ms windows: within ±1.5 dB of the master (no dip, no doubling; MP3 re-encoding alone moves a 5 ms window by about 1 dB)
        for (let w = f0; w + 220 <= f1; w += 220) {
          let eo = 0, em = 0;
          for (let i = w; i < w + 220; i++) { eo += out(i) ** 2; em += master[i] ** 2; }
          if (em / 220 < 1e-4) continue;
          expect(10 * Math.log10(eo / em), `seam ${k + 1} lead ${lead} at ${w}`).toBeGreaterThan(-1.5);
          expect(10 * Math.log10(eo / em), `seam ${k + 1} lead ${lead} at ${w}`).toBeLessThan(1.5);
        }
        expect(seam.jump, `seam ${k + 1} lead ${lead}`).toBeLessThan(seam.ref * 1.15 + 0.01); // no click
      }
    }
  });
});
