'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createCommentService } = require('../../src/services/commentService');
const { createAccessControlService } = require('../../src/security/accessControlService');
const { EventType } = require('../../src/events/events');
const { ForbiddenError, NotFoundError, InvalidRequestError } = require('../../src/errors/errors');

/**
 * US17 (Member D): As a project member, I want to edit or delete my own comments and get name
 * suggestions when I type @, so that the discussion stays correct and I mention the right colleague.
 * Unit tests: the repositories are fakes, the real Access Control Service decides who may do what.
 */
const NOW = new Date('2026-12-05T10:00:00.000Z');
const users = [
  { id: 1, name: 'Mona Manager' },
  { id: 2, name: 'Sara Member' },
  { id: 3, name: 'Omar Member' },
  { id: 5, name: 'Nour Member' }, // not in the project
];
const members = [
  { projectId: 1, userId: 1, role: 'MANAGER' },
  { projectId: 1, userId: 2, role: 'MEMBER' },
  { projectId: 1, userId: 3, role: 'MEMBER' },
];

function setup() {
  // comment 7 was written by Sara (2) on task 10 and mentions Omar (3)
  const comments = new Map([[7, {
    id: 7, taskId: 10, authorId: 2, body: 'Ping @Omar', createdAt: '2026-12-05T09:00:00.000Z', updatedAt: null,
  }]]);
  const mentionsOf = new Map([[7, [3]]]);
  const published = [];

  const projectMemberRepository = {
    findByProjectId: (pid) => members.filter((m) => m.projectId === pid),
    findByProjectIdAndUserId: (pid, uid) => members.find((m) => m.projectId === pid && m.userId === uid) ?? null,
  };
  const deps = {
    taskRepository: { findById: (id) => (id === 10 ? { id: 10, projectId: 1, title: 'Prepare demo' } : null) },
    userRepository: { findById: (id) => users.find((u) => u.id === id) ?? null },
    projectMemberRepository,
    commentRepository: {
      findById: (id) => (comments.has(id) ? { ...comments.get(id) } : null),
      findMentionedUserIds: (id) => mentionsOf.get(id) ?? [],
      update: (id, { body, updatedAt }) => {
        comments.set(id, { ...comments.get(id), body, updatedAt });
        return { ...comments.get(id) };
      },
      replaceMentions: (id, userIds) => { mentionsOf.set(id, [...userIds]); },
      deleteWithMentions: (id) => { comments.delete(id); mentionsOf.delete(id); },
    },
    accessControlService: createAccessControlService({ projectMemberRepository }),
    eventPublisher: { publish: (event) => published.push(event) },
    runInTransaction: (work) => work(),
    clock: { now: () => NOW },
  };
  return { service: createCommentService(deps), comments, mentionsOf, published };
}

describe('US17 Edit and delete your own comment (unit)', () => {
  it('US17_editOwnComment_savesTrimmedTextAndEditTime', () => {
    const { service, comments } = setup();
    const edited = service.editComment(7, 2, '  Ping @Omar, slides are ready  ');

    assert.equal(edited.body, 'Ping @Omar, slides are ready');
    assert.equal(edited.updatedAt, NOW.toISOString());
    assert.equal(edited.authorName, 'Sara Member');
    assert.equal(comments.get(7).body, 'Ping @Omar, slides are ready');
  });

  it('US17_editSomeoneElsesComment_isForbidden_andNothingChanges', () => {
    const { service, comments } = setup();
    assert.throws(() => service.editComment(7, 1, 'Mona rewrites it'), ForbiddenError);
    assert.equal(comments.get(7).body, 'Ping @Omar');
  });

  it('US17_editByNonMember_isForbidden', () => {
    const { service } = setup();
    assert.throws(() => service.editComment(7, 5, 'hello'), ForbiddenError);
  });

  it('US17_editUnknownComment_isNotFound', () => {
    const { service } = setup();
    assert.throws(() => service.editComment(999, 2, 'hello'), NotFoundError);
  });

  it('US17_editToEmptyText_isRejected', () => {
    const { service, comments } = setup();
    assert.throws(() => service.editComment(7, 2, '   '), InvalidRequestError);
    assert.equal(comments.get(7).body, 'Ping @Omar');
  });

  it('US17_editToTooLongText_isRejected', () => {
    const { service } = setup();
    assert.throws(() => service.editComment(7, 2, 'a'.repeat(2001)), { status: 400, message: /2000/ });
  });

  it('US17_editAddingANewMention_notifiesOnlyTheNewlyMentionedPerson', () => {
    const { service, published, mentionsOf } = setup();
    const edited = service.editComment(7, 2, 'Ping @Omar and @Mona');

    assert.deepEqual(mentionsOf.get(7), [1, 3]);
    assert.deepEqual(published.map((e) => [e.type, e.mentionedUserId]), [[EventType.MENTION_CREATED, 1]]);
    assert.deepEqual(edited.mentions.map((m) => m.id), [1, 3]);
  });

  it('US17_editRemovingAMention_dropsItWithoutANotification', () => {
    const { service, published, mentionsOf } = setup();
    service.editComment(7, 2, 'Never mind, done');
    assert.deepEqual(mentionsOf.get(7), []);
    assert.equal(published.length, 0);
  });

  it('US17_deleteOwnComment_removesItAndItsMentions', () => {
    const { service, comments, mentionsOf } = setup();
    service.deleteComment(7, 2);
    assert.equal(comments.has(7), false);
    assert.equal(mentionsOf.has(7), false);
  });

  it('US17_deleteSomeoneElsesComment_isForbidden_evenForAManager', () => {
    const { service, comments } = setup();
    assert.throws(() => service.deleteComment(7, 1), { status: 403, message: /your own/i });
    assert.equal(comments.has(7), true);
  });

  it('US17_deleteUnknownComment_isNotFound', () => {
    const { service } = setup();
    assert.throws(() => service.deleteComment(999, 2), NotFoundError);
  });
});

describe('US17 @mention suggestions (unit)', () => {
  it('US17_mentionable_listsTheOtherProjectMembersWithTheirHandle', () => {
    const { service } = setup();
    assert.deepEqual(service.listMentionable(10, 2), [
      { id: 1, name: 'Mona Manager', handle: 'Mona' },
      { id: 3, name: 'Omar Member', handle: 'Omar' },
    ]);
  });

  it('US17_mentionable_forANonMember_isForbidden', () => {
    const { service } = setup();
    assert.throws(() => service.listMentionable(10, 5), ForbiddenError);
  });

  it('US17_mentionable_forAnUnknownTask_isNotFound', () => {
    const { service } = setup();
    assert.throws(() => service.listMentionable(999, 2), NotFoundError);
  });
});

describe('US17 Access Control Service: requireAuthor (unit)', () => {
  const access = createAccessControlService({ projectMemberRepository: { findByProjectIdAndUserId: () => null } });

  it('US17_requireAuthor_passesForTheAuthor', () => {
    assert.doesNotThrow(() => access.requireAuthor(2, { authorId: 2 }));
  });

  it('US17_requireAuthor_rejectsAnyoneElseWith403', () => {
    assert.throws(() => access.requireAuthor(1, { authorId: 2 }), ForbiddenError);
  });
});