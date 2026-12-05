
'use strict';

const { createTransactionRunner } = require('./db/database');
const { createUserRepository } = require('./repositories/userRepository');
const { createProjectRepository } = require('./repositories/projectRepository');
const { createProjectMemberRepository } = require('./repositories/projectMemberRepository');
const { createTaskRepository } = require('./repositories/taskRepository');
const { createNotificationRepository } = require('./repositories/notificationRepository');
const { createNotificationPreferenceRepository } = require('./repositories/notificationPreferenceRepository');
const { createRecurrenceRuleRepository } = require('./repositories/recurrenceRuleRepository');
const { SynchronousEventPublisher } = require('./events/eventPublisher');
const { createNotificationService } = require('./services/notificationService');
const { createDueSoonService } = require('./services/dueSoonService');
const { createAccessControlService } = require('./security/accessControlService');
const { createTaskFactory } = require('./factories/taskFactory');
const { createTaskService } = require('./services/taskService');
const { createProjectService } = require('./services/projectService');
const { createRecurrenceService } = require('./services/recurrenceService');
const { createCommentService } = require('./services/commentService');
const { createCommentRepository } = require('./repositories/commentRepository');
const { createStatusLogRepository } = require('./repositories/statusLogRepository');
const { createStatusService } = require('./services/statusService');
const { createReportService } = require('./services/reportService');
const { createDashboardService } = require('./services/dashboardService');
const { createMemberRoleService } = require('./services/memberRoleService');

/**
 * Composition root: the ONE place where objects are created and connected.
 * Services receive their dependencies as arguments (Dependency Inversion), so tests can pass fakes.
 * Add your own repositories and services here and return them.
 */
function buildContainer({ db, clock, config }) {
  const runInTransaction = createTransactionRunner(db);

  // repositories (data access)
  const userRepository = createUserRepository(db);
  const projectRepository = createProjectRepository(db);
  const projectMemberRepository = createProjectMemberRepository(db);
  const taskRepository = createTaskRepository(db);
  const notificationRepository = createNotificationRepository(db);
  const notificationPreferenceRepository = createNotificationPreferenceRepository(db);
  const recurrenceRuleRepository = createRecurrenceRuleRepository(db);
  const statusLogRepository = createStatusLogRepository(db); // Member C
  const commentRepository = createCommentRepository(db); // Member D

  // Observer: publisher + listeners
  const eventPublisher = new SynchronousEventPublisher();

  // services
  const accessControlService = createAccessControlService({ projectMemberRepository });
  const notificationService = createNotificationService({
    notificationRepository, taskRepository, projectMemberRepository, clock, runInTransaction,
    preferenceRepository: notificationPreferenceRepository,
  });
  eventPublisher.subscribe(notificationService);

  const dueSoonService = createDueSoonService({
    taskRepository,
    eventPublisher,
    clock,
    windowHours: config.dueSoonWindowHours,
    runInTransaction,
  });

  // TODO members A-D: these are empty for now; fill them in (see docs/MEMBER_TODO.md)
  const taskFactory = createTaskFactory();
  // Member B (FR2, NFR2): projects, task creation and assignment
  const projectService = createProjectService({
    projectRepository, projectMemberRepository, userRepository, accessControlService, runInTransaction,
  });
  const taskService = createTaskService({
    taskRepository, projectRepository, projectMemberRepository, taskFactory,
    accessControlService, eventPublisher, runInTransaction, clock,
  });
  const recurrenceService = createRecurrenceService({
    recurrenceRuleRepository, taskRepository, taskFactory, runInTransaction, accessControlService, clock,
  });
  // Member D (FR4, NFR4): comments and mentions
  const commentService = createCommentService({
    commentRepository, taskRepository, userRepository, projectMemberRepository,
    accessControlService, eventPublisher, runInTransaction, clock,
  });
    // Member D (US18): change a member's role, remove a member (managers only)
  const memberRoleService = createMemberRoleService({
    projectRepository, projectMemberRepository, userRepository, taskRepository, accessControlService, runInTransaction,
  });
  // Member C (FR3, NFR3): status workflow
  const statusService = createStatusService({
    taskRepository, statusLogRepository, eventPublisher, accessControlService, runInTransaction, clock,});
    // Member C (US15): the home dashboard
  const dashboardService = createDashboardService({ 
    taskRepository, projectRepository, clock });
  const reportService = createReportService({
    taskRepository, userRepository, projectRepository, accessControlService, clock,});
    return {
    db,
    clock,
    config,
    runInTransaction,
    userRepository,
    projectRepository,
    projectMemberRepository,
    taskRepository,
    notificationRepository,
    notificationPreferenceRepository,
    recurrenceRuleRepository,
    statusLogRepository,
    commentRepository,
    eventPublisher,
    accessControlService,
    notificationService,
    dueSoonService,
    taskFactory,
    projectService,    
    taskService,
    recurrenceService,
    commentService,
    memberRoleService,
    statusService,
    reportService,
    dashboardService,
  };
}

module.exports = { buildContainer };
