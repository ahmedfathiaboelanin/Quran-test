/** Tables whose row order the examiner arranges by hand. */
export type RowOrderTable = 'monthly' | 'recitation';

/** Moves one item from `from` to `to`, returning a new array. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) {
    return next;
  }
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Sorts `items` by a saved order of keys. Keys missing from the saved order
 * (a new examinee, say) keep their default order and go after the ordered
 * ones; saved keys that no longer exist are ignored.
 */
export function applyRowOrder<T>(
  items: readonly T[],
  order: readonly string[],
  keyOf: (item: T) => string,
): T[] {
  if (order.length === 0) return [...items];
  const rank = new Map(order.map((key, index) => [key, index]));
  return items
    .map((item, index) => ({ item, index, rank: rank.get(keyOf(item)) }))
    .sort((a, b) => {
      if (a.rank !== undefined && b.rank !== undefined) return a.rank - b.rank;
      if (a.rank !== undefined) return -1;
      if (b.rank !== undefined) return 1;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

/** Accepts any stored value and returns a clean list of keys. */
export function normalizeRowOrder(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const key of value) {
    if (typeof key === 'string' && key) seen.add(key);
  }
  return [...seen];
}
