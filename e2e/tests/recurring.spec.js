const { test, expect } = require('@playwright/test');
const { registerUser, apiAs } = require('../helpers/api');
const { signIn, navLink } = require('../helpers/ui');

// US11: As a project manager, I want to pause, resume, edit and delete a recurring rule,
// so that routine work follows what the team needs.
// US12: As a project manager, I want a rule to repeat every N days or weeks and to catch up after
// downtime, so that no routine task is missed.
const isoDaysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

test.describe('US11 and US12 Recurring rules', () => {
  let manager;
  let template;

  /** A new manager with a project and one task; `rule` (optional) is created for that task through the API. */
  async function prepare(request, rule = null) {
    manager = await registerUser(request, { name: 'Rule Manager' });
    const project = await apiAs(request, manager.token, 'POST', '/api/projects', { name: 'Routine project' });
    template = await apiAs(request, manager.token, 'POST', '/api/tasks', {
      projectId: project.id, title: 'Water the plants',
    });
    if (rule) {
      await apiAs(request, manager.token, 'POST', '/api/recurrence-rules', { templateTaskId: template.id, ...rule });
    }
  }

  const openRecurring = async (page) => {
    await signIn(page, manager.email, manager.password);
    await navLink(page, /^Recurring/).click();
  };
  const ruleRow = (page) => page.getByRole('listitem').filter({ hasText: 'Water the plants' });

  test('US11_aNewUserWithNoRules_seesTheEmptyState', async ({ page, request }) => {
    await prepare(request);
    await openRecurring(page);

    await expect(page.getByRole('heading', { name: 'No recurring rules yet' })).toBeVisible();
  });

  test('US11_pauseThenResume_changesTheStatusBadge', async ({ page, request }) => {
    await prepare(request, { frequency: 'DAILY' });
    await openRecurring(page);
    await expect(ruleRow(page).getByText('Active')).toBeVisible();

    await ruleRow(page).getByRole('button', { name: /^Pause/ }).click();
    await expect(ruleRow(page).getByText('Paused')).toBeVisible();

    await ruleRow(page).getByRole('button', { name: /^Resume/ }).click();
    await expect(ruleRow(page).getByText('Active')).toBeVisible();
  });

  test('US11_deleteARule_asksToConfirm_thenRemovesItAndKeepsTheTask', async ({ page, request }) => {
    await prepare(request, { frequency: 'DAILY' });
    await openRecurring(page);

    await ruleRow(page).getByRole('button', { name: /^Delete/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Delete this rule?');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(ruleRow(page)).toHaveCount(1); // cancelling keeps it

    await ruleRow(page).getByRole('button', { name: /^Delete/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

    await expect(page.getByRole('heading', { name: 'No recurring rules yet' })).toBeVisible();
    const tasks = await apiAs(request, manager.token, 'GET', `/api/projects/${template.projectId}/tasks`);
    expect(tasks.some((t) => t.title === 'Water the plants')).toBeTruthy();
  });

  test('US11_editARule_changesItsScheduleInTheList', async ({ page, request }) => {
    await prepare(request, { frequency: 'DAILY' });
    await openRecurring(page);

    await ruleRow(page).getByRole('button', { name: /^Edit/ }).click();
    await ruleRow(page).getByLabel('Repeats').selectOption('MONTHLY');
    await ruleRow(page).getByLabel('Day of the month').fill('15');
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect(ruleRow(page)).toContainText('Every month on day 15');
  });

  test('US12_creatingARuleEveryTwoWeeks_showsItInTheList', async ({ page, request }) => {
    await prepare(request);
    await openRecurring(page);

    await page.getByLabel('Task to repeat').fill('water');
    await page.getByRole('option', { name: 'Water the plants' }).click();
    await page.getByLabel('Repeats').selectOption('WEEKLY');
    await page.getByLabel('Repeat every').fill('2');
    await page.getByLabel('Mon').check();
    await page.getByRole('button', { name: 'Create rule' }).click();

    await expect(ruleRow(page)).toContainText('Every 2 weeks on Mon');
  });

  test('US12_theForm_showsValidationMessagesNextToTheFields', async ({ page, request }) => {
    await prepare(request);
    await openRecurring(page);

    await page.getByRole('button', { name: 'Create rule' }).click();
    await expect(page.getByText('Choose the task to repeat')).toBeVisible();

    await page.getByLabel('Task to repeat').fill('water');
    await page.getByRole('option', { name: 'Water the plants' }).click();
    await page.getByLabel('Repeats').selectOption('WEEKLY');
    await page.getByRole('button', { name: 'Create rule' }).click();
    await expect(page.getByText('Choose at least one day of the week')).toBeVisible();

    await page.getByLabel('Mon').check();
    await page.getByLabel('Repeat every').fill('0');
    await page.getByRole('button', { name: 'Create rule' }).click();
    await expect(page.getByText('Enter a whole number of 1 or more')).toBeVisible();
  });

  test('US12_runNow_catchesUpTheDaysMissedSinceTheRuleStarted', async ({ page, request }) => {
    await prepare(request, { frequency: 'DAILY', startDate: isoDaysAgo(2) });
    await openRecurring(page);

    await page.getByRole('button', { name: /Create due tasks now/ }).click();

    await expect(page.getByText('3 tasks created')).toBeVisible();
    await page.getByRole('button', { name: /Create due tasks now/ }).click();
    await expect(page.getByText('No new tasks were due')).toBeVisible();
  });
});
