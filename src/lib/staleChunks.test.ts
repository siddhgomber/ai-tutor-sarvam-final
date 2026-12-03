import { describe, expect, it } from 'vitest';
import { shouldReload } from './staleChunks';

describe('stale chunk reload', () => {
  it('reloads once, then not again within the guard window', () => {
    expect(shouldReload(100_000, null)).toBe(true);
    expect(shouldReload(100_000, String(90_000))).toBe(false);
    expect(shouldReload(200_000, String(90_000))).toBe(true);
    expect(shouldReload(100_000, 'junk')).toBe(true);
  });
});
