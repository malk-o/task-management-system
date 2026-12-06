'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');
const { createApp } = require('../../src/app');

/** US13 and US14 (Member B): edit and delete tasks, rename and archive projects, search, filter and sort. */
describe('US13 and US14 Task and project management API', () => {
  let server;
  let baseUrl;
  let c;
  let mona;
  let sara;
  let omar;
  let project;

  beforeEach(async () => {
    c = buildTestContainer();
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const data = testData(c);
    mona = data.user('Mona');
    sara = data.user('Sara');
    omar = data.user('Omar');
    project = await (await call('/projects', mona.id, 'POST', { name: 'Website' })).json();
    await call(`/projects/${project.id}/members`, mona.id, 'POST', { userId: sara.id });
  });

  afterEach(() => new Promise((resolve) => server.close(resolve)));

  const call = (path, userId, method = 'GET', body = undefined) =>
    fetch(`${baseUrl}/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(userId ? { 'X-User-Id': String(userId) } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const makeTask = async (fields) => (await call('/tasks', mona.id, 'POST', { projectId: project.id, ...fields })).json();
  const titles = async (query = '') => (await (await call(`/projects/${project.id}/tasks${query}`, sara.id)).json()).map((t) => t.title);

  it('US13_PATCH_task_byTheManager_returns200_withTheNewValues', async () => {
    const task = await makeTask({ title: 'Old' });
    const response = await call(`/tasks/${task.id}`, mona.id, 'PATCH', { title: 'New', priority: 'HIGH' });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.title, 'New');
    assert.equal(body.priority, 'HIGH');
    assert.equal(body.status, 'TODO');
  });

  it('US13_PATCH_task_byAMember_returns403_andChangesNothing', async () => {
    const task = await makeTask({ title: 'Old' });
    const response = await call(`/tasks/${task.id}`, sara.id, 'PATCH', { title: 'Hack' });
    assert.equal(response.status, 403);
    assert.deepEqual(await titles(), ['Old']);
  });

  it('US13_PATCH_task_withAnEmptyTitle_returns400', async () => {
    const task = await makeTask({ title: 'Old' });
    assert.equal((await call(`/tasks/${task.id}`, mona.id, 'PATCH', { title: ' ' })).status, 400);
  });

  it('US13_PATCH_task_unknownIdReturns404_andBadIdReturns400', async () => {
    assert.equal((await call('/tasks/9999', mona.id, 'PATCH', { title: 'X' })).status, 404);
    assert.equal((await call('/tasks/abc', mona.id, 'PATCH', { title: 'X' })).status, 400);
  });

  it('US13_PATCH_task_assigningAMember_notifiesThem', async () => {
    const task = await makeTask({ title: 'Old' });
    await call(`/tasks/${task.id}`, mona.id, 'PATCH', { assigneeId: sara.id });
    const notes = await (await call('/notifications', sara.id)).json();
    assert.equal(notes.length, 1);
  });

  it('US13_DELETE_task_byTheManager_returns204_andItIsGoneFromTheList', async () => {
    const task = await makeTask({ title: 'Doomed' });
    await makeTask({ title: 'Stays' });
    const response = await call(`/tasks/${task.id}`, mona.id, 'DELETE');
    assert.equal(response.status, 204);
    assert.deepEqual(await titles(), ['Stays']);
  });

  it('US13_DELETE_task_byAMember_returns403_andTheTaskStays', async () => {
    const task = await makeTask({ title: 'Safe' });
    assert.equal((await call(`/tasks/${task.id}`, sara.id, 'DELETE')).status, 403);
    assert.deepEqual(await titles(), ['Safe']);
  });

  it('US13_DELETE_task_twice_returns404_theSecondTime', async () => {
    const task = await makeTask({ title: 'Once' });
    await call(`/tasks/${task.id}`, mona.id, 'DELETE');
    assert.equal((await call(`/tasks/${task.id}`, mona.id, 'DELETE')).status, 404);
  });

  it('US13_PATCH_project_rename_returns200', async () => {
    const response = await call(`/projects/${project.id}`, mona.id, 'PATCH', { name: 'Redesign' });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).name, 'Redesign');
  });

  it('US13_PATCH_project_emptyName_returns400_andMemberReturns403', async () => {
    assert.equal((await call(`/projects/${project.id}`, mona.id, 'PATCH', { name: '' })).status, 400);
    assert.equal((await call(`/projects/${project.id}`, sara.id, 'PATCH', { name: 'X' })).status, 403);
  });

  it('US13_PATCH_project_withNothingToChange_returns400', async () => {
    assert.equal((await call(`/projects/${project.id}`, mona.id, 'PATCH', {})).status, 400);
  });

  it('US13_PATCH_project_archive_blocksNewTasks_andUnarchiveAllowsThem', async () => {
    const archived = await (await call(`/projects/${project.id}`, mona.id, 'PATCH', { archived: true })).json();
    assert.equal(archived.archived, true);
    const blocked = await call('/tasks', mona.id, 'POST', { projectId: project.id, title: 'Late' });
    assert.equal(blocked.status, 400);
    await call(`/projects/${project.id}`, mona.id, 'PATCH', { archived: false });
    const allowed = await call('/tasks', mona.id, 'POST', { projectId: project.id, title: 'Now ok' });
    assert.equal(allowed.status, 201);
  });

  it('US14_GET_tasks_withQ_searchesTheTitle', async () => {
    await makeTask({ title: 'Write report' });
    await makeTask({ title: 'Fix bug' });
    assert.deepEqual(await titles('?q=REPORT'), ['Write report']);
  });

  it('US14_GET_tasks_withStatusAndAssignee_combineFilters', async () => {
    await makeTask({ title: 'A', assigneeId: sara.id });
    await makeTask({ title: 'B' });
    assert.deepEqual(await titles(`?status=TODO&assigneeId=${sara.id}`), ['A']);
  });

  it('US14_GET_tasks_sortByTitleDescending_reversesTheOrder', async () => {
    await makeTask({ title: 'Apple' });
    await makeTask({ title: 'Cherry' });
    await makeTask({ title: 'Banana' });
    assert.deepEqual(await titles('?sort=title&order=desc'), ['Cherry', 'Banana', 'Apple']);
  });

  it('US14_GET_tasks_withAnInvalidFilterOrSort_returns400', async () => {
    assert.equal((await call(`/projects/${project.id}/tasks?status=NOPE`, sara.id)).status, 400);
    assert.equal((await call(`/projects/${project.id}/tasks?sort=colour`, sara.id)).status, 400);
    assert.equal((await call(`/projects/${project.id}/tasks?assigneeId=abc`, sara.id)).status, 400);
  });

  it('US14_GET_tasks_byANonMember_returns403', async () => {
    assert.equal((await call(`/projects/${project.id}/tasks?q=x`, omar.id)).status, 403);
  });
});