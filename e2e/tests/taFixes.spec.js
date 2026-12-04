const { test, expect } = require('@playwright/test');
const { registerUser, apiAs } = require('../helpers/api');
const { signIn, navLink } = require('../helpers/ui');

// TA fixes 2, 3, 4 and 5 on the Projects & Tasks page.
test.describe('TA fixes: creating a task', () => {
  let manager;

  test.beforeEach(async ({ request }) => {
    manager = await registerUser(request, { name: 'Fix Manager' });
    await apiAs(request, manager.token, 'POST', '/api/projects', { name: 'Fixes project' });
  });

  test('TAFIX2_repeatThisTask_createsARuleInTheSameStep', async ({ page }) => {
    await signIn(page, manager.email, manager.password);
    await navLink(page, /^Projects/).click();

    await page.getByPlaceholder('What needs to be done?').fill('Water the plants');
    await page.getByLabel('Repeat this task (optional)').selectOption('DAILY');
    await page.getByRole('button', { name: /Create task/ }).click();
    await expect(page.getByText('Task created and set to repeat')).toBeVisible();

    await navLink(page, /^Recurring/).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Water the plants' })).toContainText('Daily');
  });

  test('TAFIX3_TAFIX4_dueDateCannotBeInThePast_andPriorityHasNoDefault', async ({ page }) => {
    await signIn(page, manager.email, manager.password);
    await navLink(page, /^Projects/).click();

    const today = new Date();
    const min = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await expect(page.getByLabel('Due date (optional)')).toHaveAttribute('min', min);
    await expect(page.getByLabel('Priority (optional)')).toHaveValue('');

    await page.getByPlaceholder('What needs to be done?').fill('Task without priority');
    await page.getByRole('button', { name: /Create task/ }).click();
    await expect(page.getByRole('row', { name: /Task without priority/ })).toContainText('–');
  });

  test('TAFIX5_theMemberPicker_filtersByAnyPartOfTheName', async ({ page, request }) => {
    await registerUser(request, { name: 'Sara Searchable' });
    await signIn(page, manager.email, manager.password);
    await navLink(page, /^Projects/).click();

    await page.getByLabel('User to add').fill('ARCH');
    await expect(page.getByRole('option', { name: 'Sara Searchable' })).toBeVisible();
    await page.getByLabel('User to add').fill('zzzz');
    await expect(page.getByText('No results')).toBeVisible();
  });
});
