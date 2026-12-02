'use strict';

const { TaskStatus } = require('../domain/enums');

/** "Due soon" on the dashboard means due within the next 3 days. */
const DUE_SOON_HOURS = 72;

const isDone = (task) => task.status === TaskStatus.DONE;

// Earliest due date first, tasks without a due date last. Pure: it only compares the two tasks it is given.
const byDueDate = (a, b) => {
  if (a.dueDate === b.dueDate) return a.id - b.id;
  if (!a.dueDate) return 1;
  if (!b.dueDate) return -1;
  return a.dueDate < b.dueDate ? -1 : 1;
};

/**
 * US15 (Member C): the home dashboard of the signed-in user. It only ever reads the tasks assigned to that
 * user (in projects they still belong to), so there is nothing here that needs a role check.
 * Every list is built with filter / map / sort pipelines, with no counters or mutable variables.
 */
function createDashboardService({ taskRepository, projectRepository, clock }) {
  function getDashboard(userId) {
    const now = clock.now();
    const nowIso = now.toISOString(); // ISO UTC text sorts like time, so strings compare correctly
    const soonIso = new Date(now.getTime() + DUE_SOON_HOURS * 3600 * 1000).toISOString();

    const assigned = taskRepository.findAssignedTo(userId);
    const open = assigned.filter((task) => !isDone(task)).sort(byDueDate);
    const done = assigned.filter(isDone).sort(byDueDate);
    const overdue = open.filter((task) => task.dueDate && task.dueDate < nowIso);
    const dueSoon = open.filter((task) => task.dueDate && task.dueDate >= nowIso && task.dueDate <= soonIso);

    // one lookup per project, however many tasks it has
    const projectNames = new Map(
      [...new Set(assigned.map((task) => task.projectId))]
        .map((projectId) => [projectId, projectRepository.findById(projectId)?.name ?? `Project ${projectId}`]),
    );
    const show = ({ id, title, status, priority, dueDate, projectId }) => (
      { id, title, status, priority, dueDate, projectId, projectName: projectNames.get(projectId) }
    );

    return {
      dueSoonHours: DUE_SOON_HOURS,
      counts: {
        open: open.length,
        overdue: overdue.length,
        dueSoon: dueSoon.length,
        done: done.length,
      },
      myTasks: open.map(show),
      overdue: overdue.map(show),
      dueSoon: dueSoon.map(show),
      done: done.map(show),
    };
  }

  return { getDashboard };
}

module.exports = { createDashboardService, DUE_SOON_HOURS };