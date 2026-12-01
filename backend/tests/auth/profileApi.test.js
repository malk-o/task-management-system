'use strict';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createDatabase } = require('../../src/db/database');
const { buildContainer } = require('../../src/container');
const { createApp } = require('../../src/app');

/**
 * US8: As a user, I want to manage my profile (name, password, picture) so that my account stays
 * accurate and secure. Real sign-in sessions are used (trustUserIdHeader is off).
 */
function createClock() {
  let time = new Date('2026-12-01T10:00:00.000Z').getTime();
  return { now: () => new Date(time), advanceMinutes: (m) => { time += m * 60000; } };
}

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake-image-data')]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('fake-jpeg-data')]);

describe('US8 Profile API', () => {
  let server;
  let baseUrl;
  let c;
  let clock;

  before(async () => {
    clock = createClock();
    c = buildContainer({ db: createDatabase(':memory:'), clock, config: { dueSoonWindowHours: 24 } });
    server = createApp(c).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => new Promise((resolve) => server.close(resolve)));

  beforeEach(() => {
    c.db.exec('DELETE FROM user_avatars; DELETE FROM sessions; DELETE FROM user_credentials; DELETE FROM users;');
    clock.advanceMinutes(60); // old failed attempts expire
  });

  const call = (method, path, { token, body, headers = {}, raw } = {}) => fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(raw ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: raw !== undefined ? raw : (body === undefined ? undefined : JSON.stringify(body)),
  });
  const register = async (email = 'sara@example.com') => (await call('POST', '/auth/register', {
    body: { name: 'Sara Member', email, password: 'Secret123' },
  })).json();
  const login = async (email = 'sara@example.com', password = 'Secret123') => (await call('POST', '/auth/login', {
    body: { email, password },
  })).json();

  it('US8_changeName_updatesTheNameAndTrimsIt', async () => {
    const { token } = await register();

    const response = await call('PATCH', '/auth/profile', { token, body: { name: '  Sara Ahmed  ' } });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.name, 'Sara Ahmed');
    assert.equal((await (await call('GET', '/auth/me', { token })).json()).name, 'Sara Ahmed');
  });

  it('US8_changeName_tooShortOrTooLong_returns400', async () => {
    const { token } = await register();

    assert.equal((await call('PATCH', '/auth/profile', { token, body: { name: 'A' } })).status, 400);
    assert.equal((await call('PATCH', '/auth/profile', { token, body: { name: 'x'.repeat(81) } })).status, 400);
    assert.equal((await call('PATCH', '/auth/profile', { token, body: {} })).status, 400);
  });

  it('US8_changePassword_withTheCorrectCurrentPassword_newOneWorksAndOldOneStops', async () => {
    const { token } = await register();

    const response = await call('POST', '/auth/change-password', {
      token, body: { currentPassword: 'Secret123', newPassword: 'Newer456' },
    });

    assert.equal(response.status, 200);
    assert.equal((await call('POST', '/auth/login', { body: { email: 'sara@example.com', password: 'Secret123' } })).status, 401);
    assert.equal((await call('POST', '/auth/login', { body: { email: 'sara@example.com', password: 'Newer456' } })).status, 200);
  });

  it('US8_changePassword_withAWrongCurrentPassword_returns400_andDoesNotSignTheUserOut', async () => {
    const { token } = await register();

    const response = await call('POST', '/auth/change-password', {
      token, body: { currentPassword: 'Wrong1234', newPassword: 'Newer456' },
    });

    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /current password/i);
    assert.equal((await call('GET', '/auth/me', { token })).status, 200);
    assert.equal((await call('POST', '/auth/login', { body: { email: 'sara@example.com', password: 'Secret123' } })).status, 200);
  });

  it('US8_changePassword_withAWeakOrUnchangedNewPassword_returns400', async () => {
    const { token } = await register();

    for (const newPassword of ['short1', 'nonumbersatall', '123456789', 'Secret123']) {
      const response = await call('POST', '/auth/change-password', { token, body: { currentPassword: 'Secret123', newPassword } });
      assert.equal(response.status, 400, `"${newPassword}" should be rejected`);
    }
  });

  it('US8_changePassword_endsTheOtherSessions_butKeepsTheCurrentOne', async () => {
    const first = await register();
    const second = await login();

    await call('POST', '/auth/change-password', { token: first.token, body: { currentPassword: 'Secret123', newPassword: 'Newer456' } });

    assert.equal((await call('GET', '/auth/me', { token: first.token })).status, 200);
    assert.equal((await call('GET', '/auth/me', { token: second.token })).status, 401);
  });

  it('US8_changePassword_repeatedWrongCurrentPasswords_lockTheAttempts', async () => {
    const { token } = await register();

    for (let i = 0; i < 5; i += 1) {
      const attempt = await call('POST', '/auth/change-password', { token, body: { currentPassword: 'Wrong1234', newPassword: 'Newer456' } });
      assert.equal(attempt.status, 400);
    }
    const blocked = await call('POST', '/auth/change-password', { token, body: { currentPassword: 'Secret123', newPassword: 'Newer456' } });

    assert.equal(blocked.status, 429);
  });

  it('US8_signOutOthers_endsTheOtherDevices_butKeepsThisOne', async () => {
    const first = await register();
    const second = await login();
    const third = await login();

    const response = await call('POST', '/auth/sign-out-others', { token: second.token });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.sessionsEnded, 2);
    assert.equal((await call('GET', '/auth/me', { token: second.token })).status, 200);
    assert.equal((await call('GET', '/auth/me', { token: first.token })).status, 401);
    assert.equal((await call('GET', '/auth/me', { token: third.token })).status, 401);
  });

  it('US8_avatar_uploadAPng_thenGetReturnsTheSameBytes_andMeShowsTheVersion', async () => {
    const { token } = await register();

    const put = await call('PUT', '/auth/avatar', { token, raw: PNG, headers: { 'Content-Type': 'image/png' } });
    const me = await put.json();
    const get = await call('GET', '/auth/avatar', { token });

    assert.equal(put.status, 200);
    assert.ok(me.avatarUpdatedAt);
    assert.equal(get.status, 200);
    assert.equal(get.headers.get('content-type'), 'image/png');
    assert.ok(Buffer.from(await get.arrayBuffer()).equals(PNG));
  });

  it('US8_avatar_theTypeComesFromTheFile_notFromTheRequest', async () => {
    const { token } = await register();

    // a JPEG sent with a PNG content type is stored (and served) as a JPEG
    await call('PUT', '/auth/avatar', { token, raw: JPEG, headers: { 'Content-Type': 'image/png' } });
    const get = await call('GET', '/auth/avatar', { token });

    assert.equal(get.headers.get('content-type'), 'image/jpeg');
  });

  it('US8_avatar_aFileThatIsNotAPicture_returns400', async () => {
    const { token } = await register();

    const fakePng = await call('PUT', '/auth/avatar', { token, raw: Buffer.from('MZ-this-is-a-program'), headers: { 'Content-Type': 'image/png' } });
    const textFile = await call('PUT', '/auth/avatar', { token, raw: 'hello', headers: { 'Content-Type': 'text/plain' } });

    assert.equal(fakePng.status, 400);
    assert.equal(textFile.status, 400);
  });

  it('US8_avatar_biggerThan1MB_returns413', async () => {
    const { token } = await register();
    const big = Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]);

    const response = await call('PUT', '/auth/avatar', { token, raw: big, headers: { 'Content-Type': 'image/png' } });

    assert.equal(response.status, 413);
    assert.match((await response.json()).message, /1 MB/);
  });

  it('US8_avatar_remove_returns204_andThenGetIs404', async () => {
    const { token } = await register();
    await call('PUT', '/auth/avatar', { token, raw: PNG, headers: { 'Content-Type': 'image/png' } });

    const del = await call('DELETE', '/auth/avatar', { token });
    const get = await call('GET', '/auth/avatar', { token });
    const me = await (await call('GET', '/auth/me', { token })).json();

    assert.equal(del.status, 204);
    assert.equal(get.status, 404);
    assert.equal(me.avatarUpdatedAt, null);
  });

  it('US8_avatar_isPrivateToTheUser', async () => {
    const sara = await register('sara@example.com');
    const omar = await register('omar@example.com');
    await call('PUT', '/auth/avatar', { token: sara.token, raw: PNG, headers: { 'Content-Type': 'image/png' } });

    assert.equal((await call('GET', '/auth/avatar', { token: omar.token })).status, 404);
  });

  it('US8_profileRoutes_needSignIn', async () => {
    assert.equal((await call('PATCH', '/auth/profile', { body: { name: 'Hacker' } })).status, 401);
    assert.equal((await call('POST', '/auth/change-password', { body: {} })).status, 401);
    assert.equal((await call('POST', '/auth/sign-out-others', { body: {} })).status, 401);
    assert.equal((await call('GET', '/auth/avatar')).status, 401);
  });
});
