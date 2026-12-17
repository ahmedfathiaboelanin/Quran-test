import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MEMORIZATION_HOLD,
  isMemorizationOnHold,
  normalizeMemorizationHold,
} from '../memorizationHold';

describe('isMemorizationOnHold', () => {
  it('holds only above the threshold', () => {
    expect(isMemorizationOnHold(5, true)).toBe(false);
    expect(isMemorizationOnHold(5.25, true)).toBe(true);
    expect(isMemorizationOnHold(9, true)).toBe(true);
  });
  it('ignores months without scores and disabled rules', () => {
    expect(isMemorizationOnHold(9, false)).toBe(false);
    expect(isMemorizationOnHold(9, true, { enabled: false, threshold: 5 })).toBe(false);
  });
  it('uses a custom threshold', () => {
    expect(isMemorizationOnHold(4, true, { enabled: true, threshold: 3 })).toBe(true);
  });
});

describe('normalizeMemorizationHold', () => {
  it('falls back to defaults for bad values', () => {
    expect(normalizeMemorizationHold(null)).toEqual(DEFAULT_MEMORIZATION_HOLD);
    expect(normalizeMemorizationHold({ enabled: 'x', threshold: -1 })).toEqual(DEFAULT_MEMORIZATION_HOLD);
    expect(normalizeMemorizationHold({ enabled: false, threshold: 3.5 })).toEqual({ enabled: false, threshold: 3.5 });
  });
});
