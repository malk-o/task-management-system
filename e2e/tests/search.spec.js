const { test, expect } = require('@playwright/test');
const { DEMO_PASSWORD, registerUser, assignTaskTo } = require('../helpers/api');
const { signIn, navLink } = require('../helpers/ui');

// US15 and US16: the pickers on the board, Task Details and Reports can be searched by typing part of a name.
test.describe('US15 and US16 Searchable pickers', () => {
  test('US15_theTaskPicker_filtersByAnyPartOfTheName_ignoringCase', async ({ page, request }) => {
    const user = await registerUser(request, { name: 'Picker Tester' });
    const title = `Quarterly Budget ${Date.now()}`;
    await assignTaskTo(request, user, title);
    await signIn(page, user.email, user.password);
    await navLink(page, /^Task Details/).click();

    const picker = page.getByRole('combobox', { name: 'Task' });
    await picker.fill('rterly BUDG');
    await page.getByRole('option', { name: new RegExp(title) }).click();

    await expect(picker).toHaveValue(new RegExp(title));
    await expect(page.getByText('Current status:')).toBeVisible();
  });

  test('US15_theTaskPicker_showsNoResultsWhenNothingMatches', async ({ page, request }) => {
    const user = await registerUser(request, { name: 'Picker Tester Two' });
    await assignTaskTo(request, user, 'Some task');
    await signIn(page, user.email, user.password);
    await navLink(page, /^Task Details/).click();

    await page.getByRole('combobox', { name: 'Task' }).fill('zzzz-not-a-task');

    await expect(page.getByText('No results')).toBeVisible();
  });

  test('US16_theReportsProjectPicker_choosesAProjectByName', async ({ page }) => {
    await signIn(page, 'mona@example.com', DEMO_PASSWORD);
    await navLink(page, /^Reports/).click();

    const picker = page.getByRole('combobox', { name: 'Project' });
    await expect(picker).toHaveValue('GIU Demo Project');
    await picker.fill('demo');
    await page.getByRole('option', { name: 'GIU Demo Project' }).click();

    await expect(page.getByText('Completion rate')).toBeVisible();
    await picker.fill('zzzz');
    await expect(page.getByText('No results')).toBeVisible();
  });
});