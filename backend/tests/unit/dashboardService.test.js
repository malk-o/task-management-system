'use strict';

const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createDashboardService } = require('../../src/services/dashboardService');

/** US15: the home dashboard. My open tasks, the overdue ones and the ones due soon (next 72 hours). Mocked repositories. */
const NOW = new Date('2026-11-10T10:00:00.000Z');
const hours = (h) => new Date(NOW.getTime() + h * 3600 * 1000).toISOString();
const task = (id, status, dueDate, title = `T${id}`) =>
  ({ id, title, status, priority: 'MEDIUM', dueDate, projectId: 1, assigneeId: 7 });

function setup(tasks) {
  const taskRepository = { findAssignedTo: mock.fn(() => tasks) };
  const projectRepository = { findById: mock.fn(() => ({ id: 1, name: 'Demo project' })) };
  const service = createDashboardService({ taskRepository, projectRepository, clock: { now: () => NOW } });
  return { service, taskRepository };
}

describe('DashboardService (unit)', () => {
  it('US15_dashboard_asksForTheTasksAssignedToTheSignedInUser', () => {
    const { service, taskRepository } = setup([]);

    service.getDashboard(7);

    assert.deepEqual(taskRepository.findAssignedTo.mock.calls[0].arguments, [7]);
  });

  it('US15_dashboard_myTasks_areTheOpenOnesWithTheEarliestDueDateFirst', () => {
    const { service } = setup([
      task(1, 'TODO', hours(100)),
      task(2, 'DONE', hours(-5)),
      task(3, 'IN_PROGRESS', hours(2)),
      task(4, 'TODO', null),
    ]);

    const { myTasks } = service.getDashboard(7);

    assert.deepEqual(myTasks.map((t) => t.id), [3, 1, 4]);
  });

  it('US15_dashboard_overdue_isOpenAndPastDue', () => {
    const { service } = setup([
      task(1, 'TODO', hours(-30)),
      task(2, 'IN_REVIEW', hours(-1)),
      task(3, 'DONE', hours(-30)),
      task(4, 'TODO', hours(5)),
    ]);

    const { overdue } = service.getDashboard(7);

    assert.deepEqual(overdue.map((t) => t.id), [1, 2]);
  });

  it('US15_dashboard_dueSoon_isOpenAndDueInTheNext72Hours', () => {
    const { service } = setup([
      task(1, 'TODO', hours(1)),
      task(2, 'TODO', hours(72)),
      task(3, 'TODO', hours(73)),
      task(4, 'TODO', hours(-1)),
      task(5, 'DONE', hours(10)),
    ]);

    const { dueSoon, dueSoonHours } = service.getDashboard(7);

    assert.deepEqual(dueSoon.map((t) => t.id), [1, 2]);
    assert.equal(dueSoonHours, 72);
  });

  it('US15_dashboard_aTaskIsNeverBothOverdueAndDueSoon', () => {
    const { service } = setup([task(1, 'TODO', hours(-1)), task(2, 'TODO', hours(1))]);

    const { overdue, dueSoon } = service.getDashboard(7);

    assert.deepEqual(overdue.map((t) => t.id), [1]);
    assert.deepEqual(dueSoon.map((t) => t.id), [2]);
  });

  it('US15_dashboard_counts_summariseTheLists', () => {
    const { service } = setup([
      task(1, 'TODO', hours(-30)),
      task(2, 'TODO', hours(5)),
      task(3, 'DONE', hours(-30)),
      task(4, 'IN_PROGRESS', null),
    ]);

    assert.deepEqual(service.getDashboard(7).counts, { open: 3, overdue: 1, dueSoon: 1, done: 1 });
  });

  it('US15_dashboard_done_listsTheFinishedTasksByName', () => {
    const { service } = setup([
      task(1, 'DONE', hours(-30)),
      task(2, 'TODO', hours(5)),
      task(3, 'DONE', hours(-5)),
    ]);

    const { done, counts } = service.getDashboard(7);

    assert.deepEqual(done.map((t) => t.id), [1, 3]);
    assert.equal(counts.done, 2);
  });
  
  it('US15_dashboard_eachTaskCarriesItsProjectName', () => {
    const { service } = setup([task(1, 'TODO', hours(5))]);

    assert.equal(service.getDashboard(7).myTasks[0].projectName, 'Demo project');
  });

  it('US15_dashboard_withNoTasks_isEmptyNotAnError', () => {
    const { service } = setup([]);

    assert.deepEqual(service.getDashboard(7), {
      dueSoonHours: 72,
      counts: { open: 0, overdue: 0, dueSoon: 0, done: 0 },
      myTasks: [],
      overdue: [],
      dueSoon: [],
      done: [],
    });
  });
});