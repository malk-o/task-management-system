'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createDatabase, createTransactionRunner } = require('../../src/db/database');
const { createCommentRepository } = require('../../src/repositories/commentRepository');

/** US17 (Member D): editing and deleting comments on a real in-memory SQLite database. */
describe('US17 CommentRepository edit and delete (integration)', () => {
  let db;
  let repo;
  let runInTransaction;
  let comment;

  beforeEach(() => {
    db = createDatabase(':memory:');
    runInTransaction = createTransactionRunner(db);
    repo = createCommentRepository(db);
    db.exec(`
      INSERT INTO users (id, name) VALUES (1, 'Mona Manager'), (2, 'Sara Member'), (3, 'Omar Member');
      INSERT INTO projects (id, name) VALUES (1, 'Demo');
      INSERT INTO tasks (id, title, project_id, created_at) VALUES (10, 'Prepare demo', 1, '2026-12-05T09:00:00.000Z');
    `);
    comment = runInTransaction(() => repo.saveWithMentions(
      { taskId: 10, authorId: 2, body: 'Ping @Omar', createdAt: '2026-12-05T09:00:00.000Z' }, [3],
    ));
  });

  it('US17_findById_returnsTheCommentWithNoEditTime', () => {
    const found = repo.findById(comment.id);
    assert.equal(found.body, 'Ping @Omar');
    assert.equal(found.authorId, 2);
    assert.equal(found.updatedAt, null);
    assert.equal(repo.findById(999), null);
  });

  it('US17_update_changesTheTextAndStoresTheEditTime', () => {
    const updated = repo.update(comment.id, { body: 'Ping @Mona', updatedAt: '2026-12-05T10:00:00.000Z' });
    assert.equal(updated.body, 'Ping @Mona');
    assert.equal(repo.findById(comment.id).updatedAt, '2026-12-05T10:00:00.000Z');
  });

  it('US17_replaceMentions_keepsOnlyTheNewList', () => {
    runInTransaction(() => repo.replaceMentions(comment.id, [1, 3]));
    assert.deepEqual(repo.findMentionedUserIds(comment.id).sort(), [1, 3]);
    runInTransaction(() => repo.replaceMentions(comment.id, []));
    assert.deepEqual(repo.findMentionedUserIds(comment.id), []);
  });

  it('US17_deleteWithMentions_removesTheCommentAndItsMentions', () => {
    runInTransaction(() => repo.deleteWithMentions(comment.id));
    assert.equal(repo.findById(comment.id), null);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mentions').get().n, 0);
    assert.deepEqual(repo.findByTask(10), []);
  });
});