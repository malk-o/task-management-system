const { test, expect } = require('@playwright/test');
const { registerUser } = require('../helpers/api');
const { signIn, sidebar, TINY_PNG } = require('../helpers/ui');

// US8: As a user, I want to manage my profile (name, password, picture) so that my account
// stays accurate and secure.
test.describe('US8 Profile page', () => {
  let user;

  test.beforeEach(async ({ page, request }) => {
    user = await registerUser(request, { name: 'Sara Profile' });
    await signIn(page, user.email, user.password);
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible();
  });

  test('US8_changeName_updatesTheSidebar_andShowsAMessage', async ({ page }) => {
    await page.getByLabel('Full name').fill('Sara Ahmed');
    await page.getByRole('button', { name: 'Save name' }).click();

    await expect(page.getByText('Name updated.')).toBeVisible();
    await expect(sidebar(page).getByText('Sara Ahmed')).toBeVisible();
  });

  test('US8_changeName_withAnEmptyName_showsAValidationMessage', async ({ page }) => {
    await page.getByLabel('Full name').fill('');
    await page.getByRole('button', { name: 'Save name' }).click();

    await expect(page.getByText('Enter your name (2 to 80 characters).')).toBeVisible();
    await expect(sidebar(page).getByText('Sara Profile')).toBeVisible();
  });

  test('US8_changePassword_withAWrongCurrentPassword_showsAnError_andStaysSignedIn', async ({ page }) => {
    await page.getByLabel('Current password').fill('Wrong12345');
    await page.getByLabel('New password', { exact: true }).fill('Newer4567');
    await page.getByLabel('Confirm new password').fill('Newer4567');
    await page.getByRole('button', { name: 'Change password' }).click();

    await expect(page.getByText('Your current password is incorrect')).toBeVisible();
    await expect(sidebar(page).getByText('Sara Profile')).toBeVisible();
  });

  test('US8_changePassword_whenTheConfirmationDiffers_showsAMessage', async ({ page }) => {
    await page.getByLabel('Current password').fill(user.password);
    await page.getByLabel('New password', { exact: true }).fill('Newer4567');
    await page.getByLabel('Confirm new password').fill('Different789');
    await page.getByRole('button', { name: 'Change password' }).click();

    await expect(page.getByText('The two passwords do not match.')).toBeVisible();
  });

  test('US8_changePassword_withAWeakNewPassword_showsAMessage', async ({ page }) => {
    await page.getByLabel('Current password').fill(user.password);
    await page.getByLabel('New password', { exact: true }).fill('short');
    await page.getByLabel('Confirm new password').fill('short');
    await page.getByRole('button', { name: 'Change password' }).click();

    await expect(page.getByText('Use 8 or more characters with at least one letter and one number.')).toBeVisible();
  });

  test('US8_changePassword_thenOnlyTheNewPasswordSignsIn', async ({ page }) => {
    await page.getByLabel('Current password').fill(user.password);
    await page.getByLabel('New password', { exact: true }).fill('Newer4567');
    await page.getByLabel('Confirm new password').fill('Newer4567');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Password changed.')).toBeVisible();

    await sidebar(page).getByRole('button', { name: 'Sign out' }).click();

    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password');

    await page.getByLabel('Password', { exact: true }).fill('Newer4567');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(sidebar(page).getByText('Sara Profile')).toBeVisible();
  });

  test('US8_profilePicture_uploadShowsItInTheSidebar_andRemoveBringsBackTheInitials', async ({ page }) => {
    await expect(sidebar(page).locator('.avatar-img')).toHaveCount(0);

    await page.getByLabel('Profile picture file').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: TINY_PNG });
    await expect(page.getByText('Profile picture updated.')).toBeVisible();
    await expect(sidebar(page).locator('.avatar-img')).toBeVisible();

    // Cancelling keeps the picture
    await page.getByRole('button', { name: 'Remove picture' }).click();
    await expect(page.getByRole('heading', { name: 'Remove your picture?' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(sidebar(page).locator('.avatar-img')).toBeVisible();

    // Confirming removes it
    await page.getByRole('button', { name: 'Remove picture' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove picture' }).click();
    await expect(page.getByText('Profile picture removed.')).toBeVisible();
    await expect(sidebar(page).locator('.avatar-img')).toHaveCount(0);
  });

  test('US8_profilePicture_survivesAPageReload', async ({ page }) => {
    await page.getByLabel('Profile picture file').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: TINY_PNG });
    await expect(sidebar(page).locator('.avatar-img')).toBeVisible();

    await page.reload();

    await expect(sidebar(page).locator('.avatar-img')).toBeVisible();
  });

  test('US8_profilePicture_aTextFile_isRejectedWithAMessage', async ({ page }) => {
    await page.getByLabel('Profile picture file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });

    await expect(page.getByText('Choose a PNG, JPEG or WebP picture.')).toBeVisible();
    await expect(sidebar(page).locator('.avatar-img')).toHaveCount(0);
  });

  test('US8_profilePicture_biggerThan1MB_isRejectedWithAMessage', async ({ page }) => {
    const big = Buffer.concat([TINY_PNG, Buffer.alloc(1024 * 1024)]);

    await page.getByLabel('Profile picture file').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: big });

    await expect(page.getByText('The picture must be 1 MB or smaller.')).toBeVisible();
  });

  test('US8_signOutOfOtherDevices_endsTheOtherSession_andKeepsThisOne', async ({ page, browser }) => {
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await signIn(otherPage, user.email, user.password);

    await page.getByRole('button', { name: 'Sign out of other devices' }).click();
    await expect(page.getByRole('heading', { name: 'Sign out of other devices?' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Sign out other devices' }).click();
    // Two other sessions end: the one opened by the sign-up helper and the one in the second browser.
    await expect(page.getByText('Signed out of 2 other devices.')).toBeVisible();

    await otherPage.reload();
    await expect(otherPage.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await page.reload();
    await expect(sidebar(page).getByText('Sara Profile')).toBeVisible();
    await other.close();
  });

  test('US8_signOutOfOtherDevices_canBeCancelled', async ({ page }) => {
    await page.getByRole('button', { name: 'Sign out of other devices' }).click();
    await page.keyboard.press('Escape');

    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('US8_theAccountSection_showsTheEmail', async ({ page }) => {
    await expect(page.getByText(user.email)).toBeVisible();
  });
});
