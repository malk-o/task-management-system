'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { WeeklyRecurrenceStrategy } = require('../../src/strategies/weeklyRecurrenceStrategy');

test('mondayThursdayRule_createsExactlyTwoTasksPerWeek', () => {
  const strategy = new WeeklyRecurrenceStrategy();
  const rule = { daysOfWeek: [1, 4] }; // 1 = Monday ... 7 = Sunday
  const dates = [];
  let date = strategy.next('2026-11-01', rule); // Sunday
  while (date <= '2026-11-08') {
    dates.push(date);
    date = strategy.next(date, rule);
  }
  assert.deepEqual(dates, ['2026-11-02', '2026-11-05']);
});

// US12: every N weeks. Starts Monday 2026-11-02, on Mondays and Wednesdays, every 2 weeks.
const everyTwoWeeks = { daysOfWeek: [1, 3], intervalCount: 2, startDate: '2026-11-02' };

test('US12_everyTwoWeeks_staysInTheStartWeekThenSkipsOneWeek', () => {
  const strategy = new WeeklyRecurrenceStrategy();
  assert.equal(strategy.next('2026-11-02', everyTwoWeeks), '2026-11-04'); // Wednesday of the same week
  assert.equal(strategy.next('2026-11-04', everyTwoWeeks), '2026-11-16'); // two weeks later, not 11-09
  assert.equal(strategy.next('2026-11-16', everyTwoWeeks), '2026-11-18');
});

test('US12_everyTwoWeeks_aDayInTheSkippedWeek_nextIsTheFollowingActiveWeek', () => {
  assert.equal(new WeeklyRecurrenceStrategy().next('2026-11-10', everyTwoWeeks), '2026-11-16');
});

test('US12_noInterval_stillMeansEveryWeek', () => {
  const strategy = new WeeklyRecurrenceStrategy();
  assert.equal(strategy.next('2026-11-02', { daysOfWeek: [1, 3] }), '2026-11-04');
  assert.equal(strategy.next('2026-11-04', { daysOfWeek: [1, 3] }), '2026-11-09');
});
