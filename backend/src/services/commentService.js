'use strict';

const events = require('../events/events');
const { NotFoundError, InvalidRequestError } = require('../errors/errors');
const { extractMentions, mentionHandleOf } = require('../domain/mentions');

const MAX_COMMENT_LENGTH = 2000;

/**
 * FR4 (Member D): comments on a task and @mentions of project members.
 * Rules:
 *   - only members of the task's project can read or write its comments (NFR4)
 *   - only the author can edit or delete a comment, not even a manager (US17)
 *   - a mention counts only for a member of the project; each person once per comment; never yourself
 *   - the comment and its mentions are saved in one transaction
 *   - for each valid mention a mentionCreated event is published; the Notification Service
 *     (Member E) turns it into a notification, so this service never calls it directly (Observer).
 *     After an edit, only the people who are newly mentioned are notified.
 * Every "who may do this" decision is asked of the Access Control Service.
 */
function createCommentService({
  commentRepository, taskRepository, userRepository, projectMemberRepository,
  accessControlService, eventPublisher, runInTransaction, clock,
}) {
  function loadTask(taskId) {
    const task = taskRepository.findById(taskId);
    if (!task) {
      throw new NotFoundError(`Task ${taskId} not found`);
    }
    return task;
  }

  function loadComment(commentId) {
    const comment = commentRepository.findById(commentId);
    if (!comment) {
      throw new NotFoundError(`Comment ${commentId} not found`);
    }
    return comment;
  }

  const nameOf = (userId) => userRepository.findById(userId)?.name ?? 'Former user';

  // the same rules for a new comment and an edited one
  function cleanText(body) {
    const text = typeof body === 'string' ? body.trim() : '';
    if (text === '') {
      throw new InvalidRequestError('A comment cannot be empty');
    }
    if (text.length > MAX_COMMENT_LENGTH) {
      throw new InvalidRequestError(`A comment can be at most ${MAX_COMMENT_LENGTH} characters`);
    }
    return text;
  }

  function projectMembers(projectId) {
    return projectMemberRepository.findByProjectId(projectId)
      .map((member) => userRepository.findById(member.userId))
      .filter(Boolean);
  }

  function findMentionedMembers(text, projectId, authorId) {
    const names = extractMentions(text);
    return projectMembers(projectId)
      .filter((user) => names.includes(mentionHandleOf(user)))
      .filter((user) => user.id !== authorId);
  }

  const withDetails = (comment, mentionedIds) => ({
    ...comment,
    authorName: nameOf(comment.authorId),
    mentions: mentionedIds.map((id) => ({ id, name: nameOf(id) })),
  });

  function addComment(taskId, userId, body) {
    const task = loadTask(taskId);
    accessControlService.requireMember(userId, task.projectId);
    const text = cleanText(body);

    const mentioned = findMentionedMembers(text, task.projectId, userId);
    const comment = runInTransaction(() => commentRepository.saveWithMentions(
      { taskId, authorId: userId, body: text, createdAt: clock.now().toISOString() },
      mentioned.map((user) => user.id),
    ));

    // published after saving, so the listener can load the task
    mentioned.forEach((user) => eventPublisher.publish(events.mentionCreated(taskId, user.id, userId)));

    return withDetails(comment, mentioned.map((user) => user.id));
  }

  function listComments(taskId, userId) {
    const task = loadTask(taskId);
    accessControlService.requireMember(userId, task.projectId);

    return commentRepository.findByTask(taskId)
      .map((comment) => withDetails(comment, commentRepository.findMentionedUserIds(comment.id)));
  }

  /** US17: the author changes the text. New mentions are notified, removed ones are dropped. */
  function editComment(commentId, userId, body) {
    const comment = loadComment(commentId);
    const task = loadTask(comment.taskId);
    accessControlService.requireMember(userId, task.projectId);
    accessControlService.requireAuthor(userId, comment);
    const text = cleanText(body);

    const before = commentRepository.findMentionedUserIds(commentId);
    const mentionedIds = findMentionedMembers(text, task.projectId, userId).map((user) => user.id).sort((a, b) => a - b);
    const updated = runInTransaction(() => {
      commentRepository.replaceMentions(commentId, mentionedIds);
      return commentRepository.update(commentId, { body: text, updatedAt: clock.now().toISOString() });
    });

    mentionedIds
      .filter((id) => !before.includes(id))
      .forEach((id) => eventPublisher.publish(events.mentionCreated(comment.taskId, id, userId)));

    return withDetails(updated, mentionedIds);
  }

  /** US17: the author removes the comment and its mentions. */
  function deleteComment(commentId, userId) {
    const comment = loadComment(commentId);
    const task = loadTask(comment.taskId);
    accessControlService.requireMember(userId, task.projectId);
    accessControlService.requireAuthor(userId, comment);

    runInTransaction(() => commentRepository.deleteWithMentions(commentId));
  }

  /** US17: who can be suggested after "@" on this task: the other members, with the name to type. */
  function listMentionable(taskId, userId) {
    const task = loadTask(taskId);
    accessControlService.requireMember(userId, task.projectId);

    return projectMembers(task.projectId)
      .filter((user) => user.id !== userId)
      .map((user) => ({ id: user.id, name: user.name, handle: user.name.trim().split(/\s+/)[0] }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  return { addComment, listComments, editComment, deleteComment, listMentionable };
}

module.exports = { createCommentService, MAX_COMMENT_LENGTH };