'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');
const { createApp } = require('../../src/app');

/**
 * US18 (Member D): security hardening, checked over HTTP on the real app.
 *  1. every forbidden action returns 403 and changes nothing (a decision table: who x what)
 *  2. every protected route returns 401 without a signed-in user
 *  3. security headers on every response, and limits on the size of the input
 * Mona = manager, Sara = member, Nour = in no project.
 */
describe('US18 Security API', () => {
  let c;
  let server;
  let baseUrl;
  let mona;
  let sara;
  let nour;
  let project;
  let task;
  let saraComment;
  let rule;

  before(async () => {
    c = buildTestContainer();
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const data = testData(c);
    mona = data.user('Mona');
    sara = data.user('Sara');
    nour = data.user('Nour');
    project = data.project();
    data.member(project, mona, 'MANAGER');
    data.member(project, sara, 'MEMBER');
    task = data.task({ project, assignee: sara, title: 'Prepare demo' });
    saraComment = c.commentService.addComment(task.id, sara.id, 'Sara wrote this');
    rule = c.recurrenceService.createRule(mona.id, { templateTaskId: task.id, frequency: 'DAILY' });
  });

  after(() => new Promise((resolve) => server.close(resolve)));

  const call = (method, path, userId, body, headers = {}) => fetch(`${baseUrl}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(userId ? { 'X-User-Id': String(userId) } : {}), ...headers },
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });

  // Decision table: [who, method, path, body]. Every row must be refused with 403.
  const forbidden = () => [
    // a non-member sees and changes nothing in the project
    ['non-member', nour, 'GET', `/projects/${project.id}`],
    ['non-member', nour, 'GET', `/projects/${project.id}/tasks`],
    ['non-member', nour, 'GET', `/tasks/${task.id}`],
    ['non-member', nour, 'GET', `/tasks/${task.id}/status-log`],
    ['non-member', nour, 'PATCH', `/tasks/${task.id}/status`, { status: 'IN_PROGRESS' }],
    ['non-member', nour, 'GET', `/comments?taskId=${task.id}`],
    ['non-member', nour, 'GET', `/comments/mentionable?taskId=${task.id}`],
    ['non-member', nour, 'POST', '/comments', { taskId: task.id, body: 'let me in' }],
    ['non-member', nour, 'GET', `/reports/${project.id}`],
    // a member may not do what only a manager may do
    ['member', sara, 'POST', `/projects/${project.id}/members`, { userId: nour.id, role: 'MEMBER' }],
    ['member', sara, 'PATCH', `/projects/${project.id}/members/${sara.id}`, { role: 'MANAGER' }],
    ['member', sara, 'DELETE', `/projects/${project.id}/members/${mona.id}`],
    ['member', sara, 'POST', '/tasks', { projectId: project.id, title: 'Sneaky task' }],
    ['member', sara, 'PATCH', `/tasks/${task.id}/assignee`, { assigneeId: sara.id }],
    ['member', sara, 'GET', `/reports/${project.id}`],
    ['member', sara, 'GET', `/reports/${project.id}/export.csv`],
    ['member', sara, 'POST', '/recurrence-rules', { templateTaskId: task.id, frequency: 'DAILY' }],
    ['member', sara, 'PATCH', `/recurrence-rules/${rule.id}`, { frequency: 'DAILY' }],
    ['member', sara, 'POST', `/recurrence-rules/${rule.id}/pause`],
    ['member', sara, 'DELETE', `/recurrence-rules/${rule.id}`],
    // only the author may change a comment, even the manager may not
    ['not the author', mona, 'PATCH', `/comments/${saraComment.id}`, { body: 'Rewritten by Mona' }],
    ['not the author', mona, 'DELETE', `/comments/${saraComment.id}`],
  ];

  it('US18_everyForbiddenAction_returns403_withAJsonMessage', async () => {
    for (const [who, user, method, path, body] of forbidden()) {
      const response = await call(method, path, user.id, body);
      assert.equal(response.status, 403, `${who}: ${method} ${path} returned ${response.status}`);
      assert.ok((await response.json()).message, `${method} ${path} has no message`);
    }
  });

  it('US18_forbiddenActions_changeNothing', () => {
    assert.equal(c.projectMemberRepository.findByProjectIdAndUserId(project.id, sara.id).role, 'MEMBER');
    assert.equal(c.projectMemberRepository.findByProjectIdAndUserId(project.id, mona.id).role, 'MANAGER');
    assert.equal(c.projectMemberRepository.findByProjectIdAndUserId(project.id, nour.id), null);
    assert.equal(c.commentRepository.findById(saraComment.id).body, 'Sara wrote this');
    assert.equal(c.taskRepository.findById(task.id).status, 'TODO');
    assert.equal(c.taskRepository.findByProjectId(project.id).length, 1);
  });

  it('US18_everyProtectedRoute_returns401_withoutASignedInUser', async () => {
    for (const [, , method, path, body] of forbidden()) {
      const response = await call(method, path, null, body);
      assert.equal(response.status, 401, `${method} ${path} returned ${response.status}`);
    }
  });

  it('US18_responses_carryTheSecurityHeaders_andHideTheServer', async () => {
    const response = await call('GET', `/comments?taskId=${task.id}`, sara.id);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-powered-by'), null);
  });

  it('US18_errorResponses_alsoCarryTheSecurityHeaders', async () => {
    const response = await call('GET', '/no-such-route', sara.id);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  });

  it('US18_aTooLargeBody_returns413_withAJsonMessage', async () => {
    const response = await call('POST', '/comments', sara.id, { taskId: task.id, body: 'a'.repeat(200 * 1024) });
    assert.equal(response.status, 413);
    assert.match((await response.json()).message, /too large/i);
  });

  it('US18_aTooLongProjectName_returns400', async () => {
    const response = await call('POST', '/projects', mona.id, { name: 'p'.repeat(101) });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /name can be at most 100/);
  });

  it('US18_aTooLongTaskTitle_returns400', async () => {
    const response = await call('POST', '/tasks', mona.id, { projectId: project.id, title: 't'.repeat(201) });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /title can be at most 200/);
  });

  it('US18_invalidJson_returns400', async () => {
    const response = await call('POST', '/comments', sara.id, '{"taskId": 1, "body": ');
    assert.equal(response.status, 400);
  });
});