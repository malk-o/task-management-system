'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');
const { createApp } = require('../../src/app');

/** US18 (Member D, with Member B): change a role and remove a member over HTTP. */
describe('US18 Member role API', () => {
  let c;
  let server;
  let baseUrl;
  let mona;
  let sara;
  let omar;
  let project;
  let task;

  beforeEach(async () => {
    c = buildTestContainer();
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const data = testData(c);
    mona = data.user('Mona');
    sara = data.user('Sara');
    omar = data.user('Omar');
    project = data.project();
    data.member(project, mona, 'MANAGER');
    data.member(project, sara, 'MEMBER');
    data.member(project, omar, 'MEMBER');
    task = data.task({ project, assignee: omar, title: 'Omar task' });
  });

  afterEach(() => new Promise((resolve) => server.close(resolve)));

  const call = (method, path, userId, body) => fetch(`${baseUrl}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-User-Id': String(userId) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const roleOf = async (userId) => {
    const details = await (await call('GET', `/projects/${project.id}`, mona.id)).json();
    return details.members.find((m) => m.userId === userId)?.role ?? null;
  };

  it('US18_PATCH_role_byTheManager_returns200_andTheRoleChanges', async () => {
    const response = await call('PATCH', `/projects/${project.id}/members/${sara.id}`, mona.id, { role: 'MANAGER' });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).role, 'MANAGER');
    assert.equal(await roleOf(sara.id), 'MANAGER');
  });

  it('US18_PATCH_demotingTheLastManager_returns400', async () => {
    const response = await call('PATCH', `/projects/${project.id}/members/${mona.id}`, mona.id, { role: 'MEMBER' });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /at least one manager/i);
  });

  it('US18_PATCH_unknownRole_returns400_andNonMemberTarget_returns404', async () => {
    assert.equal((await call('PATCH', `/projects/${project.id}/members/${sara.id}`, mona.id, { role: 'BOSS' })).status, 400);
    assert.equal((await call('PATCH', `/projects/${project.id}/members/999`, mona.id, { role: 'MEMBER' })).status, 404);
  });

  it('US18_DELETE_member_byTheManager_returns204_andUnassignsTheirTasks', async () => {
    const response = await call('DELETE', `/projects/${project.id}/members/${omar.id}`, mona.id);
    assert.equal(response.status, 204);
    assert.equal(await roleOf(omar.id), null);
    assert.equal(c.taskRepository.findById(task.id).assigneeId, null);
  });

  it('US18_aRemovedMember_losesAccessToTheProject', async () => {
    await call('DELETE', `/projects/${project.id}/members/${omar.id}`, mona.id);
    assert.equal((await call('GET', `/comments?taskId=${task.id}`, omar.id)).status, 403);
  });
});