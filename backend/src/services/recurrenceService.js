'use strict';

const { DailyRecurrenceStrategy } = require('../strategies/dailyRecurrenceStrategy');
const { WeeklyRecurrenceStrategy } = require('../strategies/weeklyRecurrenceStrategy');
const { MonthlyRecurrenceStrategy } = require('../strategies/monthlyRecurrenceStrategy');
const { InvalidRequestError, NotFoundError, ForbiddenError } = require('../errors/errors');

const STRATEGIES = {
  DAILY: new DailyRecurrenceStrategy(),
  WEEKLY: new WeeklyRecurrenceStrategy(),
  MONTHLY: new MonthlyRecurrenceStrategy(),
};

function dayBefore(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

function toUtcMs(date) {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value) {
  if (typeof value !== 'string' || !DATE_FORMAT.test(value)) return false;
  return new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
}

// A long downtime is filled in for at most this many days (counting today), so a server that was
// off for months does not create hundreds of tasks at once.
const MAX_CATCH_UP_DAYS = 31;

const EDITABLE_FIELDS = ['frequency', 'daysOfWeek', 'dayOfMonth', 'endDate', 'intervalCount'];

function addDays(date, days) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * The new due date keeps the template's offset (whole days between its creation and its due date)
 * and its time of day, counted from the occurrence date.
 */
function dueDateFor(template, occurrenceDate) {
  if (!template.dueDate) return null;
  const createdOn = (template.createdAt ?? template.dueDate).slice(0, 10);
  const dueOn = template.dueDate.slice(0, 10);
  const offsetDays = Math.round((toUtcMs(dueOn) - toUtcMs(createdOn)) / 86400000);
  return addDays(occurrenceDate, offsetDays) + template.dueDate.slice(10);
}

/**
 * FR1 / NFR1 (Member A): creates the occurrences that fall on a given date, exactly once per
 * (rule, date), and manages the rules (US11: pause, resume, edit, delete; US12: every N days or
 * weeks, catch-up after downtime).
 */
function createRecurrenceService({
  recurrenceRuleRepository, taskRepository, taskFactory, runInTransaction, accessControlService,
  clock = { now: () => new Date() },
}) {
  const todayUtc = () => clock.now().toISOString().slice(0, 10);

  // A rule is due on `date` when it has started and its strategy's next occurrence after the previous
  // day is `date`.
  const isDueOn = (rule, date) => (rule.startDate == null || date >= rule.startDate)
    && STRATEGIES[rule.frequency].next(dayBefore(date), rule) === date;

  // endDate is inclusive: an occurrence ON the end date is still created, none after it.
  const hasEnded = (rule, date) => rule.endDate !== null && rule.endDate !== undefined && date > rule.endDate;

  const alreadyGenerated = (rule, date) =>
    taskRepository.findByRuleAndOccurrenceDate(rule.id, date) !== null;

  function generateOccurrence(rule, date) {
    const template = taskRepository.findById(rule.templateTaskId);
    const task = taskFactory.create({
      projectId: template.projectId,
      title: template.title,
      description: template.description,
      priority: template.priority,
      assigneeId: template.assigneeId,
      dueDate: dueDateFor(template, date),
      ruleId: rule.id,
      occurrenceDate: date,
    });
    return taskRepository.save(task);
  }

  /** Creates the occurrence of one rule on one date if it is due and not created yet. Returns 1 or 0. */
  function generateIfDue(rule, date) {
    if (!isDueOn(rule, date) || hasEnded(rule, date) || alreadyGenerated(rule, date)) return 0;
    generateOccurrence(rule, date);
    return 1;
  }

  /** Throws InvalidRequestError unless the rule makes sense; returns it with unused fields cleared. */
  function validRule(rule) {
    if (!STRATEGIES[rule.frequency]) {
      throw new InvalidRequestError('frequency must be DAILY, WEEKLY or MONTHLY');
    }
    const interval = rule.intervalCount ?? 1;
    if (!Number.isInteger(interval) || interval < 1) {
      throw new InvalidRequestError('The interval must be a whole number of 1 or more');
    }
    if (rule.frequency === 'MONTHLY' && interval !== 1) {
      throw new InvalidRequestError('A custom interval is only for daily and weekly rules');
    }
    if (rule.frequency === 'WEEKLY') {
      const days = rule.daysOfWeek;
      if (!Array.isArray(days) || days.length === 0
        || !days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) {
        throw new InvalidRequestError('A weekly rule needs at least one day of the week (1 to 7)');
      }
    }
    if (rule.frequency === 'MONTHLY') {
      const day = rule.dayOfMonth;
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        throw new InvalidRequestError('A monthly rule needs a day of the month from 1 to 31');
      }
    }
    if (rule.endDate !== null && rule.endDate !== undefined && !isRealDate(rule.endDate)) {
      throw new InvalidRequestError('endDate must be a date like 2026-12-31');
    }
    if (rule.startDate != null && !isRealDate(rule.startDate)) {
      throw new InvalidRequestError('startDate must be a date like 2026-12-31');
    }
    if (rule.endDate && rule.startDate && rule.endDate < rule.startDate) {
      throw new InvalidRequestError('The end date cannot be before the start date');
    }
    return {
      ...rule,
      intervalCount: interval,
      daysOfWeek: rule.frequency === 'WEEKLY' ? [...new Set(rule.daysOfWeek)].sort((a, b) => a - b) : null,
      dayOfMonth: rule.frequency === 'MONTHLY' ? rule.dayOfMonth : null,
      endDate: rule.endDate ?? null,
    };
  }

  /** True when the user is a manager of the project of the rule's template task. */
  function manages(userId, rule) {
    const template = taskRepository.findById(rule.templateTaskId);
    if (!template) return false;
    try {
      accessControlService.requireManager(userId, template.projectId);
      return true;
    } catch (error) {
      if (error instanceof ForbiddenError) return false;
      throw error;
    }
  }

  /** The rule, if it exists and the user manages its project (404 if it does not exist, 403 if not a manager). */
  function loadManagedRule(userId, id) {
    const rule = recurrenceRuleRepository.findById(id);
    if (rule === null || rule === undefined) {
      throw new NotFoundError('Recurrence rule not found');
    }
    if (!manages(userId, rule)) {
      throw new ForbiddenError('Only a project manager can do this');
    }
    return rule;
  }

  /** Catches up the given rules (see catchUp). Paused rules are left alone. */
  function catchUpRules(rules, today) {
    const earliest = addDays(today, -(MAX_CATCH_UP_DAYS - 1));
    let created = 0;
    rules
      .filter((rule) => !rule.paused)
      .forEach((rule) => {
        const firstUnprocessed = rule.processedThrough
          ? addDays(rule.processedThrough, 1)
          : (rule.startDate ?? (rule.createdAt ?? today).slice(0, 10));
        for (let day = firstUnprocessed > earliest ? firstUnprocessed : earliest; day <= today;
          day = addDays(day, 1)) {
          created += generateIfDue(rule, day);
        }
        if (rule.processedThrough !== today) {
          recurrenceRuleRepository.update({ ...rule, processedThrough: today });
        }
      });
    return created;
  }

  return {
    /** Creates the occurrences due on exactly this date. Paused rules are skipped. Returns how many. */
    generateDue(date) {
      return runInTransaction(() => recurrenceRuleRepository.findAll()
        .filter((rule) => !rule.paused)
        .map((rule) => generateIfDue(rule, date))
        .reduce((total, created) => total + created, 0));
    },

    /**
     * US12: creates the occurrences missed since each active rule was last processed (for example while the
     * server was down), up to `today`, at most MAX_CATCH_UP_DAYS days back. Safe to run any number of times.
     * A paused rule is left alone, so resuming never backfills the paused days. Returns how many were created.
     */
    catchUp(today) {
      return runInTransaction(() => catchUpRules(recurrenceRuleRepository.findAll(), today));
    },

    /** The same as catchUp, but only for the rules of projects the user manages ("Create due tasks now"). */
    catchUpFor(userId, today) {
      return runInTransaction(() => catchUpRules(
        recurrenceRuleRepository.findAll().filter((rule) => manages(userId, rule)), today,
      ));
    },

    createRule(actingUserId, {
      templateTaskId, frequency, daysOfWeek = null, dayOfMonth = null, endDate = null,
      intervalCount = 1, startDate = null,
    } = {}) {
      const rule = validRule({
        templateTaskId, frequency, daysOfWeek, dayOfMonth, endDate, intervalCount,
        startDate: startDate ?? todayUtc(),
      });
      const template = taskRepository.findById(templateTaskId);
      if (template === null) {
        throw new NotFoundError('Template task not found');
      }
      accessControlService.requireManager(actingUserId, template.projectId);
      return recurrenceRuleRepository.save({ ...rule, paused: false, processedThrough: null });
    },

    /** The rules of the projects the user manages. */
    listRules(userId) {
      return recurrenceRuleRepository.findAll().filter((rule) => manages(userId, rule));
    },

    /** US11: edits the schedule. Only the fields in EDITABLE_FIELDS can change; the template task cannot. */
    updateRule(actingUserId, id, changes = {}) {
      const rule = loadManagedRule(actingUserId, id);
      const merged = { ...rule };
      EDITABLE_FIELDS.forEach((field) => {
        if (Object.prototype.hasOwnProperty.call(changes, field)) merged[field] = changes[field];
      });
      return recurrenceRuleRepository.update({ ...rule, ...validRule(merged) });
    },

    pauseRule(actingUserId, id) {
      const rule = loadManagedRule(actingUserId, id);
      return recurrenceRuleRepository.update({ ...rule, paused: true });
    },

    /** The days the rule was paused are not created afterwards: it continues from today. */
    resumeRule(actingUserId, id) {
      const rule = loadManagedRule(actingUserId, id);
      return recurrenceRuleRepository.update({
        ...rule, paused: false, processedThrough: dayBefore(todayUtc()),
      });
    },

    /** US11: deletes the rule. The tasks it already created stay, no longer linked to it. */
    deleteRule(actingUserId, id) {
      loadManagedRule(actingUserId, id);
      runInTransaction(() => {
        taskRepository.clearRuleId(id);
        recurrenceRuleRepository.delete(id);
      });
    },
  };
}

module.exports = { createRecurrenceService };
