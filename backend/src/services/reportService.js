'use strict';

const { TaskStatus, statusLabel } = require('../domain/enums');
const { NotFoundError, InvalidRequestError } = require('../errors/errors');
const { toCsv } = require('../util/csv');

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** A day as the user types it (YYYY-MM-DD), or null when it was left empty. Rejects anything that is not a real date. */
function parseDay(value, name) {
  if (value === undefined || value === null || value === '') return null;
  const date = typeof value === 'string' && DATE_ONLY.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
  // new Date('2026-02-30') rolls over to March, so the day is written back and compared with what was typed
  const valid = date !== null && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  if (!valid) {
    throw new InvalidRequestError(`${name} must be a real date written like 2026-11-30`);
  }
  return value;
}

/** Validates the optional date range of a report. Both ends are included; either end may be left open. */
function parseRange({ from, to } = {}) {
  const start = parseDay(from, 'The start date');
  const end = parseDay(to, 'The end date');
  if (start && end && start > end) {
    throw new InvalidRequestError('The start date must not be after the end date');
  }
  return { from: start, to: end };
}

/**
 * FR3 / US6 (Member C): the project report for managers.
 * Written in a declarative style (filter / map / reduce pipelines) instead of loops with counters.
 */
function createReportService({ taskRepository, userRepository, projectRepository, accessControlService, clock }) {
  const isDone = (task) => task.status === TaskStatus.DONE;
  const isOpen = (task) => !isDone(task);

  /**
   * The tasks a report is about. Order matters: the project must exist, the caller must be a manager (NFR4),
   * and only then is the date range looked at. With a range, only tasks whose due date falls inside it
   * (both days included) are kept, so tasks without a due date are left out.
   */
  function loadReportTasks(projectId, userId, rangeInput) {
    if (projectRepository && !projectRepository.findById(projectId)) {
      throw new NotFoundError(`Project ${projectId} not found`);
    }
    accessControlService.requireManager(userId, projectId); // NFR4: managers only
    const range = parseRange(rangeInput);

    const lower = range.from ? `${range.from}T00:00:00.000Z` : null;
    const upper = range.to ? `${range.to}T23:59:59.999Z` : null;
    const filtering = lower !== null || upper !== null;
    const inRange = (task) => Boolean(task.dueDate)
      && (lower === null || task.dueDate >= lower)
      && (upper === null || task.dueDate <= upper);

    const all = taskRepository.findByProjectId(projectId);
    return { range, tasks: filtering ? all.filter(inRange) : all };
  }

  function getProjectReport(projectId, userId, rangeInput) {
    const { range, tasks } = loadReportTasks(projectId, userId, rangeInput);
    const now = clock.now().toISOString(); // ISO UTC text sorts like time, so strings compare correctly

    const doneTasks = tasks.filter(isDone).length;
    const completionRate = tasks.length === 0 ? 0 : Math.round((doneTasks / tasks.length) * 1000) / 10;

    const overdueTasks = tasks
      .filter(isOpen)
      .filter((task) => task.dueDate && task.dueDate < now)
      .map(({ id, title, dueDate, status, assigneeId }) => ({ id, title, dueDate, status, assigneeId }));

    const openByAssignee = tasks
      .filter(isOpen)
      .filter((task) => task.assigneeId !== null && task.assigneeId !== undefined)
      .reduce((counts, task) => counts.set(task.assigneeId, (counts.get(task.assigneeId) ?? 0) + 1), new Map());

    const workloadPerMember = [...openByAssignee.entries()]
      .map(([assigneeId, openTasks]) => ({
        userId: assigneeId,
        name: userRepository.findById(assigneeId)?.name ?? `User ${assigneeId}`,
        openTasks,
      }))
      .sort((a, b) => b.openTasks - a.openTasks || a.userId - b.userId);

    return {
      projectId, range, totalTasks: tasks.length, doneTasks, completionRate, overdueTasks, workloadPerMember,
    };
  }

  /** US16: the same filtered tasks as the report, one CSV row each, for the manager to open in a spreadsheet. */
  function exportProjectReportCsv(projectId, userId, rangeInput) {
    const { range, tasks } = loadReportTasks(projectId, userId, rangeInput);
    const now = clock.now().toISOString();

    const rows = tasks.map((task) => [
      task.id,
      task.title,
      statusLabel(task.status),
      task.assigneeId == null ? '' : (userRepository.findById(task.assigneeId)?.name ?? `User ${task.assigneeId}`),
      task.dueDate ? task.dueDate.slice(0, 10) : '',
      isOpen(task) && task.dueDate && task.dueDate < now ? 'Yes' : 'No',
    ]);

    const suffix = range.from || range.to ? `_${range.from ?? 'start'}_to_${range.to ?? 'end'}` : '';
    return {
      filename: `report-project-${projectId}${suffix}.csv`,
      csv: toCsv(['Task ID', 'Title', 'Status', 'Assignee', 'Due date', 'Overdue'], rows),
    };
  }

  return { getProjectReport, exportProjectReportCsv };
}

module.exports = { createReportService };