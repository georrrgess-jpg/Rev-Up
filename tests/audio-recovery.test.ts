// 1.30 iPhone audio recovery: the sound system starts on a tap, resumes inside taps, rebuilds only when a resume has
// already failed (or the context is closed or frozen), never more than once per tap burst, and never loses the old
// context when the browser refuses a new one. Runs in node against a fake AudioContext that behaves like iOS Safari.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (e?: unknown) => void;

class P { value = 0; setValueAtTime() { return this; } linearRampToValueAtTime() { return this; } setTargetAtTime() { return this; } cancelScheduledValues() { return this; } exponentialRampToValueAtTime() { return this; } }
class N {
  gain = new P(); frequency = new P(); Q = new P(); threshold = new P(); knee = new P(); ratio = new P(); attack = new P(); release = new P();
  type = ''; buffer: unknown = null; onended: null | (() => void) = null;
  connect(n: unknown) { return n; } disconnect() { /* */ } start() { /* */ } stop() { /* */ }
}

interface Plan { maxLive: number; resumeWorks: boolean }
const plan: Plan = { maxLive: 4, resumeWorks: true };
let made: FakeAC[] = [];

class FakeAC {
  state: string = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  destination = new N();
  private ls: Listener[] = [];
  constructor() {
    if (made.filter((c) => c.state !== 'closed').length >= plan.maxLive) throw new Error('too many contexts');
    made.push(this);
  }
  createGain() { return new N(); }
  createDynamicsCompressor() { return new N(); }
  createBiquadFilter() { return new N(); }
  createBufferSource() { return new N(); }
  createBuffer(_c: number, n: number) { const d = new Float32Array(n); return { getChannelData: () => d, duration: n / 8000 }; }
  resume() {
    // iOS: a resume outside a grant (or while interrupted) never settles
    if (!plan.resumeWorks) return new Promise<void>(() => undefined);
    this.state = 'running'; this.ls.forEach((f) => f());
    return Promise.resolve();
  }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  addEventListener(_t: string, f: Listener) { this.ls.push(f); }
}

const docListeners = new Map<string, Listener[]>();
/** One tap as iOS fires it: pointerup, touchend, click. */
const tap = () => { for (const t of ['pointerup', 'touchend', 'click']) for (const f of docListeners.get(t) ?? []) f(); };

let A: typeof import('../src/audio');

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
  made = []; plan.maxLive = 4; plan.resumeWorks = true;
  docListeners.clear();
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = { AudioContext: FakeAC, addEventListener() { /* */ } };
  g.document = { hidden: false, body: null, head: null, addEventListener(t: string, f: Listener) { docListeners.set(t, [...(docListeners.get(t) ?? []), f]); } };
  vi.resetModules();
  A = await import('../src/audio');
});
afterEach(() => { vi.useRealTimers(); });

describe('iPhone audio recovery', () => {
  it('the first tap creates one context and runs it; later taps never rebuild a working context', async () => {
    tap();
    expect(made.length).toBe(1);
    await Promise.resolve();
    expect(A.live()?.ctx.state).toBe('running');
    const c = A.live()!.ctx as unknown as FakeAC;
    for (let i = 0; i < 5; i++) { c.currentTime += 0.5; vi.advanceTimersByTime(500); tap(); }
    expect(made.length).toBe(1);
  });

  it('a stuck context is resumed in the tap first; only a tap after that failed rebuilds, once', () => {
    tap();
    const first = A.live()!.ctx as unknown as FakeAC;
    // the context gets suspended (a call, Siri) and iOS ignores resume for now
    plan.resumeWorks = false;
    first.state = 'suspended';
    tap(); // resume attempt, no rebuild yet
    expect(made.length).toBe(1);
    vi.advanceTimersByTime(1000); // the resume never landed: counted as failed
    plan.resumeWorks = true;
    tap(); // one tap fires three events: still only one new context
    expect(made.length).toBe(2);
    expect(first.state).toBe('closed');
    expect(A.live()!.ctx).toBe(made[1]);
  });

  it('when the browser refuses a new context, the old one is kept (sound is never left with nothing)', () => {
    tap();
    const first = A.live()!.ctx as unknown as FakeAC;
    plan.resumeWorks = false;
    plan.maxLive = 1; // iOS: no more contexts allowed
    first.state = 'interrupted';
    tap();
    vi.advanceTimersByTime(1000);
    tap();
    expect(A.live()).not.toBeNull();
    expect(A.live()!.ctx).toBe(first);
  });

  it('a frozen clock ("running" but silent) is detected and the next tap rebuilds', async () => {
    tap();
    await Promise.resolve();
    const first = A.live()!.ctx as unknown as FakeAC;
    expect(first.state).toBe('running');
    // the clock moves, then freezes
    first.currentTime = 1; vi.advanceTimersByTime(500);
    first.currentTime = 2; vi.advanceTimersByTime(500);
    vi.advanceTimersByTime(2500); // frozen at 2 for 2.5 s
    tap();
    expect(made.length).toBe(2);
    expect(A.live()!.ctx).toBe(made[1]);
  });

  it('a rebuild tells every listener (music and the race engine come back on the new context)', () => {
    let replaced = 0;
    A.onContextReplaced(() => { replaced++; });
    tap();
    plan.resumeWorks = false;
    (A.live()!.ctx as unknown as FakeAC).state = 'closed';
    tap();
    expect(replaced).toBe(1);
  });
});
