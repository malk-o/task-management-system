'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');
const { createApp } = require('../../src/app');

/** US17 (Member D): edit, delete and @mention suggestions over HTTP, on the real app and database. */
describe('US17 Comment edit, delete and mention suggestions API', () => {
  let server;
  let baseUrl;
  let mona;
  let sara;
  let nour;
  let task;

  beforeEach(async () => {
    const c = buildTestContainer();
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const data = testData(c);
    mona = data.user('Mona');
    sara = data.user('Sara');
    nour = data.user('Nour'); // in no project
    const project = data.project();
    data.member(project, mona, 'MANAGER');
    data.member(project, sara, 'MEMBER');
    task = data.task({ project, assignee: sara, title: 'Prepare demo' });
  });

  afterEach(() => new Promise((resolve) => server.close(resolve)));

  const call = (path, userId, options = {}) => fetch(`${baseUrl}/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(userId ? { 'X-User-Id': String(userId) } : {}) },
  });
  const post = async (userId, body) => (await call('/comments', userId, {
    method: 'POST', body: JSON.stringify({ taskId: task.id, body }),
  })).json();
  const edit = (id, userId, body) => call(`/comments/${id}`, userId, { method: 'PATCH', body: JSON.stringify({ body }) });
  const remove = (id, userId) => call(`/comments/${id}`, userId, { method: 'DELETE' });

  it('US17_PATCH_ownComment_returns200_withTheNewTextAndEditTime', async () => {
    const comment = await post(sara.id, 'Draft');
    const response = await edit(comment.id, sara.id, 'Final text');
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.body, 'Final text');
    assert.ok(body.updatedAt);
  });

  it('US17_PATCH_someoneElsesComment_returns403', async () => {
    const comment = await post(sara.id, 'Mine');
    const response = await edit(comment.id, mona.id, 'Not yours');
    assert.equal(response.status, 403);
    assert.match((await response.json()).message, /your own/i);
  });

  it('US17_PATCH_emptyText_returns400', async () => {
    const comment = await post(sara.id, 'Mine');
    assert.equal((await edit(comment.id, sara.id, '  ')).status, 400);
  });

  it('US17_PATCH_unknownComment_returns404_andBadIdReturns400', async () => {
    assert.equal((await edit(999, sara.id, 'x')).status, 404);
    assert.equal((await edit('abc', sara.id, 'x')).status, 400);
  });

  it('US17_PATCH_addingAMention_notifiesTheNewPersonOnce', async () => {
    const comment = await post(sara.id, 'Draft');
    await edit(comment.id, sara.id, 'Draft for @Mona');
    await edit(comment.id, sara.id, 'Final for @Mona');

    const notifications = await (await call('/notifications', mona.id)).json();
    assert.equal(notifications.filter((n) => n.type === 'MENTION').length, 1);
  });

  it('US17_DELETE_ownComment_returns204_andItIsGone', async () => {
    const comment = await post(sara.id, 'Oops');
    assert.equal((await remove(comment.id, sara.id)).status, 204);

    const list = await (await call(`/comments?taskId=${task.id}`, sara.id)).json();
    assert.deepEqual(list, []);
  });

  it('US17_DELETE_someoneElsesComment_returns403_evenForTheManager', async () => {
    const comment = await post(sara.id, 'Keep me');
    assert.equal((await remove(comment.id, mona.id)).status, 403);
    assert.equal((await remove(comment.id, nour.id)).status, 403);
  });

  it('US17_GET_mentionable_listsTheOtherMembers_andRejectsNonMembers', async () => {
    const response = await call(`/comments/mentionable?taskId=${task.id}`, sara.id);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [{ id: mona.id, name: 'Mona', handle: 'Mona' }]);

    assert.equal((await call(`/comments/mentionable?taskId=${task.id}`, nour.id)).status, 403);
  });
});