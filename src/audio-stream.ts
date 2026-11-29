// Soundtrack streaming maths (pure: no Web Audio, tests read it directly). Owned by the Audio workstream.
//
// Each track is cut into short chunks (scripts/split-music.mjs): chunk k holds source samples [k·L − P, (k+1)·L + P),
// clamped to the track, so neighbours overlap by 2P around every boundary k·L. A pass through the track plays every
// chunk from its own start at its nominal source position (t0 + start/sr) and hands over to the next chunk with a
// short linear (equal-gain) cross-fade inside the overlap: both chunks carry the same audio there, so the sum is the
// original signal. A decoder that keeps the MP3 encoder delay shifts every chunk by the same "lead"; the fade sits
// late enough in the overlap that any lead up to LEAD_MAX still has real audio on both sides (no gap, no click).
import { CHUNK_LEN, CHUNK_PAD, CHUNK_SR, CHUNKS } from './audio-chunks';

export interface ChunkTable { n: number; count: number; len?: number; pad?: number; sr?: number }

/** Seam cross-fade: its centre after the boundary and its length (seconds). */
export const SEAM_CENTRE = 0.03;
export const SEAM_LEN = 0.2;
/** The largest decoder lead (seconds) the seam tolerates. */
export const leadMax = (pad = CHUNK_PAD, sr = CHUNK_SR) => pad / sr - (SEAM_LEN / 2 - SEAM_CENTRE) - 0.005;

export const tableFor = (id: keyof typeof CHUNKS): Required<ChunkTable> => ({ ...CHUNKS[id], len: CHUNK_LEN, pad: CHUNK_PAD, sr: CHUNK_SR });

/** Source sample span [s, e) of chunk k. */
export function chunkSpan(k: number, t: ChunkTable): { s: number; e: number } {
  const L = t.len ?? CHUNK_LEN, P = t.pad ?? CHUNK_PAD;
  return { s: Math.max(0, k * L - P), e: k >= t.count - 1 ? t.n : Math.min(t.n, (k + 1) * L + P) };
}

/** The chunk that plays source sample `pos` (by its nominal span [k·L, (k+1)·L)). */
export function chunkAt(pos: number, t: ChunkTable): number {
  const L = t.len ?? CHUNK_LEN;
  return Math.max(0, Math.min(t.count - 1, Math.floor(pos / L)));
}

/** Track length in seconds. */
export const trackSeconds = (t: ChunkTable) => t.n / (t.sr ?? CHUNK_SR);

export interface PiecePlan {
  k: number;
  /** Context time the chunk's first sample plays (may be in the past: then `offset` skips into it). */
  at: number;
  /** When to call start() and the offset into the buffer then. */
  start: number;
  offset: number;
  /** Seam fade in [from, to] (null for the first chunk of a pass) and fade out (null for the track's last chunk). */
  fadeIn: [number, number] | null;
  fadeOut: [number, number] | null;
  /** When the source can stop (after its fade-out; Infinity = play the buffer out). */
  stop: number;
}

/**
 * Where and how to play chunk k of a pass whose source sample 0 plays at context time t0. `first`: the first chunk
 * of the pass (no fade in: a pass may start mid-chunk). `now`: the earliest time anything can start.
 */
export function planPiece(k: number, t0: number, t: ChunkTable, first: boolean, now: number): PiecePlan {
  const sr = t.sr ?? CHUNK_SR, L = t.len ?? CHUNK_LEN;
  const { s } = chunkSpan(k, t);
  const at = t0 + s / sr;
  const start = Math.max(at, now);
  const seam = (j: number): [number, number] => {
    const c = t0 + (j * L) / sr + SEAM_CENTRE;
    return [c - SEAM_LEN / 2, c + SEAM_LEN / 2];
  };
  const fadeIn = first || k === 0 ? null : seam(k);
  const fadeOut = k >= t.count - 1 ? null : seam(k + 1);
  return { k, at, start, offset: start - at, fadeIn, fadeOut, stop: fadeOut ? fadeOut[1] + 0.02 : Infinity };
}

/** Linear seam gain of a piece at time x (1 outside its fades). */
export function pieceGain(p: Pick<PiecePlan, 'fadeIn' | 'fadeOut'>, x: number): number {
  let g = 1;
  if (p.fadeIn) g = Math.min(g, Math.max(0, Math.min(1, (x - p.fadeIn[0]) / (p.fadeIn[1] - p.fadeIn[0]))));
  if (p.fadeOut) g = Math.min(g, Math.max(0, Math.min(1, (p.fadeOut[1] - x) / (p.fadeOut[1] - p.fadeOut[0]))));
  return g;
}

/** Chunks a pass needs scheduled (start before `horizon`) and decoded (start before `decodeBy`) from chunk `next`. */
export function due(next: number, t0: number, t: ChunkTable, horizon: number, decodeBy: number): { schedule: number[]; decode: number[] } {
  const sr = t.sr ?? CHUNK_SR;
  const schedule: number[] = [], decode: number[] = [];
  for (let k = next; k < t.count; k++) {
    const at = t0 + chunkSpan(k, t).s / sr;
    if (at >= decodeBy) break;
    decode.push(k);
    if (at < horizon) schedule.push(k);
  }
  return { schedule, decode };
}

/** Source position (samples, wrapped to the track) a pass is at, at time x. */
export function passPos(x: number, t0: number, t: ChunkTable): number {
  const n = t.n, sr = t.sr ?? CHUNK_SR;
  return ((Math.round((x - t0) * sr) % n) + n) % n;
}
