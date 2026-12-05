'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTaskService } = require('../../src/services/taskService');
const { createTaskFactory } = require('../../src/factories/taskFactory');
const { NotFoundError, InvalidRequestError } = require('../../src/errors/errors');

function buildFakes() {
  const saved = [];
  const published = [];
  const accessChecks = [];
  const deleted = [];
  const members = new Set(['1:1', '1:2']);
  const tasks = new Map();
  const project = { id: 1, name: 'Demo', archived: false };
  const state = { denyManager: false };

  const taskRepository = {
    save: (task) => {
      const stored = { ...task, id: task.id ?? 100 + saved.length };
      saved.push(stored);
      tasks.set(stored.id, stored);
      return stored;
    },
    findById: (id) => tasks.get(id) ?? null,
    findByProjectId: (projectId) => [...tasks.values()].filter((t) => t.projectId === projectId),
    softDelete: (id) => { deleted.push(id); tasks.delete(id); },
  };
  const accessControlService = {
    requireManager: (userId, projectId) => {
      accessChecks.push(['manager', userId, projectId]);
      if (state.denyManager) throw new Error('forbidden');
    },
    requireMember: (userId, projectId) => accessChecks.push(['member', userId, projectId]),
  };
  return {
    saved, published, accessChecks, deleted, tasks, project, state,
    deps: {
      taskRepository,
      projectRepository: { findById: (id) => (id === 1 ? project : null) },
      projectMemberRepository: { existsByProjectIdAndUserId: (p, u) => members.has(`${p}:${u}`) },
      accessControlService,
      eventPublisher: { publish: (e) => published.push(e) },
      taskFactory: createTaskFactory(),
      runInTransaction: (work) => work(),
    },
  };
}

describe('US13 Edit and delete tasks (unit)', () => {
  let fakes;
  let service;

  beforeEach(() => {
    fakes = buildFakes();
    service = createTaskService({ ...fakes.deps, clock: { now: () => new Date('2026-11-10T15:30:00.000Z') } });
    fakes.tasks.set(10, {
      id: 10, projectId: 1, title: 'Old title', description: 'd', priority: 'LOW',
      dueDate: '2026-11-20T08:00:00.000Z', status: 'IN_PROGRESS', assigneeId: null,
    });
    fakes.tasks.set(11, {
      id: 11, projectId: 1, title: 'Already late', description: null, priority: null,
      dueDate: '2026-11-01T08:00:00.000Z', status: 'TODO', assigneeId: null,
    });
  });

  it('US13_editTask_changesTitleAndPriority_andKeepsStatusAndProject', () => {
    const t = service.updateTask(10, { title: 'New title', priority: 'HIGH' }, 1);
    assert.equal(t.title, 'New title');
    assert.equal(t.priority, 'HIGH');
    assert.equal(t.status, 'IN_PROGRESS');
    assert.equal(t.projectId, 1);
  });

  it('US13_editTask_trimsTheTitle', () => {
    assert.equal(service.updateTask(10, { title: '  Spaced  ' }, 1).title, 'Spaced');
  });

  it('US13_editTask_emptyTitle_isRejected_andNothingIsSaved', () => {
    assert.throws(() => service.updateTask(10, { title: '   ' }, 1), InvalidRequestError);
    assert.equal(fakes.saved.length, 0);
  });

  it('US13_editTask_unknownPriority_isRejected', () => {
    assert.throws(() => service.updateTask(10, { priority: 'URGENT!!' }, 1), InvalidRequestError);
  });

  it('US13_editTask_dueDateInThePast_isRejected', () => {
    assert.throws(
      () => service.updateTask(10, { dueDate: '2026-11-09T08:00:00.000Z' }, 1),
      (e) => e instanceof InvalidRequestError && /past/i.test(e.message),
    );
  });

  it('US13_editTask_keepingAnAlreadyPastDueDate_isAccepted', () => {
    const t = service.updateTask(11, { title: 'Renamed' }, 1);
    assert.equal(t.dueDate, '2026-11-01T08:00:00.000Z');
  });

  it('US13_editTask_cannotChangeStatusOrProject', () => {
    const t = service.updateTask(10, { title: 'X', status: 'DONE', projectId: 2 }, 1);
    assert.equal(t.status, 'IN_PROGRESS');
    assert.equal(t.projectId, 1);
  });

  it('US13_editTask_byANonManager_isForbidden_andNothingChanges', () => {
    fakes.state.denyManager = true;
    assert.throws(() => service.updateTask(10, { title: 'Hack' }, 2), /forbidden/);
    assert.equal(fakes.saved.length, 0);
  });

  it('US13_editTask_unknownTask_isNotFound', () => {
    assert.throws(() => service.updateTask(999, { title: 'X' }, 1), NotFoundError);
  });

  it('US13_editTask_newAssignee_publishesTaskAssigned', () => {
    service.updateTask(10, { assigneeId: 2 }, 1);
    assert.equal(fakes.published.length, 1);
    assert.equal(fakes.published[0].type, 'TASK_ASSIGNED');
    assert.equal(fakes.published[0].assigneeId, 2);
  });

  it('US13_editTask_assigneeWhoIsNotAMember_isRejected', () => {
    assert.throws(() => service.updateTask(10, { assigneeId: 99 }, 1), InvalidRequestError);
    assert.equal(fakes.published.length, 0);
  });

  it('US13_editTask_assigneeNull_unassignsWithoutAnEvent', () => {
    fakes.tasks.get(10).assigneeId = 2;
    const t = service.updateTask(10, { assigneeId: null }, 1);
    assert.equal(t.assigneeId, null);
    assert.equal(fakes.published.length, 0);
  });

  it('US13_deleteTask_byTheManager_removesIt', () => {
    service.deleteTask(10, 1);
    assert.deepEqual(fakes.deleted, [10]);
    assert.deepEqual(fakes.accessChecks.at(-1), ['manager', 1, 1]);
  });

  it('US13_deleteTask_byANonManager_isForbidden_andDeletesNothing', () => {
    fakes.state.denyManager = true;
    assert.throws(() => service.deleteTask(10, 2), /forbidden/);
    assert.equal(fakes.deleted.length, 0);
  });

  it('US13_deleteTask_unknownTask_isNotFound', () => {
    assert.throws(() => service.deleteTask(999, 1), NotFoundError);
  });

  it('US13_createTask_inAnArchivedProject_isRejected', () => {
    fakes.project.archived = true;
    assert.throws(
      () => service.createTask(1, { projectId: 1, title: 'New' }),
      (e) => e instanceof InvalidRequestError && /archived/i.test(e.message),
    );
    assert.equal(fakes.saved.length, 0);
  });
});

describe('US14 Search, filter and sort tasks (unit)', () => {
  let fakes;
  let service;
  const ids = (list) => list.map((t) => t.id);

  beforeEach(() => {
    fakes = buildFakes();
    service = createTaskService({ ...fakes.deps });
    const base = { projectId: 1, description: null };
    fakes.tasks.set(1, { ...base, id: 1, title: 'Write report', description: 'quarterly numbers', status: 'TODO', assigneeId: 2, priority: 'HIGH', dueDate: '2026-11-20T08:00:00.000Z' });
    fakes.tasks.set(2, { ...base, id: 2, title: 'Fix login bug', status: 'IN_PROGRESS', assigneeId: 1, priority: 'LOW', dueDate: '2026-11-12T08:00:00.000Z' });
    fakes.tasks.set(3, { ...base, id: 3, title: 'Review report', status: 'DONE', assigneeId: 2, priority: 'LOW', dueDate: null });
    fakes.tasks.set(4, { ...base, id: 4, title: 'Plan sprint', status: 'TODO', assigneeId: null, priority: null, dueDate: '2026-11-15T08:00:00.000Z' });
  });

  it('US14_noFilters_returnsEveryTask_andStillChecksMembership', () => {
    const list = service.listProjectTasks(1, 2);
    assert.deepEqual(ids(list), [1, 2, 3, 4]);
    assert.deepEqual(fakes.accessChecks, [['member', 2, 1]]);
  });

  it('US14_search_matchesTheTitleIgnoringCase', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { q: 'REPORT' })), [1, 3]);
  });

  it('US14_search_alsoMatchesTheDescription', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { q: 'quarterly' })), [1]);
  });

  it('US14_filterByStatus_keepsOnlyThatStatus', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { status: 'TODO' })), [1, 4]);
  });

  it('US14_filterByAssignee_keepsOnlyThatPerson', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { assigneeId: 2 })), [1, 3]);
  });

  it('US14_filterByPriority_keepsOnlyThatPriority', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { priority: 'LOW' })), [2, 3]);
  });

  it('US14_filters_combineWithAnd', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { q: 'report', status: 'TODO' })), [1]);
  });

  it('US14_filter_withNoMatch_returnsAnEmptyList', () => {
    assert.deepEqual(service.listProjectTasks(1, 2, { q: 'zzz' }), []);
  });

  it('US14_sortByDueDate_putsTheEarliestFirst_andTasksWithoutADateLast', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { sort: 'dueDate' })), [2, 4, 1, 3]);
  });

  it('US14_sortByDueDate_descending_keepsTasksWithoutADateLast', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { sort: 'dueDate', order: 'desc' })), [1, 4, 2, 3]);
  });

  it('US14_sortByPriority_putsHighFirst_andNoPriorityLast', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { sort: 'priority' })), [1, 2, 3, 4]);
  });

  it('US14_sortByTitle_isAlphabetical', () => {
    assert.deepEqual(ids(service.listProjectTasks(1, 2, { sort: 'title' })), [2, 4, 3, 1]);
  });

  it('US14_unknownStatusPrioritySortOrOrder_isRejected', () => {
    assert.throws(() => service.listProjectTasks(1, 2, { status: 'NOPE' }), InvalidRequestError);
    assert.throws(() => service.listProjectTasks(1, 2, { priority: 'NOPE' }), InvalidRequestError);
    assert.throws(() => service.listProjectTasks(1, 2, { sort: 'colour' }), InvalidRequestError);
    assert.throws(() => service.listProjectTasks(1, 2, { sort: 'title', order: 'sideways' }), InvalidRequestError);
  });
});