'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');
const { createApp } = require('../../src/app');

/** US16: report date range and CSV export over HTTP. The real Express app on a random port, real SQLite. */
describe('Report filters and CSV export API', () => {
  let server;
  let baseUrl;
  let c;
  let mona;
  let sara;
  let project;

  beforeEach(async () => {
    c = buildTestContainer(); // the test clock says 2026-11-10
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const data = testData(c);
    mona = data.user('Mona');
    sara = data.user('Sara');
    project = data.project();
    data.member(project, mona, 'MANAGER');
    data.member(project, sara, 'MEMBER');
    data.task({ project, assignee: sara, title: 'October job', dueDate: '2026-10-20T10:00:00.000Z', status: 'DONE' });
    data.task({ project, assignee: sara, title: 'November job', dueDate: '2026-11-05T10:00:00.000Z' });
    data.task({ project, assignee: mona, title: 'Plan, then "build"', dueDate: '2026-11-25T10:00:00.000Z' });
  });

  afterEach(() => new Promise((resolve) => server.close(resolve)));

  const call = (path, userId) =>
    fetch(`${baseUrl}/api${path}`, { headers: userId ? { 'X-User-Id': String(userId) } : {} });

  it('US16_GET_report_withARange_onlyCountsTasksDueInsideIt', async () => {
    const response = await call(`/reports/${project.id}?from=2026-11-01&to=2026-11-30`, mona.id);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.totalTasks, 2);
    assert.equal(body.completionRate, 0);
    assert.deepEqual(body.range, { from: '2026-11-01', to: '2026-11-30' });
    assert.deepEqual(body.overdueTasks.map((t) => t.title), ['November job']);
  });

  it('US16_GET_report_withoutARange_countsEverything', async () => {
    const body = await (await call(`/reports/${project.id}`, mona.id)).json();

    assert.equal(body.totalTasks, 3);
    assert.deepEqual(body.range, { from: null, to: null });
  });

  it('US16_GET_report_withAnInvalidDate_returns400', async () => {
    const response = await call(`/reports/${project.id}?from=2026-99-99`, mona.id);

    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /real date/i);
  });

  it('US16_GET_report_withAStartAfterTheEnd_returns400', async () => {
    const response = await call(`/reports/${project.id}?from=2026-12-01&to=2026-11-01`, mona.id);

    assert.equal(response.status, 400);
  });

  it('US16_GET_report_withTheSameParameterTwice_returns400', async () => {
    const response = await call(`/reports/${project.id}?from=2026-11-01&from=2026-11-02`, mona.id);

    assert.equal(response.status, 400);
  });

  it('US16_GET_report_asAMember_returns403', async () => {
    const response = await call(`/reports/${project.id}?from=2026-11-01`, sara.id);

    assert.equal(response.status, 403);
  });

  it('US16_GET_exportCsv_downloadsTheFilteredTasksAsAFile', async () => {
    const response = await call(`/reports/${project.id}/export.csv?from=2026-11-01&to=2026-11-30`, mona.id);
    const bytes = Buffer.from(await response.arrayBuffer());
    const text = bytes.toString('utf8');

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/csv/);
    assert.equal(
      response.headers.get('content-disposition'),
      'attachment; filename="report-project-1_2026-11-01_to_2026-11-30.csv"',
    );
    assert.ok(text.startsWith('\uFEFFTask ID,Title,Status,Assignee,Due date,Overdue\r\n'));
    assert.match(text, /November job,To Do,Sara,2026-11-05,Yes\r\n/);
    assert.match(text, /"Plan, then ""build""",To Do,Mona,2026-11-25,No\r\n/);
    assert.ok(!text.includes('October job'));
  });

  it('US16_GET_exportCsv_asAMember_returns403', async () => {
    const response = await call(`/reports/${project.id}/export.csv`, sara.id);

    assert.equal(response.status, 403);
  });

  it('US16_GET_exportCsv_forAnUnknownProject_returns404', async () => {
    const response = await call('/reports/9999/export.csv', mona.id);

    assert.equal(response.status, 404);
  });

  it('US16_GET_exportCsv_withoutBeingSignedIn_returns401', async () => {
    const response = await call(`/reports/${project.id}/export.csv`, null);

    assert.equal(response.status, 401);
  });
});