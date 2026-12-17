/**
 * Memorization hold: an examinee whose monthly total goes above a limit stops
 * new memorization (حفظ جديد) until the score improves. Stored in the
 * `app_settings` table under `memorization_hold`.
 */
export interface MemorizationHoldRule {
  enabled: boolean;
  /** The hold applies when the monthly total is strictly above this number. */
  threshold: number;
}

export const DEFAULT_MEMORIZATION_HOLD: MemorizationHoldRule = {
  enabled: true,
  threshold: 5,
};

/** Accepts any stored value and returns a valid rule, using defaults for gaps. */
export function normalizeMemorizationHold(value: unknown): MemorizationHoldRule {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const threshold = Number(source.threshold);
  return {
    enabled:
      typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_MEMORIZATION_HOLD.enabled,
    threshold:
      Number.isFinite(threshold) && threshold >= 0
        ? Math.round(threshold * 100) / 100
        : DEFAULT_MEMORIZATION_HOLD.threshold,
  };
}

/** True when this monthly total stops new memorization. */
export function isMemorizationOnHold(
  total: number,
  hasScore: boolean,
  rule: MemorizationHoldRule = DEFAULT_MEMORIZATION_HOLD,
): boolean {
  return rule.enabled && hasScore && Number.isFinite(total) && total > rule.threshold;
}
