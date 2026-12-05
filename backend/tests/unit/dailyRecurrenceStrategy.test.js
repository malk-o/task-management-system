'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DailyRecurrenceStrategy } = require('../../src/strategies/dailyRecurrenceStrategy');

test('dailyRule_returnsNextDay', () => {
  const strategy = new DailyRecurrenceStrategy();
  assert.equal(strategy.next('2026-11-06', {}), '2026-11-07');
  assert.equal(strategy.next('2026-12-31', {}), '2027-01-01');
});

// US12: every N days, counted from the rule's start date.
const everyThreeDays = { intervalCount: 3, startDate: '2026-11-01' };

test('US12_everyThreeDays_nextIsThreeDaysAfterTheStart', () => {
  assert.equal(new DailyRecurrenceStrategy().next('2026-11-01', everyThreeDays), '2026-11-04');
});

test('US12_everyThreeDays_aDayBetweenOccurrences_nextIsTheNextOccurrence', () => {
  const strategy = new DailyRecurrenceStrategy();
  assert.equal(strategy.next('2026-11-02', everyThreeDays), '2026-11-04');
  assert.equal(strategy.next('2026-11-04', everyThreeDays), '2026-11-07');
});

test('US12_everyThreeDays_beforeTheStart_nextIsTheStartDate', () => {
  assert.equal(new DailyRecurrenceStrategy().next('2026-10-20', everyThreeDays), '2026-11-01');
});

test('US12_noInterval_stillMeansEveryDay', () => {
  assert.equal(new DailyRecurrenceStrategy().next('2026-11-10', {}), '2026-11-11');
});
