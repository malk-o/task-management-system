// Helpers for things every test does in the browser.
const { expect } = require('@playwright/test');

/** Opens the app and signs in through the form. */
async function signIn(page, email, password) {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}

const sidebar = (page) => page.locator('aside.sidebar');
const navLink = (page, name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });

/** A real 1x1 PNG, small enough to upload in tests. */
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

module.exports = { signIn, sidebar, navLink, TINY_PNG };
