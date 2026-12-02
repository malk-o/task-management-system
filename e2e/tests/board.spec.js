const { test, expect } = require('@playwright/test');
const { registerUser, loginViaApi, assignTaskTo, apiAs } = require('../helpers/api');
const { signIn, navLink } = require('../helpers/ui');

// US15: As a team member, I want a board of my project's tasks by status and a home dashboard,
// so that I can see what to do next and move work forward.
test.describe('US15 Task board', () => {
  let user;
  let task;
  let title; // unique per test, so cards left over from other runs never match

  test.beforeEach(async ({ request }) => {
    user = await registerUser(request, { name: 'Board Tester' });
    title = `Board card ${Date.now()}`;
    task = await assignTaskTo(request, user, title);
  });

  const column = (page, name) => page.getByRole('group', { name, exact: true });
  // the demo project also has seeded tasks, so every button is looked up inside our own card
  const card = (page) => page.getByRole('listitem').filter({ hasText: title });

  test('US15_theBoard_showsANewTaskInToDo_andMovesItToInProgress', async ({ page }) => {
    await signIn(page, user.email, user.password);
    await navLink(page, /^Task Board/).click();

    await expect(column(page, 'To Do').getByText(title)).toBeVisible();
    await expect(column(page, 'In Progress').getByText(title)).toHaveCount(0);

    await card(page).getByRole('button', { name: 'Move to In Progress' }).click();

    await expect(column(page, 'In Progress').getByText(title)).toBeVisible();
    await expect(column(page, 'To Do').getByText(title)).toHaveCount(0);
    await expect(page.getByText('Moved to In Progress.')).toBeVisible();
  });

  test('US15_theBoard_offersOnlyAllowedMoves_andAsksBeforeDone', async ({ page, request }) => {
    const { token } = await loginViaApi(request, user.email, user.password);
    await apiAs(request, token, 'PATCH', `/api/tasks/${task.id}/status`, { status: 'IN_PROGRESS' });
    await apiAs(request, token, 'PATCH', `/api/tasks/${task.id}/status`, { status: 'IN_REVIEW' });
    await signIn(page, user.email, user.password);
    await navLink(page, /^Task Board/).click();

    // from In Review the card can go forward to Done or back to In Progress, never to To Do
    await expect(card(page).getByRole('button', { name: 'Move to To Do' })).toHaveCount(0);
    await card(page).getByRole('button', { name: 'Move to Done' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(column(page, 'In Review').getByText(title)).toBeVisible();

    await card(page).getByRole('button', { name: 'Move to Done' }).click();
    await page.getByRole('button', { name: 'Mark as Done' }).click();

    await expect(column(page, 'Done').getByText(title)).toBeVisible();
    await expect(card(page).getByRole('button', { name: /^Move to/ })).toHaveCount(0);
  });

  test('US15_whenTheBoardCannotLoad_onlyTheErrorAndTryAgainAreShown', async ({ page }) => {
    await signIn(page, user.email, user.password);
    await page.route(/\/api\/tasks\?projectId=/, (route) => route.fulfill({ status: 500, json: { message: 'The board could not be loaded.' } }));
    await navLink(page, /^Task Board/).click();

    await expect(page.getByRole('alert')).toContainText('The board could not be loaded.');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Project' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Task Board' })).toBeVisible();
    await expect(page.getByText('Move cards through the workflow. Only valid next steps are offered.')).toBeVisible();

    await page.unroute(/\/api\/tasks\?projectId=/);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(column(page, 'To Do').getByText(title)).toBeVisible();
  });
  
  test('US15_theDashboard_listsMyTasks_andShowsAnEmptyStateForANewcomer', async ({ page, request }) => {
    await signIn(page, user.email, user.password);
    await navLink(page, /^Dashboard/).click();

    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByRole('link', { name: title })).toBeVisible();

    const newcomer = await registerUser(request, { name: 'No Tasks Yet' });
    await page.getByRole('button', { name: /sign out/i }).click();
    await signIn(page, newcomer.email, newcomer.password);
    await navLink(page, /^Dashboard/).click();

    await expect(page.getByRole('heading', { name: 'No tasks assigned to you' })).toBeVisible();
  });
});