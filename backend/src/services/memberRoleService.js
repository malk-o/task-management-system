'use strict';

const { Role } = require('../domain/enums');
const { NotFoundError, InvalidRequestError } = require('../errors/errors');

/**
 * US18 (Member D, with Member B): a project manager changes a member's role or removes a member.
 * Rules:
 *   - only a manager of the project may do it (asked of the Access Control Service)
 *   - a project always keeps at least one manager, so the last manager can be neither demoted nor removed
 *   - a removed member's tasks in the project become unassigned, in the same transaction
 */
function createMemberRoleService({
  projectRepository, projectMemberRepository, userRepository, taskRepository, accessControlService, runInTransaction,
}) {
  function loadProject(projectId) {
    const project = projectRepository.findById(projectId);
    if (!project) {
      throw new NotFoundError(`Project ${projectId} not found`);
    }
    return project;
  }

  function loadMembership(projectId, userId) {
    const membership = projectMemberRepository.findByProjectIdAndUserId(projectId, userId);
    if (!membership) {
      throw new NotFoundError('That user is not a member of this project');
    }
    return membership;
  }

  function keepOneManager(projectId, membership) {
    const managers = projectMemberRepository.findByProjectIdAndRole(projectId, Role.MANAGER);
    if (membership.role === Role.MANAGER && managers.length <= 1) {
      throw new InvalidRequestError('A project needs at least one manager. Make someone else a manager first.');
    }
  }

  return {
    changeRole(projectId, actingUserId, targetUserId, role) {
      loadProject(projectId);
      accessControlService.requireManager(actingUserId, projectId);
      if (!Object.values(Role).includes(role)) {
        throw new InvalidRequestError('role must be MANAGER or MEMBER');
      }
      const membership = loadMembership(projectId, targetUserId);
      if (membership.role !== role) {
        if (role === Role.MEMBER) keepOneManager(projectId, membership);
        projectMemberRepository.updateRole(projectId, targetUserId, role);
      }
      return {
        projectId, userId: targetUserId, role, name: userRepository.findById(targetUserId)?.name ?? `User ${targetUserId}`,
      };
    },

    removeMember(projectId, actingUserId, targetUserId) {
      loadProject(projectId);
      accessControlService.requireManager(actingUserId, projectId);
      const membership = loadMembership(projectId, targetUserId);
      keepOneManager(projectId, membership);
      runInTransaction(() => {
        taskRepository.unassignUserInProject(projectId, targetUserId);
        projectMemberRepository.delete(projectId, targetUserId);
      });
    },
  };
}

module.exports = { createMemberRoleService };