'use strict';

const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createNotificationService } = require('../../src/services/notificationService');
const events = require('../../src/events/events');
const { InvalidRequestError } = require('../../src/errors/errors');

/** US9 unit tests: repositories are mocks, so no database is needed. */
const NOW = new Date('2026-12-01T10:00:00.000Z');

function setup({ muted = false } = {}) {
  const saved = [];
  const notificationRepository = { save: mock.fn((n) => { saved.push(n); return { id: 1, ...n }; }) };
  const taskRepository = { findById: mock.fn(() => ({ id: 100, title: 'Demo', projectId: 1, assigneeId: 10 })) };
  const preferenceRepository = {
    isMuted: mock.fn(() => muted),
    findMutedTypes: mock.fn(() => []),
    replaceMutedTypes: mock.fn(),
  };
  const service = createNotificationService({
    notificationRepository, taskRepository, projectMemberRepository: {}, preferenceRepository, clock: { now: () => NOW },
  });
  return { service, saved, preferenceRepository };
}

describe('US9 notification preferences (unit)', () => {
  it('US9_aMutedType_isNotSaved', () => {
    const { service, saved, preferenceRepository } = setup({ muted: true });

    service.onEvent(events.taskAssigned(100, 10, 20));

    assert.equal(saved.length, 0);
    assert.deepEqual(preferenceRepository.isMuted.mock.calls[0].arguments, [10, 'TASK_ASSIGNED']);
  });

  it('US9_aTypeThatIsNotMuted_isSaved', () => {
    const { service, saved } = setup({ muted: false });

    service.onEvent(events.taskAssigned(100, 10, 20));

    assert.equal(saved.length, 1);
  });

  it('US9_withoutAPreferenceRepository_everythingIsSaved', () => {
    const saved = [];
    const service = createNotificationService({
      notificationRepository: { save: (n) => { saved.push(n); return n; } },
      taskRepository: { findById: () => ({ id: 100, title: 'Demo', projectId: 1, assigneeId: 10 }) },
      projectMemberRepository: {},
      clock: { now: () => NOW },
    });

    service.onEvent(events.taskAssigned(100, 10, 20));

    assert.equal(saved.length, 1);
  });

  it('US9_setMutedTypes_rejectsUnknownTypesAndSavesNothing', () => {
    const { service, preferenceRepository } = setup();

    assert.throws(() => service.setMutedTypes(10, ['NOPE']), InvalidRequestError);
    assert.throws(() => service.setMutedTypes(10, 'MENTION'), InvalidRequestError);
    assert.equal(preferenceRepository.replaceMutedTypes.mock.callCount(), 0);
  });

  it('US9_setMutedTypes_removesDuplicatesBeforeSaving', () => {
    const { service, preferenceRepository } = setup();

    service.setMutedTypes(10, ['MENTION', 'MENTION']);

    assert.deepEqual(preferenceRepository.replaceMutedTypes.mock.calls[0].arguments, [10, ['MENTION']]);
  });
});
