'use strict';

const DAY_MS = 86400000;
const toUtcMs = (date) => {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
};
const fromUtcMs = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * Every day, or every N days (rule.intervalCount) counted from rule.startDate (US12).
 * next(fromDate, rule) returns the first occurrence AFTER fromDate. Dates are YYYY-MM-DD strings
 * and all arithmetic is in UTC, so a clock change can never skip or repeat a day.
 */
class DailyRecurrenceStrategy {
  next(fromDate, rule = {}) {
    const step = rule.intervalCount ?? 1;
    const from = toUtcMs(fromDate);
    if (step === 1 || !rule.startDate) {
      return fromUtcMs(from + DAY_MS);
    }
    const start = toUtcMs(rule.startDate);
    if (from < start) return rule.startDate;
    const passed = Math.floor((from - start) / DAY_MS / step) + 1;
    return fromUtcMs(start + passed * step * DAY_MS);
  }
}

module.exports = { DailyRecurrenceStrategy };
