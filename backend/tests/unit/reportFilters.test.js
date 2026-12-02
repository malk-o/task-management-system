'use strict';

const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createReportService } = require('../../src/services/reportService');
const { ForbiddenError, InvalidRequestError } = require('../../src/errors/errors');

/** US16: report filtered by a date range (on the tasks' due dates) and exported as CSV. Repositories are mocks. */
const NOW = new Date('2026-11-10T10:00:00.000Z');
const USERS = { 2: { id: 2, name: 'Sara' }, 3: { id: 3, name: 'Omar' } };

const task = (id, status, assigneeId, dueDate, title = `T${id}`) => ({ id, title, status, assigneeId, dueDate });
const TASKS = [
  task(1, 'DONE', 2, '2026-10-05T12:00:00.000Z'),   // October
  task(2, 'TODO', 2, '2026-11-01T00:00:00.000Z'),   // first instant of November
  task(3, 'DONE', 3, '2026-11-30T23:59:59.000Z'),   // last day of November
  task(4, 'IN_PROGRESS', 3, '2026-12-15T09:00:00.000Z'), // December
  task(5, 'TODO', null, null),                       // no due date
];

function setup({ denyManager = false, tasks = TASKS } = {}) {
  const accessControlService = {
    requireManager: mock.fn(() => { if (denyManager) throw new ForbiddenError('managers only'); }),
  };
  const taskRepository = { findByProjectId: mock.fn(() => tasks) };
  const userRepository = { findById: mock.fn((id) => USERS[id] ?? null) };
  const projectRepository = { findById: mock.fn(() => ({ id: 1, name: 'Demo' })) };
  const service = createReportService({
    taskRepository, userRepository, projectRepository, accessControlService, clock: { now: () => NOW },
  });
  return { service, accessControlService };
}

describe('ReportService date range (unit)', () => {
  it('US16_noRange_includesEveryTaskEvenWithoutADueDate', () => {
    const { service } = setup();

    const report = service.getProjectReport(1, 9);

    assert.equal(report.totalTasks, 5);
    assert.deepEqual(report.range, { from: null, to: null });
  });

  it('US16_range_keepsOnlyTasksDueInsideItBothEndsIncluded', () => {
    const { service } = setup();

    const report = service.getProjectReport(1, 9, { from: '2026-11-01', to: '2026-11-30' });

    assert.equal(report.totalTasks, 2); // tasks 2 and 3
    assert.equal(report.doneTasks, 1);
    assert.equal(report.completionRate, 50);
    assert.deepEqual(report.range, { from: '2026-11-01', to: '2026-11-30' });
  });

  it('US16_range_leavesOutTasksWithNoDueDate', () => {
    const { service } = setup();

    const report = service.getProjectReport(1, 9, { from: '2026-01-01', to: '2026-12-31' });

    assert.equal(report.totalTasks, 4);
  });

  it('US16_onlyFrom_hasNoUpperLimit', () => {
    const { service } = setup();

    assert.equal(service.getProjectReport(1, 9, { from: '2026-11-30' }).totalTasks, 2); // tasks 3 and 4
  });

  it('US16_onlyTo_hasNoLowerLimit', () => {
    const { service } = setup();

    assert.equal(service.getProjectReport(1, 9, { to: '2026-10-31' }).totalTasks, 1); // task 1
  });

  it('US16_range_appliesToOverdueAndWorkloadToo', () => {
    const { service } = setup();

    const report = service.getProjectReport(1, 9, { from: '2026-11-01', to: '2026-11-30' });

    assert.deepEqual(report.overdueTasks.map((t) => t.id), [2]); // task 2 is open and past due; task 3 is done
    assert.deepEqual(report.workloadPerMember, [{ userId: 2, name: 'Sara', openTasks: 1 }]);
  });

  it('US16_range_withNoMatchingTasks_givesAnEmptyReport', () => {
    const { service } = setup();

    const report = service.getProjectReport(1, 9, { from: '2027-01-01', to: '2027-01-31' });

    assert.equal(report.totalTasks, 0);
    assert.equal(report.completionRate, 0);
  });

  it('US16_range_rejectsAnInvalidDate', () => {
    const { service } = setup();

    assert.throws(() => service.getProjectReport(1, 9, { from: '2026-13-45' }), InvalidRequestError);
    assert.throws(() => service.getProjectReport(1, 9, { to: 'tomorrow' }), InvalidRequestError);
    assert.throws(() => service.getProjectReport(1, 9, { from: '2026-02-30' }), InvalidRequestError);
  });

  it('US16_range_rejectsAStartAfterTheEnd', () => {
    const { service } = setup();

    assert.throws(
      () => service.getProjectReport(1, 9, { from: '2026-12-01', to: '2026-11-01' }),
      /start date must not be after the end date/i,
    );
  });

  it('US16_range_isOnlyReadAfterTheManagerCheck', () => {
    const { service } = setup({ denyManager: true });

    assert.throws(() => service.getProjectReport(1, 2, { from: 'garbage' }), ForbiddenError);
  });
});

describe('ReportService CSV export (unit)', () => {
  it('US16_export_hasOneRowPerFilteredTaskWithStatusAssigneeAndOverdue', () => {
    const { service } = setup();

    const { csv } = service.exportProjectReportCsv(1, 9, { from: '2026-11-01', to: '2026-11-30' });

    assert.equal(csv, [
      'Task ID,Title,Status,Assignee,Due date,Overdue',
      '2,T2,To Do,Sara,2026-11-01,Yes',
      '3,T3,Done,Omar,2026-11-30,No',
      '',
    ].join('\r\n'));
  });

  it('US16_export_unassignedAndUndatedTasks_haveEmptyCells', () => {
    const { service } = setup();

    const { csv } = service.exportProjectReportCsv(1, 9);

    assert.match(csv, /\r\n5,T5,To Do,,,No\r\n/);
  });

  it('US16_export_namesTheFileAfterTheProjectAndTheRange', () => {
    const { service } = setup();

    assert.equal(service.exportProjectReportCsv(1, 9).filename, 'report-project-1.csv');
    assert.equal(
      service.exportProjectReportCsv(1, 9, { from: '2026-11-01', to: '2026-11-30' }).filename,
      'report-project-1_2026-11-01_to_2026-11-30.csv',
    );
  });

  it('US16_export_isForManagersOnly', () => {
    const { service, accessControlService } = setup({ denyManager: true });

    assert.throws(() => service.exportProjectReportCsv(1, 2), ForbiddenError);
    assert.deepEqual(accessControlService.requireManager.mock.calls[0].arguments, [2, 1]);
  });
});