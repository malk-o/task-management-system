'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');

/**
 * FR1 / NFR1 integration tests for recurrence rules.
 * Real repositories on a real in-memory SQLite database.
 */
describe('RecurrenceRuleRepository (integration)', () => {
  let c;
  let project;
  let templateTask;

  beforeEach(() => {
    c = buildTestContainer();
    const data = testData(c);
    project = data.project();
    templateTask = data.task({ project, title: 'Weekly report' });
  });

  it('duplicateRuleAndDate_violatesUniqueConstraint', () => {
    const rule = c.recurrenceRuleRepository.save({
      templateTaskId: templateTask.id,
      frequency: 'DAILY',
    });
    const occurrence = {
      projectId: project.id,
      title: 'Weekly report',
      ruleId: rule.id,
      occurrenceDate: '2026-11-11',
    };

    c.taskRepository.save(occurrence);

    assert.throws(() => c.taskRepository.save(occurrence), /UNIQUE/);
  });

  it('US11_newRule_hasDefaultsForIntervalStartAndPause', () => {
    const rule = c.recurrenceRuleRepository.save({ templateTaskId: templateTask.id, frequency: 'DAILY' });

    assert.equal(rule.intervalCount, 1);
    assert.equal(rule.paused, false);
    assert.equal(rule.processedThrough, null);
  });

  it('US11_update_storesTheChangedFields', () => {
    const rule = c.recurrenceRuleRepository.save({ templateTaskId: templateTask.id, frequency: 'DAILY' });

    const updated = c.recurrenceRuleRepository.update({
      ...rule, frequency: 'WEEKLY', daysOfWeek: [2, 4], intervalCount: 2, paused: true,
      startDate: '2026-11-02', processedThrough: '2026-11-09', endDate: '2026-12-31',
    });

    assert.equal(updated.frequency, 'WEEKLY');
    assert.deepEqual(updated.daysOfWeek, [2, 4]);
    assert.equal(updated.intervalCount, 2);
    assert.equal(updated.paused, true);
    assert.equal(updated.startDate, '2026-11-02');
    assert.equal(updated.processedThrough, '2026-11-09');
    assert.equal(updated.endDate, '2026-12-31');
  });

  it('US11_delete_withGeneratedTasks_failsUntilTheTasksAreUnlinked_thenKeepsTheTasks', () => {
    const rule = c.recurrenceRuleRepository.save({ templateTaskId: templateTask.id, frequency: 'DAILY' });
    c.taskRepository.save({ projectId: project.id, title: 'Occurrence', ruleId: rule.id, occurrenceDate: '2026-11-11' });

    assert.throws(() => c.recurrenceRuleRepository.delete(rule.id), /FOREIGN KEY/);

    c.taskRepository.clearRuleId(rule.id);
    c.recurrenceRuleRepository.delete(rule.id);

    assert.equal(c.recurrenceRuleRepository.findById(rule.id), null);
    const kept = c.taskRepository.findByProjectId(project.id).find((t) => t.title === 'Occurrence');
    assert.equal(kept.ruleId, null);
    assert.equal(kept.occurrenceDate, null);
  });
});