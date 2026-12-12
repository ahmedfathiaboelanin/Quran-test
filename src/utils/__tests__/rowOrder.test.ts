import { describe, expect, it } from 'vitest';
import { applyRowOrder, moveItem, normalizeRowOrder } from '../rowOrder';

describe('moveItem', () => {
  it('moves an item down and up', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('ignores out-of-range moves', () => {
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], -1, 0)).toEqual(['a', 'b']);
  });
});

describe('applyRowOrder', () => {
  const key = (item: string) => item;

  it('keeps the default order without a saved order', () => {
    expect(applyRowOrder(['c', 'a', 'b'], [], key)).toEqual(['c', 'a', 'b']);
  });

  it('sorts by the saved order and appends new items in default order', () => {
    expect(applyRowOrder(['a', 'b', 'c', 'd'], ['c', 'a'], key)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('ignores saved keys that no longer exist', () => {
    expect(applyRowOrder(['a', 'b'], ['x', 'b', 'a'], key)).toEqual(['b', 'a']);
  });
});

describe('normalizeRowOrder', () => {
  it('keeps unique non-empty strings only', () => {
    expect(normalizeRowOrder(['a', 'a', '', 3, 'b'])).toEqual(['a', 'b']);
    expect(normalizeRowOrder({})).toEqual([]);
  });
});
