const { test, expect } = require('@playwright/test');
const { registerUser } = require('../helpers/api');
const { signIn, navLink, sidebar } = require('../helpers/ui');

// US10: As a user, I want clear pages, addresses and messages, on any screen size,
// so that I always know where I am and what the app is doing.
test.describe('US10 Navigation, 404 page and small screens', () => {
  let user;

  test.beforeEach(async ({ page, request }) => {
    user = await registerUser(request);
    await signIn(page, user.email, user.password);
  });

  test('US10_anUnknownAddress_showsThe404Page_withALinkBack', async ({ page }) => {
    await page.goto('/this/page/does-not-exist');

    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page.getByText('There is nothing at /this/page/does-not-exist.')).toBeVisible();

    await page.getByRole('link', { name: 'Go to Projects & Tasks' }).click();
    await expect(page).toHaveURL(/\/projects$/);
  });

  test('US10_eachSidebarLink_opensItsOwnAddress_andIsMarkedAsCurrent', async ({ page }) => {
    const pages = [
      ['Projects & Tasks', '/projects'],
      ['Recurring', '/recurring'],
      ['Task Details', '/tasks'],
      ['Reports', '/reports'],
      ['Notifications', '/notifications'],
    ];

    for (const [label, path] of pages) {
      await navLink(page, new RegExp(`^${label}`)).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(navLink(page, new RegExp(`^${label}`))).toHaveAttribute('aria-current', 'page');
    }
  });

  test('US10_aDirectLinkToAPage_opensThatPage_andSurvivesAReload', async ({ page }) => {
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { name: 'Notifications', exact: true })).toBeVisible();

    await page.reload();

    await expect(page.getByRole('heading', { name: 'Notifications', exact: true })).toBeVisible();
  });

  test('US10_theBrowserTabNamesThePage', async ({ page }) => {
    await navLink(page, /^Reports/).click();
    await expect(page).toHaveTitle(/^Reports . Task & Project Management$/);

    await page.goto('/nowhere');
    await expect(page).toHaveTitle(/^Page not found . Task & Project Management$/);
  });

  test('US10_theAccountBlock_opensTheProfilePage', async ({ page }) => {
    await sidebar(page).getByRole('link', { name: new RegExp(user.name) }).click();

    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible();
  });

  test('US10_onASmallScreen_theMenuButtonOpensAndClosesTheSidebar', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto('/projects');
    await expect(sidebar(page)).toBeHidden();

    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(sidebar(page)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sidebar(page)).toBeHidden();

    await page.getByRole('button', { name: 'Open menu' }).click();
    await navLink(page, /^Reports/).click();
    await expect(page).toHaveURL(/\/reports$/);
    await expect(sidebar(page)).toBeHidden();
  });

  test('US10_onASmallScreen_nothingScrollsSidewaysOnTheProfilePage', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    expect(overflow).toBeLessThanOrEqual(0);
  });
});
