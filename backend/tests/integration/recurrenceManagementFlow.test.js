'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');

/** US11 and US12 end to end inside the backend: real container, real SQLite. The clock says 2026-11-10 (Tuesday). */
describe('Recurrence management flow (integration)', () => {
  let c;
  let project;
  let template;
  let manager;

  const dates = () => c.taskRepository.findByProjectId(project.id)
    .map((t) => t.occurrenceDate).filter(Boolean).sort();

  beforeEach(() => {
    c = buildTestContainer();
    const data = testData(c);
    project = data.project();
    manager = data.user('Mona').id;
    data.member(project, { id: manager }, 'MANAGER');
    template = data.task({ project, title: 'Water the plants' });
  });

  it('US12_catchUp_afterDowntime_fillsTheMissedDaysOnce_evenIfRunTwice', () => {
    c.recurrenceService.createRule(manager, { templateTaskId: template.id, frequency: 'DAILY', startDate: '2026-11-05' });

    assert.equal(c.recurrenceService.catchUp('2026-11-10'), 6);
    assert.equal(c.recurrenceService.catchUp('2026-11-10'), 0);
    assert.deepEqual(dates(), [
      '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10',
    ]);
  });

  it('US12_everyTwoWeeks_createsOccurrencesOnlyInEveryOtherWeek', () => {
    c.recurrenceService.createRule(manager, {
      templateTaskId: template.id, frequency: 'WEEKLY', daysOfWeek: [1], intervalCount: 2, startDate: '2026-10-26',
    });

    c.recurrenceService.catchUp('2026-11-10');

    assert.deepEqual(dates(), ['2026-10-26', '2026-11-09']); // 11-02 is the skipped week
  });

  it('US11_pauseThenResume_createsNothingWhilePaused_andNoBackfillAfterwards', () => {
    const rule = c.recurrenceService.createRule(manager, {
      templateTaskId: template.id, frequency: 'DAILY', startDate: '2026-11-08',
    });
    c.recurrenceService.catchUp('2026-11-08');
    c.recurrenceService.pauseRule(manager, rule.id);

    assert.equal(c.recurrenceService.catchUp('2026-11-09'), 0);

    c.recurrenceService.resumeRule(manager, rule.id); // today is 2026-11-10
    c.recurrenceService.catchUp('2026-11-10');

    assert.deepEqual(dates(), ['2026-11-08', '2026-11-10']); // nothing for 11-09, the paused day
  });

  it('US11_deleteRule_keepsTheTasksItAlreadyCreated', () => {
    const rule = c.recurrenceService.createRule(manager, {
      templateTaskId: template.id, frequency: 'DAILY', startDate: '2026-11-09',
    });
    c.recurrenceService.catchUp('2026-11-10');
    const before = c.taskRepository.findByProjectId(project.id).length;

    c.recurrenceService.deleteRule(manager, rule.id);

    assert.deepEqual(c.recurrenceService.listRules(manager), []);
    assert.equal(c.taskRepository.findByProjectId(project.id).length, before);
    assert.deepEqual(dates(), []); // the tasks are no longer linked to a rule
  });

  it('US11_updateRule_theNewScheduleAppliesFromTheNextRun', () => {
    const rule = c.recurrenceService.createRule(manager, {
      templateTaskId: template.id, frequency: 'DAILY', startDate: '2026-11-09',
    });
    c.recurrenceService.catchUp('2026-11-10');

    c.recurrenceService.updateRule(manager, rule.id, { frequency: 'WEEKLY', daysOfWeek: [3] }); // Wednesdays
    c.recurrenceService.catchUp('2026-11-11'); // Wednesday

    assert.deepEqual(dates(), ['2026-11-09', '2026-11-10', '2026-11-11']);
  });
});
