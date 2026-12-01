'use strict';

const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createStatusService } = require('../../src/services/statusService');
const { ForbiddenError } = require('../../src/errors/errors');

/** US15: the task list behind the board. Only tasks of the user's own projects, each with its allowed next statuses. */
function setup({ denyMember = false } = {}) {
  const tasks = [
    { id: 1, projectId: 1, status: 'TODO' },
    { id: 2, projectId: 1, status: 'DONE' },
  ];
  const taskRepository = {
    findByProjectId: mock.fn(() => tasks),
    findByMemberUserId: mock.fn(() => tasks),
  };
  const accessControlService = {
    requireMember: mock.fn(() => { if (denyMember) throw new ForbiddenError('not a member'); }),
  };
  const service = createStatusService({
    taskRepository, statusLogRepository: {}, eventPublisher: {}, accessControlService,
    runInTransaction: (work) => work(), clock: { now: () => new Date() },
  });
  return { service, taskRepository, accessControlService };
}

describe('StatusService.listTasks (unit)', () => {
  it('US15_listTasks_withAProject_checksMembershipAndReturnsThatProjectsTasks', () => {
    const { service, taskRepository, accessControlService } = setup();

    const list = service.listTasks(7, { projectId: 1 });

    assert.deepEqual(accessControlService.requireMember.mock.calls[0].arguments, [7, 1]);
    assert.equal(taskRepository.findByProjectId.mock.callCount(), 1);
    assert.equal(list.length, 2);
  });

  it('US15_listTasks_withAProject_aNonMemberIsDenied_andNothingIsRead', () => {
    const { service, taskRepository } = setup({ denyMember: true });

    assert.throws(() => service.listTasks(7, { projectId: 1 }), ForbiddenError);
    assert.equal(taskRepository.findByProjectId.mock.callCount(), 0);
  });

  it('US15_listTasks_withoutAProject_returnsOnlyTheTasksOfTheUsersOwnProjects', () => {
    const { service, taskRepository } = setup();

    service.listTasks(7);

    assert.deepEqual(taskRepository.findByMemberUserId.mock.calls[0].arguments, [7]);
  });

  it('US15_listTasks_addsTheAllowedNextStatusesToEveryTask', () => {
    const { service } = setup();

    const [todo, done] = service.listTasks(7, { projectId: 1 });

    assert.deepEqual(todo.allowedTransitions, ['IN_PROGRESS']);
    assert.deepEqual(done.allowedTransitions, []);
  });
});