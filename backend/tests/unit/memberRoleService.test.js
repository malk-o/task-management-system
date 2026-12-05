'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createMemberRoleService } = require('../../src/services/memberRoleService');
const { createAccessControlService } = require('../../src/security/accessControlService');
const { ForbiddenError, NotFoundError, InvalidRequestError } = require('../../src/errors/errors');

/**
 * US18 (Member D, with Member B): As a project manager, I want to change members' roles and remove
 * members on one screen, and the system to refuse every action a role does not allow, so that only
 * the right people can change project data.
 * Unit tests: fake repositories, the real Access Control Service.
 */
function setup() {
  let members = [
    { projectId: 1, userId: 1, role: 'MANAGER' },
    { projectId: 1, userId: 2, role: 'MEMBER' },
    { projectId: 1, userId: 3, role: 'MEMBER' },
  ];
  const unassigned = [];
  const projectMemberRepository = {
    findByProjectId: (pid) => members.filter((m) => m.projectId === pid),
    findByProjectIdAndUserId: (pid, uid) => members.find((m) => m.projectId === pid && m.userId === uid) ?? null,
    findByProjectIdAndRole: (pid, role) => members.filter((m) => m.projectId === pid && m.role === role),
    updateRole: (pid, uid, role) => {
      members = members.map((m) => (m.projectId === pid && m.userId === uid ? { ...m, role } : m));
      return members.find((m) => m.projectId === pid && m.userId === uid);
    },
    delete: (pid, uid) => { members = members.filter((m) => !(m.projectId === pid && m.userId === uid)); },
  };
  const service = createMemberRoleService({
    projectRepository: { findById: (id) => (id === 1 ? { id: 1, name: 'Demo' } : null) },
    projectMemberRepository,
    userRepository: { findById: (id) => ({ id, name: `User ${id}` }) },
    taskRepository: { unassignUserInProject: (pid, uid) => unassigned.push([pid, uid]) },
    accessControlService: createAccessControlService({ projectMemberRepository }),
    runInTransaction: (work) => work(),
  });
  return { service, roleOf: (uid) => members.find((m) => m.userId === uid)?.role ?? null, unassigned };
}

describe('US18 Role management (unit)', () => {
  it('US18_managerPromotesAMember_toManager', () => {
    const { service, roleOf } = setup();
    const result = service.changeRole(1, 1, 2, 'MANAGER');
    assert.equal(result.role, 'MANAGER');
    assert.equal(roleOf(2), 'MANAGER');
  });

  it('US18_managerDemotesAnotherManager_whenOneManagerStays', () => {
    const { service, roleOf } = setup();
    service.changeRole(1, 1, 2, 'MANAGER');
    service.changeRole(1, 1, 2, 'MEMBER');
    assert.equal(roleOf(2), 'MEMBER');
  });

  it('US18_demotingTheLastManager_isRejected', () => {
    const { service, roleOf } = setup();
    assert.throws(() => service.changeRole(1, 1, 1, 'MEMBER'), { status: 400, message: /at least one manager/i });
    assert.equal(roleOf(1), 'MANAGER');
  });

  it('US18_memberCannotChangeRoles', () => {
    const { service, roleOf } = setup();
    assert.throws(() => service.changeRole(1, 2, 2, 'MANAGER'), ForbiddenError);
    assert.equal(roleOf(2), 'MEMBER');
  });

  it('US18_unknownRole_isRejected', () => {
    const { service } = setup();
    assert.throws(() => service.changeRole(1, 1, 2, 'OWNER'), InvalidRequestError);
  });

  it('US18_changingTheRoleOfANonMember_isNotFound', () => {
    const { service } = setup();
    assert.throws(() => service.changeRole(1, 1, 9, 'MANAGER'), NotFoundError);
  });

  it('US18_unknownProject_isNotFound', () => {
    const { service } = setup();
    assert.throws(() => service.changeRole(99, 1, 2, 'MANAGER'), NotFoundError);
  });

  it('US18_managerRemovesAMember_andTheirTasksAreUnassigned', () => {
    const { service, roleOf, unassigned } = setup();
    service.removeMember(1, 1, 3);
    assert.equal(roleOf(3), null);
    assert.deepEqual(unassigned, [[1, 3]]);
  });

  it('US18_removingTheLastManager_isRejected', () => {
    const { service, roleOf } = setup();
    assert.throws(() => service.removeMember(1, 1, 1), { status: 400, message: /at least one manager/i });
    assert.equal(roleOf(1), 'MANAGER');
  });

  it('US18_memberCannotRemoveAnyone', () => {
    const { service, roleOf } = setup();
    assert.throws(() => service.removeMember(1, 2, 3), ForbiddenError);
    assert.equal(roleOf(3), 'MEMBER');
  });
});