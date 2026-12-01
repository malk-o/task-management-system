'use strict';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');
const { createApp } = require('../../src/app');
const events = require('../../src/events/events');

/**
 * US9: As a user, I want to control my notifications (mark all as read, delete, mute types)
 * so that I only see what matters to me.
 */
describe('US9 Notification controls API', () => {
  let server;
  let baseUrl;
  let c;
  let data;
  let sara;
  let omar;
  let task;

  before(async () => {
    c = buildTestContainer();
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    data = testData(c);
  });

  after(() => new Promise((resolve) => server.close(resolve)));

  beforeEach(() => {
    c.db.exec('DELETE FROM notification_preferences; DELETE FROM notifications; DELETE FROM tasks; DELETE FROM project_members; DELETE FROM projects; DELETE FROM users;');
    sara = data.user('Sara');
    omar = data.user('Omar');
    task = data.task({ project: data.project(), assignee: sara, title: 'Prepare demo' });
  });

  const call = (method, path, userId, body) => fetch(`${baseUrl}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(userId ? { 'X-User-Id': String(userId) } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const list = async (userId) => (await call('GET', '/notifications', userId)).json();

  it('US9_markAllAsRead_marksTheUsersUnreadOnes_andLeavesOthersAlone', async () => {
    c.eventPublisher.publish(events.taskAssigned(task.id, sara.id, omar.id));
    c.eventPublisher.publish(events.taskDueSoon(task.id));
    c.eventPublisher.publish(events.mentionCreated(task.id, omar.id, sara.id));

    const response = await call('POST', '/notifications/read-all', sara.id);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { updated: 2 });
    assert.ok((await list(sara.id)).every((n) => n.read));
    assert.equal((await list(omar.id))[0].read, false);
  });

  it('US9_markAllAsRead_withNothingUnread_updatesZero', async () => {
    assert.deepEqual(await (await call('POST', '/notifications/read-all', sara.id)).json(), { updated: 0 });
  });

  it('US9_deleteNotification_removesItFromTheList', async () => {
    c.eventPublisher.publish(events.taskAssigned(task.id, sara.id, omar.id));
    const [notification] = await list(sara.id);

    const response = await call('DELETE', `/notifications/${notification.id}`, sara.id);

    assert.equal(response.status, 204);
    assert.deepEqual(await list(sara.id), []);
  });

  it('US9_deleteNotification_ofAnotherUser_returns404_andKeepsIt', async () => {
    c.eventPublisher.publish(events.taskAssigned(task.id, sara.id, omar.id));
    const [notification] = await list(sara.id);

    const response = await call('DELETE', `/notifications/${notification.id}`, omar.id);

    assert.equal(response.status, 404);
    assert.equal((await list(sara.id)).length, 1);
  });

  it('US9_deleteNotification_withANonNumericId_returns400', async () => {
    assert.equal((await call('DELETE', '/notifications/abc', sara.id)).status, 400);
  });

  it('US9_clearRead_deletesOnlyTheReadNotifications', async () => {
    c.eventPublisher.publish(events.taskAssigned(task.id, sara.id, omar.id));
    c.eventPublisher.publish(events.taskDueSoon(task.id));
    const all = await list(sara.id);
    await call('PATCH', `/notifications/${all[0].id}/read`, sara.id);

    const response = await call('POST', '/notifications/clear-read', sara.id);

    assert.deepEqual(await response.json(), { deleted: 1 });
    const left = await list(sara.id);
    assert.equal(left.length, 1);
    assert.equal(left[0].read, false);
  });

  it('US9_preferences_startWithNothingMuted_andListAllTypes', async () => {
    const body = await (await call('GET', '/notifications/preferences', sara.id)).json();

    assert.deepEqual(body.muted, []);
    assert.deepEqual([...body.types].sort(), ['DUE_SOON', 'MENTION', 'STATUS_CHANGED', 'TASK_ASSIGNED']);
  });

  it('US9_muteAType_stopsNewNotificationsOfThatType_butNotOtherTypes', async () => {
    await call('PUT', '/notifications/preferences', sara.id, { muted: ['TASK_ASSIGNED'] });

    c.eventPublisher.publish(events.taskAssigned(task.id, sara.id, omar.id));
    c.eventPublisher.publish(events.taskDueSoon(task.id));

    const types = (await list(sara.id)).map((n) => n.type);
    assert.deepEqual(types, ['DUE_SOON']);
  });

  it('US9_mutingIsPerUser', async () => {
    await call('PUT', '/notifications/preferences', omar.id, { muted: ['MENTION'] });

    c.eventPublisher.publish(events.mentionCreated(task.id, sara.id, omar.id));

    assert.equal((await list(sara.id)).length, 1);
  });

  it('US9_unmute_resumesNotifications', async () => {
    await call('PUT', '/notifications/preferences', sara.id, { muted: ['TASK_ASSIGNED'] });
    await call('PUT', '/notifications/preferences', sara.id, { muted: [] });

    c.eventPublisher.publish(events.taskAssigned(task.id, sara.id, omar.id));

    assert.equal((await list(sara.id)).length, 1);
  });

  it('US9_preferences_replaceTheWholeList_andIgnoreDuplicates', async () => {
    await call('PUT', '/notifications/preferences', sara.id, { muted: ['MENTION', 'MENTION', 'DUE_SOON'] });
    const body = await (await call('PUT', '/notifications/preferences', sara.id, { muted: ['STATUS_CHANGED'] })).json();

    assert.deepEqual(body.muted, ['STATUS_CHANGED']);
  });

  it('US9_preferences_withAnUnknownTypeOrNoList_returns400', async () => {
    assert.equal((await call('PUT', '/notifications/preferences', sara.id, { muted: ['NOT_A_TYPE'] })).status, 400);
    assert.equal((await call('PUT', '/notifications/preferences', sara.id, { muted: 'MENTION' })).status, 400);
    assert.equal((await call('PUT', '/notifications/preferences', sara.id, {})).status, 400);
  });

  it('US9_controls_needSignIn', async () => {
    assert.equal((await call('POST', '/notifications/read-all', null)).status, 401);
    assert.equal((await call('GET', '/notifications/preferences', null)).status, 401);
    assert.equal((await call('DELETE', '/notifications/1', null)).status, 401);
  });
});
