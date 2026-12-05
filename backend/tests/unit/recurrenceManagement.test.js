'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createRecurrenceService } = require('../../src/services/recurrenceService');
const { InvalidRequestError, NotFoundError, ForbiddenError } = require('../../src/errors/errors');

/**
 * US11 (pause, resume, edit, delete a rule) and US12 (every N days or weeks, catch-up after downtime).
 * Fakes only: no database. 2026-11-10 is a Tuesday and "today" for every test.
 */
function buildFakes() {
  const template = {
    id: 1, projectId: 1, title: 'Weekly report', description: null, priority: 'HIGH', assigneeId: 2, dueDate: null,
  };
  const rules = [];
  const savedTasks = [];
  const unlinked = [];

  const taskRepository = {
    findById: (id) => (id === template.id ? template : null),
    findByRuleAndOccurrenceDate: (ruleId, date) =>
      savedTasks.find((t) => t.ruleId === ruleId && t.occurrenceDate === date) ?? null,
    save: (task) => {
      const saved = { ...task, id: 100 + savedTasks.length };
      savedTasks.push(saved);
      return saved;
    },
    clearRuleId: (ruleId) => unlinked.push(ruleId),
  };
  const recurrenceRuleRepository = {
    findAll: () => rules.map((r) => ({ ...r })),
    findById: (id) => rules.find((r) => r.id === id) ?? null,
    save: (rule) => {
      const saved = { id: rules.length + 1, ...rule };
      rules.push(saved);
      return saved;
    },
    update: (rule) => {
      rules[rules.findIndex((r) => r.id === rule.id)] = { ...rule };
      return rules.find((r) => r.id === rule.id);
    },
    delete: (id) => { rules.splice(rules.findIndex((r) => r.id === id), 1); },
  };
  const clock = { now: () => new Date('2026-11-10T10:00:00.000Z') };
  // user 1 manages project 1 (the template's project); every other user is not a manager
  const check = (userId, projectId) => {
    if (userId !== 1 || projectId !== 1) throw new ForbiddenError('Only a project manager can do this');
  };
  const accessControlService = { requireManager: check, requireMember: check };

  return { rules, savedTasks, unlinked, taskRepository, recurrenceRuleRepository, clock, accessControlService };
}

const MANAGER = 1;
const OUTSIDER = 2;

const dailyRule = (changes = {}) => ({
  templateTaskId: 1, frequency: 'DAILY', daysOfWeek: null, dayOfMonth: null, endDate: null,
  intervalCount: 1, startDate: '2026-11-01', paused: false, processedThrough: null, ...changes,
});

describe('RecurrenceService management (unit)', () => {
  let fakes;
  let service;

  beforeEach(() => {
    fakes = buildFakes();
    service = createRecurrenceService({
      recurrenceRuleRepository: fakes.recurrenceRuleRepository,
      taskRepository: fakes.taskRepository,
      taskFactory: { create: (fields) => ({ ...fields, status: 'TODO' }) },
      runInTransaction: (work) => work(),
      clock: fakes.clock,
      accessControlService: fakes.accessControlService,
    });
  });

  describe('create (US11, US12)', () => {
    it('US12_createRule_defaultsToEveryDayStartingToday_notPaused', () => {
      const rule = service.createRule(MANAGER, { templateTaskId: 1, frequency: 'DAILY' });

      assert.equal(rule.intervalCount, 1);
      assert.equal(rule.startDate, '2026-11-10');
      assert.equal(rule.paused, false);
    });

    it('US12_createRule_acceptsACustomInterval', () => {
      const rule = service.createRule(MANAGER, { templateTaskId: 1, frequency: 'DAILY', intervalCount: 3 });
      assert.equal(rule.intervalCount, 3);
    });

    it('US11_createRule_weeklyWithoutDays_isRejected', () => {
      assert.throws(() => service.createRule(MANAGER, { templateTaskId: 1, frequency: 'WEEKLY' }), InvalidRequestError);
      assert.throws(
        () => service.createRule(MANAGER, { templateTaskId: 1, frequency: 'WEEKLY', daysOfWeek: [] }), InvalidRequestError,
      );
    });

    it('US11_createRule_dayOfWeekOutsideOneToSeven_isRejected', () => {
      assert.throws(
        () => service.createRule(MANAGER, { templateTaskId: 1, frequency: 'WEEKLY', daysOfWeek: [0, 9] }), InvalidRequestError,
      );
    });

    it('US11_createRule_monthlyDayOutsideOneToThirtyOne_isRejected', () => {
      assert.throws(
        () => service.createRule(MANAGER, { templateTaskId: 1, frequency: 'MONTHLY', dayOfMonth: 40 }), InvalidRequestError,
      );
    });

    it('US12_createRule_intervalBelowOneOrNotAWholeNumber_isRejected', () => {
      [0, -2, 1.5, 'x'].forEach((intervalCount) => {
        assert.throws(
          () => service.createRule(MANAGER, { templateTaskId: 1, frequency: 'DAILY', intervalCount }), InvalidRequestError,
        );
      });
    });

    it('US12_createRule_intervalOnAMonthlyRule_isRejected', () => {
      assert.throws(
        () => service.createRule(MANAGER, { templateTaskId: 1, frequency: 'MONTHLY', dayOfMonth: 5, intervalCount: 2 }),
        InvalidRequestError,
      );
    });

    it('US11_createRule_endDateBeforeTheStart_isRejected', () => {
      assert.throws(
        () => service.createRule(MANAGER, { templateTaskId: 1, frequency: 'DAILY', endDate: '2026-11-01' }),
        InvalidRequestError,
      );
    });
  });

  describe('pause and resume (US11)', () => {
    it('US11_pausedRule_createsNoTask', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ paused: true }) });

      assert.equal(service.generateDue('2026-11-10'), 0);
      assert.equal(fakes.savedTasks.length, 0);
    });

    it('US11_pauseRule_marksItPaused', () => {
      fakes.rules.push({ id: 1, ...dailyRule() });
      assert.equal(service.pauseRule(MANAGER, 1).paused, true);
    });

    it('US11_resumeRule_marksItActiveAndDoesNotBackfillTheDaysItWasPaused', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ paused: true, processedThrough: '2026-11-05' }) });

      const resumed = service.resumeRule(MANAGER, 1);
      const created = service.catchUp('2026-11-10');

      assert.equal(resumed.paused, false);
      assert.equal(created, 1); // only today, not 11-06 to 11-09
      assert.deepEqual(fakes.savedTasks.map((t) => t.occurrenceDate), ['2026-11-10']);
    });

    it('US11_pauseOrResumeAnUnknownRule_isNotFound', () => {
      assert.throws(() => service.pauseRule(MANAGER, 99), NotFoundError);
      assert.throws(() => service.resumeRule(MANAGER, 99), NotFoundError);
    });

    it('US11_catchUp_skipsAPausedRuleAndLeavesItsProgressAlone', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ paused: true, processedThrough: '2026-11-05' }) });

      assert.equal(service.catchUp('2026-11-10'), 0);
      assert.equal(fakes.rules[0].processedThrough, '2026-11-05');
    });
  });

  describe('edit and delete (US11)', () => {
    it('US11_updateRule_changesTheScheduleAndKeepsTheTemplateAndId', () => {
      fakes.rules.push({ id: 1, ...dailyRule() });

      const updated = service.updateRule(MANAGER, 1, { frequency: 'WEEKLY', daysOfWeek: [2, 5], endDate: '2026-12-31' });

      assert.equal(updated.id, 1);
      assert.equal(updated.templateTaskId, 1);
      assert.equal(updated.frequency, 'WEEKLY');
      assert.deepEqual(updated.daysOfWeek, [2, 5]);
      assert.equal(updated.endDate, '2026-12-31');
    });

    it('US11_updateRule_canRemoveTheEndDate', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ endDate: '2026-12-31' }) });
      assert.equal(service.updateRule(MANAGER, 1, { endDate: null }).endDate, null);
    });

    it('US11_updateRule_toAnInvalidScheduleIsRejectedAndNothingChanges', () => {
      fakes.rules.push({ id: 1, ...dailyRule() });

      assert.throws(() => service.updateRule(MANAGER, 1, { frequency: 'WEEKLY', daysOfWeek: [] }), InvalidRequestError);
      assert.throws(() => service.updateRule(MANAGER, 1, { frequency: 'YEARLY' }), InvalidRequestError);
      assert.equal(fakes.rules[0].frequency, 'DAILY');
    });

    it('US11_updateRule_unknownRule_isNotFound', () => {
      assert.throws(() => service.updateRule(MANAGER, 99, { endDate: null }), NotFoundError);
    });

    it('US11_deleteRule_removesTheRuleAndUnlinksItsGeneratedTasksInsteadOfDeletingThem', () => {
      fakes.rules.push({ id: 1, ...dailyRule() });

      service.deleteRule(MANAGER, 1);

      assert.equal(fakes.rules.length, 0);
      assert.deepEqual(fakes.unlinked, [1]);
    });

    it('US11_deleteRule_unknownRule_isNotFound', () => {
      assert.throws(() => service.deleteRule(MANAGER, 99), NotFoundError);
    });
  });

  describe('catch-up after downtime (US12)', () => {
    it('US12_catchUp_createsTheOccurrencesMissedSinceTheLastRun', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ processedThrough: '2026-11-07' }) });

      const created = service.catchUp('2026-11-10');

      assert.equal(created, 3);
      assert.deepEqual(fakes.savedTasks.map((t) => t.occurrenceDate), ['2026-11-08', '2026-11-09', '2026-11-10']);
      assert.equal(fakes.rules[0].processedThrough, '2026-11-10');
    });

    it('US12_catchUp_runTwice_createsEachOccurrenceOnce', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ processedThrough: '2026-11-07' }) });

      assert.equal(service.catchUp('2026-11-10'), 3);
      assert.equal(service.catchUp('2026-11-10'), 0);
      assert.equal(fakes.savedTasks.length, 3);
    });

    it('US12_catchUp_aRuleNeverRunBefore_startsFromItsStartDate', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ startDate: '2026-11-08' }) });
      assert.equal(service.catchUp('2026-11-10'), 3);
    });

    it('US12_catchUp_weeklyRule_createsOnlyTheDaysItIsDueOn', () => {
      // Mondays only. Missed since 11-01: Monday 11-02 and Monday 11-09.
      fakes.rules.push({
        id: 1, ...dailyRule({ frequency: 'WEEKLY', daysOfWeek: [1], processedThrough: '2026-11-01' }),
      });

      service.catchUp('2026-11-10');

      assert.deepEqual(fakes.savedTasks.map((t) => t.occurrenceDate), ['2026-11-02', '2026-11-09']);
    });

    it('US12_catchUp_neverGoesPastTheEndDate', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ endDate: '2026-11-08', processedThrough: '2026-11-05' }) });

      service.catchUp('2026-11-10');

      assert.deepEqual(fakes.savedTasks.map((t) => t.occurrenceDate), ['2026-11-06', '2026-11-07', '2026-11-08']);
    });

    it('US12_catchUp_neverGoesBeforeTheStartDate', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ startDate: '2026-11-09', processedThrough: '2026-11-01' }) });

      service.catchUp('2026-11-10');

      assert.deepEqual(fakes.savedTasks.map((t) => t.occurrenceDate), ['2026-11-09', '2026-11-10']);
    });

    it('US12_catchUp_aLongDowntime_isCappedAtTheLast31Days', () => {
      fakes.rules.push({ id: 1, ...dailyRule({ startDate: '2026-01-01', processedThrough: '2026-01-01' }) });

      const created = service.catchUp('2026-11-10');

      assert.equal(created, 31);
      assert.equal(fakes.savedTasks[0].occurrenceDate, '2026-10-11');
      assert.equal(fakes.savedTasks[30].occurrenceDate, '2026-11-10');
    });

    it('US12_catchUp_everyThreeDays_createsOnlyEveryThirdDay', () => {
      fakes.rules.push({
        id: 1, ...dailyRule({ intervalCount: 3, startDate: '2026-11-01', processedThrough: '2026-11-03' }),
      });

      service.catchUp('2026-11-10');

      assert.deepEqual(fakes.savedTasks.map((t) => t.occurrenceDate), ['2026-11-04', '2026-11-07', '2026-11-10']);
    });
  });

  describe('who may manage rules (US11)', () => {
    beforeEach(() => {
      fakes.rules.push({ id: 1, ...dailyRule() });
    });

    it('US11_createRule_byANonManager_isForbidden', () => {
      assert.throws(
        () => service.createRule(OUTSIDER, { templateTaskId: 1, frequency: 'DAILY' }), ForbiddenError,
      );
    });

    it('US11_listRules_showsOnlyTheRulesOfProjectsTheUserManages', () => {
      assert.equal(service.listRules(MANAGER).length, 1);
      assert.deepEqual(service.listRules(OUTSIDER), []);
    });

    it('US11_pauseUpdateDeleteResume_byANonManager_areForbidden_andNothingChanges', () => {
      assert.throws(() => service.pauseRule(OUTSIDER, 1), ForbiddenError);
      assert.throws(() => service.resumeRule(OUTSIDER, 1), ForbiddenError);
      assert.throws(() => service.updateRule(OUTSIDER, 1, { endDate: '2026-12-31' }), ForbiddenError);
      assert.throws(() => service.deleteRule(OUTSIDER, 1), ForbiddenError);
      assert.equal(fakes.rules.length, 1);
      assert.equal(fakes.rules[0].paused, false);
      assert.equal(fakes.rules[0].endDate, null);
    });

    it('US11_catchUpFor_aUser_onlyCreatesTasksForTheirOwnRules', () => {
      assert.equal(service.catchUpFor(OUTSIDER, '2026-11-10'), 0);
      assert.equal(service.catchUpFor(MANAGER, '2026-11-10'), 10);
    });
  });
});
