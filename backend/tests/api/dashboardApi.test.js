'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');
const { createApp } = require('../../src/app');

/** US15: GET /api/dashboard. The real Express app on a random port, real SQLite. The test clock says 2026-11-10 10:00 UTC. */
describe('Dashboard API', () => {
  let server;
  let baseUrl;
  let c;
  let data;
  let sara;
  let omar;
  let project;

  beforeEach(async () => {
    c = buildTestContainer();
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    data = testData(c);
    sara = data.user('Sara');
    omar = data.user('Omar');
    project = data.project('GIU Demo Project');
    data.member(project, sara, 'MEMBER');
    data.member(project, omar, 'MEMBER');
    data.task({ project, assignee: sara, title: 'Overdue job', dueDate: data.inHours(-48), status: 'IN_PROGRESS' });
    data.task({ project, assignee: sara, title: 'Soon job', dueDate: data.inHours(20) });
    data.task({ project, assignee: sara, title: 'Later job', dueDate: data.inHours(24 * 10) });
    data.task({ project, assignee: sara, title: 'Finished job', dueDate: data.inHours(-72), status: 'DONE' });
    data.task({ project, assignee: omar, title: 'Omar only', dueDate: data.inHours(-10) });
  });

  afterEach(() => new Promise((resolve) => server.close(resolve)));

  const call = (userId) =>
    fetch(`${baseUrl}/api/dashboard`, { headers: userId ? { 'X-User-Id': String(userId) } : {} });

  it('US15_GET_dashboard_showsMyOpenOverdueAndDueSoonTasks', async () => {
    const response = await call(sara.id);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body.myTasks.map((t) => t.title), ['Overdue job', 'Soon job', 'Later job']);
    assert.deepEqual(body.overdue.map((t) => t.title), ['Overdue job']);
    assert.deepEqual(body.dueSoon.map((t) => t.title), ['Soon job']);
    assert.deepEqual(body.counts, { open: 3, overdue: 1, dueSoon: 1, done: 1 });
    assert.deepEqual(body.done.map((t) => t.title), ['Finished job']);
    assert.equal(body.myTasks[0].projectName, 'GIU Demo Project');
  });

  it('US15_GET_dashboard_neverShowsAnotherUsersTasks', async () => {
    const body = await (await call(omar.id)).json();

    assert.deepEqual(body.myTasks.map((t) => t.title), ['Omar only']);
  });

  it('US15_GET_dashboard_forAUserWithNoTasks_isAnEmptyDashboard', async () => {
    const newcomer = data.user('Newcomer');

    const body = await (await call(newcomer.id)).json();

    assert.deepEqual(body.counts, { open: 0, overdue: 0, dueSoon: 0, done: 0 });
    assert.deepEqual(body.myTasks, []);
  });

  it('US15_GET_dashboard_leavesOutTasksOfProjectsTheUserIsNoLongerIn', async () => {
    const gone = data.project('Left project');
    data.task({ project: gone, assignee: sara, title: 'Task of a project Sara is not in', dueDate: data.inHours(-5) });

    const body = await (await call(sara.id)).json();

    assert.ok(!body.myTasks.some((t) => t.title.startsWith('Task of a project')));
  });

  it('US15_GET_dashboard_withoutBeingSignedIn_returns401', async () => {
    assert.equal((await call(null)).status, 401);
  });
});