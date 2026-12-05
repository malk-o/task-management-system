'use strict';

const DAY_MS = 86400000;
const toUtcMs = (date) => {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
};
const isoDay = (ms) => {
  const jsDay = new Date(ms).getUTCDay(); // 0 = Sunday ... 6 = Saturday
  return jsDay === 0 ? 7 : jsDay; // 1 = Monday ... 7 = Sunday
};
// Number of the Monday-based week the day is in, counted from the epoch (the first Monday was 1970-01-05).
const weekNumber = (ms) => Math.floor((ms - 4 * DAY_MS) / (7 * DAY_MS));

/**
 * The chosen weekdays, every week or every N weeks (rule.intervalCount) counted from the week of
 * rule.startDate (US12). next(fromDate, rule) returns the first occurrence AFTER fromDate.
 */
class WeeklyRecurrenceStrategy {
  next(fromDate, rule) {
    const days = rule.daysOfWeek;
    if (!Array.isArray(days) || days.length === 0) {
      throw new Error('Weekly rule needs at least one day of week');
    }
    const step = rule.intervalCount ?? 1;
    const anchorWeek = rule.startDate ? weekNumber(toUtcMs(rule.startDate)) : null;
    const from = toUtcMs(fromDate);
    for (let offset = 1; ; offset++) {
      const ms = from + offset * DAY_MS;
      const inActiveWeek = step === 1 || anchorWeek === null
        || (((weekNumber(ms) - anchorWeek) % step) + step) % step === 0;
      if (inActiveWeek && days.includes(isoDay(ms))) {
        return new Date(ms).toISOString().slice(0, 10);
      }
    }
  }
}

module.exports = { WeeklyRecurrenceStrategy };
