'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');
const { createApp } = require('../../src/app');

/** US15: the task board. GET /api/tasks?projectId=... feeds the columns, PATCH .../status moves a card. */
describe('Board API', () => {
  let server;
  let baseUrl;
  let c;
  let sara;
  let nour;
  let demo;
  let other;

  beforeEach(async () => {
    c = buildTestContainer();
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const data = testData(c);
    sara = data.user('Sara');
    nour = data.user('Nour');
    demo = data.project('Demo');
    other = data.project('Other');
    data.member(demo, sara, 'MEMBER');
    data.member(other, nour, 'MEMBER');
    data.task({ project: demo, assignee: sara, title: 'Demo todo' });
    data.task({ project: demo, assignee: sara, title: 'Demo review', status: 'IN_REVIEW' });
    data.task({ project: other, assignee: nour, title: 'Secret task of another project' });
  });

  afterEach(() => new Promise((resolve) => server.close(resolve)));

  const call = (path, userId, options = {}) =>
    fetch(`${baseUrl}/api${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(userId ? { 'X-User-Id': String(userId) } : {}) },
    });

  it('US15_GET_tasks_withAProject_returnsThatProjectsTasksWithTheirAllowedMoves', async () => {
    const response = await call(`/tasks?projectId=${demo.id}`, sara.id);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body.map((t) => t.title), ['Demo todo', 'Demo review']);
    assert.deepEqual(body[0].allowedTransitions, ['IN_PROGRESS']);
    assert.deepEqual(body[1].allowedTransitions, ['DONE', 'IN_PROGRESS']);
  });

  it('US15_GET_tasks_forAProjectTheUserIsNotIn_returns403', async () => {
    const response = await call(`/tasks?projectId=${other.id}`, sara.id);

    assert.equal(response.status, 403);
  });

  it('US15_GET_tasks_withAnInvalidProjectId_returns400', async () => {
    assert.equal((await call('/tasks?projectId=abc', sara.id)).status, 400);
    assert.equal((await call('/tasks?projectId=0', sara.id)).status, 400);
    assert.equal((await call('/tasks?projectId=1&projectId=2', sara.id)).status, 400);
  });

  it('US15_GET_tasks_withoutAProject_neverShowsTasksOfOtherProjects', async () => {
    const body = await (await call('/tasks', sara.id)).json();

    assert.deepEqual(body.map((t) => t.title), ['Demo todo', 'Demo review']);
  });

  it('US15_GET_tasks_forAUserInNoProject_returnsAnEmptyList', async () => {
    const data = testData(c);
    const lonely = data.user('Lonely');

    const body = await (await call('/tasks', lonely.id)).json();

    assert.deepEqual(body, []);
  });

  it('US15_movingACardFromTheBoard_followsTheAllowedTransitions', async () => {
    const [todo] = await (await call(`/tasks?projectId=${demo.id}`, sara.id)).json();

    const skipped = await call(`/tasks/${todo.id}/status`, sara.id, { method: 'PATCH', body: JSON.stringify({ status: 'DONE' }) });
    const moved = await call(`/tasks/${todo.id}/status`, sara.id, { method: 'PATCH', body: JSON.stringify({ status: 'IN_PROGRESS' }) });

    assert.equal(skipped.status, 400);
    assert.equal(moved.status, 200);
    assert.equal((await moved.json()).status, 'IN_PROGRESS');
  });

  it('US15_movingACardOfAnotherProject_returns403', async () => {
    const secret = c.taskRepository.findByProjectId(other.id)[0];

    const response = await call(`/tasks/${secret.id}/status`, sara.id, { method: 'PATCH', body: JSON.stringify({ status: 'IN_PROGRESS' }) });

    assert.equal(response.status, 403);
  });
});