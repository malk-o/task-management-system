const { test, expect } = require('@playwright/test');
const { registerUser, apiAs } = require('../helpers/api');
const { signIn, navLink } = require('../helpers/ui');

// US18 (Member D, with Member B): As a project manager, I want to change members' roles and remove
// members on one screen, and the system to refuse every action a role does not allow, so that only
// the right people can change project data.
test.describe('US18 Members and roles', () => {
  let manager;
  let sami;
  let dina;
  let project;

  test.beforeEach(async ({ request }) => {
    manager = await registerUser(request, { name: 'Karim Boss' });
    sami = await registerUser(request, { name: 'Sami Helper' });
    dina = await registerUser(request, { name: 'Dina Tester' });
    project = await apiAs(request, manager.token, 'POST', '/api/projects', { name: `Roles ${Date.now()}` });
    for (const member of [sami, dina]) {
      await apiAs(request, manager.token, 'POST', `/api/projects/${project.id}/members`, { userId: member.id, role: 'MEMBER' });
    }
  });

  const openProject = async (page) => {
    await navLink(page, 'Members & Roles').click();
    await page.getByLabel('Project').click();
    await page.getByRole('option', { name: project.name }).click();
  };

  test('US18_managerPromotesAMember_andRemovesAnotherAfterConfirming', async ({ page }) => {
    await signIn(page, manager.email, manager.password);
    await openProject(page);

    await page.getByLabel('Role of Sami Helper').selectOption('MANAGER');
    await expect(page.getByText('Sami Helper is now a manager.')).toBeVisible();

    await page.getByRole('button', { name: 'Remove Dina Tester' }).click();
    await expect(page.getByRole('dialog', { name: 'Remove Dina Tester from the project?' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();

    await expect(page.getByText('Dina Tester was removed from the project.')).toBeVisible();
    await expect(page.getByRole('row', { name: /Dina Tester/ })).toHaveCount(0);
  });

  test('US18_theLastManager_cannotBeDemoted_andSeesWhy', async ({ page }) => {
    await signIn(page, manager.email, manager.password);
    await openProject(page);

    await page.getByLabel('Role of Karim Boss').selectOption('MEMBER');

    await expect(page.getByText(/at least one manager/i)).toBeVisible();
    await expect(page.getByLabel('Role of Karim Boss')).toHaveValue('MANAGER');
  });

  test('US18_aMember_seesTheRolesReadOnly', async ({ page }) => {
    await signIn(page, sami.email, sami.password);
    await openProject(page);

    await expect(page.getByText('Only managers can change roles.')).toBeVisible();
    await expect(page.getByRole('row', { name: /Karim Boss/ })).toContainText('Manager');
    await expect(page.getByRole('combobox', { name: /Role of/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  });
});