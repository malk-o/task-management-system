// Helpers that prepare data through the API, so each test starts from a known state quickly.
const { expect } = require('@playwright/test');

const DEMO_PASSWORD = 'Demo@12345';
let counter = 0;

/** An email nobody used before, so tests never collide. */
function uniqueEmail(prefix = 'user') {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@e2e.test`;
}

/** Creates a new account and returns { id, name, email, password, token }. */
async function registerUser(request, { name = 'E2E User', email = uniqueEmail(), password = 'Secret123' } = {}) {
  const response = await request.post('/api/auth/register', { data: { name, email, password } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const body = await response.json();
  return { ...body.user, password, token: body.token };
}

async function loginViaApi(request, email, password = DEMO_PASSWORD) {
  const response = await request.post('/api/auth/login', { data: { email, password } });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

async function apiAs(request, token, method, path, data) {
  const response = await request.fetch(path, { method, headers: { Authorization: `Bearer ${token}` }, data });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBeTruthy();
  return response.status() === 204 ? null : response.json();
}

/**
 * The seeded manager (Mona) adds the user to the demo project (id 1) and assigns them a task.
 * That creates a "task assigned" notification for the user.
 */
async function assignTaskTo(request, user, title) {
  const { token } = await loginViaApi(request, 'mona@example.com');
  const project = await apiAs(request, token, 'GET', '/api/projects/1');
  if (!project.members.some((member) => member.userId === user.id)) {
    await apiAs(request, token, 'POST', '/api/projects/1/members', { userId: user.id, role: 'MEMBER' });
  }
  return apiAs(request, token, 'POST', '/api/tasks', { projectId: 1, title, assigneeId: user.id });
}

module.exports = { DEMO_PASSWORD, uniqueEmail, registerUser, loginViaApi, apiAs, assignTaskTo };
