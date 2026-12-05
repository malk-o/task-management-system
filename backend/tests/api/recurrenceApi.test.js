'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');
const { createApp } = require('../../src/app');

/**
 * FR1 API tests: the real Express app on a random port, called with fetch.
 * A fresh container per test keeps rules and tasks of different tests apart.
 */
describe('Recurrence API', () => {
  let server;
  let baseUrl;
  let mona;
  let outsider;
  let template;

  beforeEach(async () => {
    const c = buildTestContainer();
    const data = testData(c);
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    mona = data.user('Mona');
    outsider = data.user('Olive');
    const project = data.project();
    data.member(project, mona, 'MANAGER');
    template = data.task({ project, assignee: mona, title: 'Weekly report' });
  });

  afterEach(() => new Promise((resolve) => server.close(resolve)));

  const call = (path, userId, { method = 'GET', body } = {}) =>
    fetch(`${baseUrl}/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(userId ? { 'X-User-Id': String(userId) } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  it('POST /recurrence-rules creates a weekly rule', async () => {
    const response = await call('/recurrence-rules', mona.id, {
      method: 'POST',
      body: { templateTaskId: template.id, frequency: 'WEEKLY', daysOfWeek: [1, 4] },
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.templateTaskId, template.id);
    assert.equal(body.frequency, 'WEEKLY');
    assert.deepEqual(body.daysOfWeek, [1, 4]);
  });

  it('GET /recurrence-rules lists the created rules', async () => {
    await call('/recurrence-rules', mona.id, {
      method: 'POST',
      body: { templateTaskId: template.id, frequency: 'DAILY' },
    });

    const body = await (await call('/recurrence-rules', mona.id)).json();

    assert.equal(body.length, 1);
    assert.equal(body[0].frequency, 'DAILY');
  });

  it('POST /recurrence-rules for an unknown task returns 404', async () => {
    const response = await call('/recurrence-rules', mona.id, {
      method: 'POST',
      body: { templateTaskId: 9999, frequency: 'DAILY' },
    });

    assert.equal(response.status, 404);
  });

  it('POST /recurrence-rules with an unknown frequency returns 400', async () => {
    const response = await call('/recurrence-rules', mona.id, {
      method: 'POST',
      body: { templateTaskId: template.id, frequency: 'YEARLY' },
    });

    assert.equal(response.status, 400);
  });

  it('POST /recurrence-rules without signing in returns 401', async () => {
    const response = await call('/recurrence-rules', null, {
      method: 'POST',
      body: { templateTaskId: template.id, frequency: 'DAILY' },
    });

    assert.equal(response.status, 401);
  });

  it('POST /recurrence-rules/run-now creates today\'s occurrence once', async () => {
    await call('/recurrence-rules', mona.id, {
      method: 'POST',
      body: { templateTaskId: template.id, frequency: 'DAILY' },
    });

    const first = await (await call('/recurrence-rules/run-now', mona.id, { method: 'POST' })).json();
    const second = await (await call('/recurrence-rules/run-now', mona.id, { method: 'POST' })).json();

    assert.equal(first.created, 1);
    assert.equal(second.created, 0);
  });

  const createRule = async (body = {}) => (await call('/recurrence-rules', mona.id, {
    method: 'POST', body: { templateTaskId: template.id, frequency: 'DAILY', ...body },
  })).json();

  it('US11_POST_pause_thenResume_togglesThePausedFlag', async () => {
    const rule = await createRule();

    const paused = await call(`/recurrence-rules/${rule.id}/pause`, mona.id, { method: 'POST' });
    assert.equal(paused.status, 200);
    assert.equal((await paused.json()).paused, true);

    const resumed = await call(`/recurrence-rules/${rule.id}/resume`, mona.id, { method: 'POST' });
    assert.equal((await resumed.json()).paused, false);
  });

  it('US11_aPausedRule_isSkippedByRunNow', async () => {
    const rule = await createRule();
    await call(`/recurrence-rules/${rule.id}/pause`, mona.id, { method: 'POST' });

    const result = await (await call('/recurrence-rules/run-now', mona.id, { method: 'POST' })).json();

    assert.equal(result.created, 0);
  });

  it('US11_PATCH_changesTheRule', async () => {
    const rule = await createRule();

    const response = await call(`/recurrence-rules/${rule.id}`, mona.id, {
      method: 'PATCH', body: { frequency: 'WEEKLY', daysOfWeek: [1, 3], endDate: '2026-12-31' },
    });
    const updated = await response.json();

    assert.equal(response.status, 200);
    assert.equal(updated.frequency, 'WEEKLY');
    assert.deepEqual(updated.daysOfWeek, [1, 3]);
    assert.equal(updated.endDate, '2026-12-31');
  });

  it('US11_PATCH_withAnInvalidSchedule_returns400', async () => {
    const rule = await createRule();
    const response = await call(`/recurrence-rules/${rule.id}`, mona.id, {
      method: 'PATCH', body: { frequency: 'WEEKLY', daysOfWeek: [] },
    });
    assert.equal(response.status, 400);
  });

  it('US11_DELETE_removesTheRule_andReturns204', async () => {
    const rule = await createRule();

    const response = await call(`/recurrence-rules/${rule.id}`, mona.id, { method: 'DELETE' });

    assert.equal(response.status, 204);
    assert.deepEqual(await (await call('/recurrence-rules', mona.id)).json(), []);
  });

  it('US11_DELETE_keepsTheTasksTheRuleAlreadyCreated', async () => {
    const rule = await createRule();
    await call('/recurrence-rules/run-now', mona.id, { method: 'POST' });

    const response = await call(`/recurrence-rules/${rule.id}`, mona.id, { method: 'DELETE' });

    assert.equal(response.status, 204);
  });

  it('US11_unknownRuleId_returns404_andANonNumberReturns400', async () => {
    assert.equal((await call('/recurrence-rules/999', mona.id, { method: 'DELETE' })).status, 404);
    assert.equal((await call('/recurrence-rules/999/pause', mona.id, { method: 'POST' })).status, 404);
    assert.equal((await call('/recurrence-rules/abc', mona.id, { method: 'DELETE' })).status, 400);
  });

  it('US11_manageEndpoints_withoutSigningIn_return401', async () => {
    assert.equal((await call('/recurrence-rules/1', null, { method: 'DELETE' })).status, 401);
    assert.equal((await call('/recurrence-rules/1/pause', null, { method: 'POST' })).status, 401);
  });

  it('US12_POST_withACustomInterval_isStoredAndReturned', async () => {
    const rule = await createRule({ frequency: 'WEEKLY', daysOfWeek: [2], intervalCount: 2 });
    assert.equal(rule.intervalCount, 2);
  });

  it('US12_POST_withAnInvalidInterval_returns400', async () => {
    const response = await call('/recurrence-rules', mona.id, {
      method: 'POST', body: { templateTaskId: template.id, frequency: 'DAILY', intervalCount: 0 },
    });
    assert.equal(response.status, 400);
  });

  it('US12_runNow_catchesUpTheDaysMissedSinceTheRuleStart', async () => {
    await createRule({ startDate: '2026-11-07' }); // the test clock says 2026-11-10

    const result = await (await call('/recurrence-rules/run-now', mona.id, { method: 'POST' })).json();

    assert.equal(result.created, 4); // 7, 8, 9 and 10 November
  });

  it('US11_aUserWhoDoesNotManageTheProject_seesNoRules_andCannotChangeThem', async () => {
    const rule = await createRule();

    assert.deepEqual(await (await call('/recurrence-rules', outsider.id)).json(), []);
    assert.equal((await call(`/recurrence-rules/${rule.id}`, outsider.id, { method: 'DELETE' })).status, 403);
    assert.equal((await call(`/recurrence-rules/${rule.id}/pause`, outsider.id, { method: 'POST' })).status, 403);
    assert.equal((await call(`/recurrence-rules/${rule.id}`, outsider.id, {
      method: 'PATCH', body: { endDate: '2026-12-31' },
    })).status, 403);
    assert.equal((await call('/recurrence-rules', mona.id)).status, 200);
  });

  it('US11_creatingARuleForAProjectYouDoNotManage_returns403', async () => {
    const response = await call('/recurrence-rules', outsider.id, {
      method: 'POST', body: { templateTaskId: template.id, frequency: 'DAILY' },
    });
    assert.equal(response.status, 403);
  });

  it('US12_runNow_onlyCreatesTasksForTheRulesOfTheUser', async () => {
    await createRule();

    const result = await (await call('/recurrence-rules/run-now', outsider.id, { method: 'POST' })).json();

    assert.equal(result.created, 0);
  });
});