const { test, expect } = require('@playwright/test');
const { registerUser, DEMO_PASSWORD } = require('../helpers/api');
const { signIn, sidebar } = require('../helpers/ui');

// US7: As a user, I want to sign up and sign in so that only authorized people can act
// and every action is tied to a verified user.
test.describe('US7 Sign up and sign in', () => {
  test('US7_signIn_withAValidAccount_showsTheNameAndRoleInTheSidebar', async ({ page, request }) => {
    const user = await registerUser(request, { name: 'Nada Hassan' });

    await signIn(page, user.email, user.password);

    await expect(sidebar(page).getByText('Nada Hassan')).toBeVisible();
    await expect(sidebar(page).getByText('No projects yet')).toBeVisible();
    await expect(page).toHaveURL(/\/projects$/);
  });

  test('US7_signIn_asTheSeededManager_showsTheProjectManagerRole', async ({ page }) => {
    await signIn(page, 'mona@example.com', DEMO_PASSWORD);

    await expect(sidebar(page).getByText('Mona Manager')).toBeVisible();
    await expect(sidebar(page).getByText('Project manager')).toBeVisible();
  });

  test('US7_signIn_withAWrongPassword_showsAnErrorAndStaysOnTheSignInPage', async ({ page, request }) => {
    const user = await registerUser(request);

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill('Wrong12345');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('US7_signIn_withEmptyFields_showsValidationMessages', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(page.getByText('Enter a valid email address, like name@example.com.')).toBeVisible();
    await expect(page.getByText('Enter your password.')).toBeVisible();
  });

  test('US7_createAccount_withAWeakPassword_showsAMessage', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Create one' }).click();

    await page.getByLabel('Full name').fill('Omar Ali');
    await page.getByLabel('Email').fill('omar.weak@e2e.test');
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByText('Use 8 or more characters with at least one letter and one number.')).toBeVisible();
  });

  test('US7_createAccount_withValidDetails_signsTheNewUserIn', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Create one' }).click();

    await page.getByLabel('Full name').fill('Layla Samir');
    await page.getByLabel('Email').fill(`layla.${Date.now()}@e2e.test`);
    await page.getByLabel('Password', { exact: true }).fill('Secret123');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(sidebar(page).getByText('Layla Samir')).toBeVisible();
  });

  test('US7_signOut_returnsToTheSignInPage_andProtectedAddressesAskForSignInAgain', async ({ page, request }) => {
    const user = await registerUser(request);
    await signIn(page, user.email, user.password);

    await sidebar(page).getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('US7_aSignedInSession_survivesAPageReload', async ({ page, request }) => {
    const user = await registerUser(request, { name: 'Reload Tester' });
    await signIn(page, user.email, user.password);

    await page.reload();

    await expect(sidebar(page).getByText('Reload Tester')).toBeVisible();
  });
});
