import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { trackFor } from '../src/audio-tracks';

describe('recorded soundtrack', () => {
  it('maps every scene to a track', () => {
    expect(trackFor('garage')).toBe('garage');
    expect(trackFor('race')).toBe('race');
    expect(trackFor('intro')).toBe('show');
    expect(trackFor('results', true)).toBe('show');
    expect(trackFor('results', false)).toBe('garage');
    expect(trackFor('off')).toBeNull();
  });
  it('ships each track, small enough for a phone', () => {
    for (const id of ['garage', 'race', 'show']) {
      const f = `public/media/music/${id}.mp3`;
      expect(existsSync(f)).toBe(true);
      expect(statSync(f).size).toBeLessThan(3_000_000);
    }
  });
});
