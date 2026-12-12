'use strict';

const events = require('../events/events');
const { NotFoundError, InvalidRequestError } = require('../errors/errors');
const { applyTaskListQuery } = require('./taskListQuery');

/**
 * FR2 + NFR2 (Member B): create, edit, delete and list tasks, and assign them to a project member.
 * Status changes live in StatusService (Member C), so the two members do not edit the same file.
 * Rules: only a manager creates, edits, deletes and assigns; the assignee must be a member of the
 * task's project; the task is saved first and the taskAssigned event is published after,
 * so listeners can load it.
 */
function createTaskService({
  taskRepository, projectRepository, projectMemberRepository, taskFactory,
  accessControlService, eventPublisher, runInTransaction,
  clock = { now: () => new Date() },
}) {
  function loadProject(projectId) {
    const project = projectRepository.findById(projectId);
    if (!project) {
      throw new NotFoundError(`Project ${projectId} not found`);
    }
    return project;
  }

  function requireAssigneeInProject(assigneeId, projectId) {
    if (!projectMemberRepository.existsByProjectIdAndUserId(projectId, assigneeId)) {
      throw new InvalidRequestError('The assignee must be a member of the project');
    }
  }

  // Only manual creation rejects a past due date: generated occurrences use the factory directly.
  function requireDueDateNotInPast(dueDate) {
    if (dueDate === undefined || dueDate === null || dueDate === '') return;
    const parsed = new Date(dueDate);
    if (Number.isNaN(parsed.getTime())) return; // the factory reports invalid dates
    const today = clock.now().toISOString().slice(0, 10);
    if (parsed.toISOString().slice(0, 10) < today) {
      throw new InvalidRequestError('The due date cannot be in the past');
    }
  }

  const publishAssigned = (task, assigneeId, actingUserId) =>
    eventPublisher.publish(events.taskAssigned(task.id, assigneeId, actingUserId));

  return {
    createTask(actingUserId, {
      projectId, title, description, priority, dueDate, assigneeId,
    } = {}) {
      const project = loadProject(projectId);
      accessControlService.requireManager(actingUserId, projectId);
      if (project.archived) {
        throw new InvalidRequestError('This project is archived');
      }
      requireDueDateNotInPast(dueDate);
      if (assigneeId !== undefined && assigneeId !== null) {
        requireAssigneeInProject(assigneeId, projectId);
      }

      const task = runInTransaction(() => taskRepository.save(taskFactory.create({
        projectId, title, description, priority, dueDate, assigneeId,
      })));

      if (task.assigneeId !== null) {
        publishAssigned(task, task.assigneeId, actingUserId);
      }
      return task;
    },

    assignTask(taskId, assigneeId, actingUserId) {
      const task = taskRepository.findById(taskId);
      if (!task) {
        throw new NotFoundError(`Task ${taskId} not found`);
      }
      accessControlService.requireManager(actingUserId, task.projectId);
      requireAssigneeInProject(assigneeId, task.projectId);

      if (task.assigneeId === assigneeId) {
        return task; // already assigned to this person: nothing changes, nobody is notified twice
      }
      const updated = runInTransaction(() => taskRepository.save({ ...task, assigneeId }));
      publishAssigned(updated, assigneeId, actingUserId);
      return updated;
    },

    listProjectTasks(projectId, userId, query = {}) {
      loadProject(projectId);
      accessControlService.requireMember(userId, projectId);
      return applyTaskListQuery(taskRepository.findByProjectId(projectId), query);
    },

    updateTask(taskId, changes = {}, actingUserId) {
      const task = taskRepository.findById(taskId);
      if (!task) {
        throw new NotFoundError(`Task ${taskId} not found`);
      }
      accessControlService.requireManager(actingUserId, task.projectId);

      const pick = (key) => (key in changes ? changes[key] : task[key]);
      if ('title' in changes && (typeof changes.title !== 'string' || changes.title.trim() === '')) {
        throw new InvalidRequestError('A task needs a title');
      }
      if ('dueDate' in changes && changes.dueDate !== task.dueDate) {
        requireDueDateNotInPast(changes.dueDate);
      }
      const assigneeId = pick('assigneeId') ?? null;
      if ('assigneeId' in changes && assigneeId !== null) {
        requireAssigneeInProject(assigneeId, task.projectId);
      }

      // the factory validates and normalises title, priority and due date in one place
      const valid = taskFactory.create({
        projectId: task.projectId,
        title: pick('title'),
        description: pick('description'),
        priority: pick('priority'),
        dueDate: pick('dueDate'),
        assigneeId,
      });
      const updated = runInTransaction(() => taskRepository.save({
        ...task,
        title: valid.title,
        description: valid.description ?? null,
        priority: valid.priority ?? null,
        dueDate: valid.dueDate ?? null,
        assigneeId,
      }));
      if (assigneeId !== null && assigneeId !== task.assigneeId) {
        publishAssigned(updated, assigneeId, actingUserId);
      }
      return updated;
    },

    deleteTask(taskId, actingUserId) {
      const task = taskRepository.findById(taskId);
      if (!task) {
        throw new NotFoundError(`Task ${taskId} not found`);
      }
      accessControlService.requireManager(actingUserId, task.projectId);
      taskRepository.softDelete(taskId);
    },
  };
}

module.exports = { createTaskService };