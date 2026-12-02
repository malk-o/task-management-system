const { test, expect } = require('@playwright/test');
const { DEMO_PASSWORD } = require('../helpers/api');
const { signIn, navLink } = require('../helpers/ui');

// US16: As a project manager, I want to filter the report by date range and export it as CSV,
// so that I can review a period and share the numbers.
test.describe('US16 Report filters and CSV export', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'mona@example.com', DEMO_PASSWORD);
    await navLink(page, /^Reports/).click();
  });

  test('US16_aRangeWithNoTasks_showsTheEmptyState_andClearBringsTheReportBack', async ({ page }) => {
    await expect(page.getByText('Completion rate')).toBeVisible();

    await page.getByLabel('Due from').fill('01/01/2001');
    await page.getByLabel('Due to').fill('31/01/2001');
    await page.getByRole('button', { name: 'Apply filter' }).click();

    await expect(page.getByRole('heading', { name: 'No tasks are due in this period' })).toBeVisible();

    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByText('Completion rate')).toBeVisible();
  });

  test('US16_aStartDateAfterTheEndDate_isRejectedWithAMessage', async ({ page }) => {
    await page.getByLabel('Due from').fill('31/12/2026');
    await page.getByLabel('Due to').fill('01/01/2026');
    await page.getByRole('button', { name: 'Apply filter' }).click();

    await expect(page.getByText('The start date must not be after the end date.')).toBeVisible();
  });

  test('US16_typingOnlyDigits_addsTheSlashesByItself', async ({ page }) => {
    const from = page.getByLabel('Due from');

    await from.pressSequentially('30112026');

    await expect(from).toHaveValue('30/11/2026');
  });

    test('US16_fixingOneDigitInTheMiddle_leavesTheOtherPartsWhereTheyAre', async ({ page }) => {
    const from = page.getByLabel('Due from');
    await from.fill('30/11/2026');

    await from.press('Home');
    for (let i = 0; i < 4; i += 1) await from.press('ArrowRight'); // the caret is now after "30/1"
    await from.press('Delete'); // removes the second digit of the month, the day and the year stay as they are
    await expect(from).toHaveValue('30/1/2026');

    await from.press('2');
    await expect(from).toHaveValue('30/12/2026');
  });

  test('US16_aDateThatDoesNotExist_orIsHalfTyped_isRejectedWithAMessage', async ({ page }) => {
    await page.getByLabel('Due from').fill('31/02/2026');
    await page.getByRole('button', { name: 'Apply filter' }).click();
    await expect(page.getByText('That date does not exist. Check the day and month.')).toBeVisible();

    await page.getByLabel('Due from').fill('15/03');
    await page.getByRole('button', { name: 'Apply filter' }).click();
    await expect(page.getByText('Type a full date like 30/11/2026.')).toBeVisible();
  });

  test('US16_whenTheReportCannotLoad_onlyTheErrorAndTryAgainAreShown', async ({ page }) => {
    await page.route('**/api/reports/*', (route) => route.fulfill({ status: 500, json: { message: 'The server could not build the report.' } }));
    await page.reload();

    await expect(page.getByRole('alert')).toContainText('The server could not build the report.');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Project' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Apply filter' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible();
    await expect(page.getByText('Only managers can open a report.')).toBeVisible();

    await page.unroute('**/api/reports/*');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Completion rate')).toBeVisible();
  });

  test('US16_whenTheServerCannotBeReached_aMemberSeesTheErrorAndTryAgainToo', async ({ page }) => {
    await page.getByRole('button', { name: /sign out|log out/i }).click();
    await signIn(page, 'omar@example.com', DEMO_PASSWORD);
    await page.route('**/api/projects', (route) => route.fulfill({ status: 500, json: { message: 'The server is not answering.' } }));
    await navLink(page, /^Reports/).click();

    await expect(page.getByRole('alert')).toContainText('The server is not answering.');
    await expect(page.getByText('Only managers can open a report.')).toBeVisible();

    await page.unroute('**/api/projects');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Reports are for project managers' })).toBeVisible();
  });
  
  test('US16_exportCsv_downloadsTheReportFile', async ({ page }) => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();

    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^report-project-\d+\.csv$/);
  });
});