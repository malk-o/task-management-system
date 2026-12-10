const { test, expect } = require('@playwright/test');
const { registerUser, apiAs } = require('../helpers/api');
const { signIn, navLink } = require('../helpers/ui');

// US13 and US14 (Member B).
// US13: As a project manager, I want to edit and delete tasks and rename or archive a project,
//       so that the board stays accurate.
// US14: As a team member, I want to search, filter and sort tasks, so that I find my work quickly.
test.describe('US13 and US14 Tasks and projects', () => {
  let manager;
  let project;

  const createTask = (request, title) =>
    apiAs(request, manager.token, 'POST', '/api/tasks', { projectId: project.id, title });

  const openProjects = async (page) => {
    await signIn(page, manager.email, manager.password);
    await navLink(page, /^Projects/).click();
  };

  test.beforeEach(async ({ request }) => {
    manager = await registerUser(request, { name: 'Task Manager' });
    project = await apiAs(request, manager.token, 'POST', '/api/projects', { name: `Tasks ${Date.now()}` });
  });

  test('US13_managerEditsATask_andTheRowShowsTheNewValues', async ({ page, request }) => {
    await createTask(request, 'Old title');
    await openProjects(page);

    await page.getByRole('button', { name: 'Edit Old title' }).click();
    await page.getByLabel('Title of Old title').fill('New title');
    await page.getByLabel('Edit priority').selectOption('HIGH');
    await page.getByRole('button', { name: 'Save task' }).click();

    await expect(page.getByText('Task updated')).toBeVisible();
    const row = page.getByRole('row', { name: /New title/ });
    await expect(row).toContainText('High');
    await expect(page.getByRole('row', { name: /Old title/ })).toHaveCount(0);
  });

  test('US13_managerDeletesATask_onlyAfterConfirming', async ({ page, request }) => {
    await createTask(request, 'Doomed task');
    await openProjects(page);

    await page.getByRole('button', { name: 'Delete Doomed task' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete "Doomed task"?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('row', { name: /Doomed task/ })).toBeVisible();

    await page.getByRole('button', { name: 'Delete Doomed task' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();

    await expect(page.getByText('Task deleted')).toBeVisible();
    await expect(page.getByRole('row', { name: /Doomed task/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'No tasks in this project yet' })).toBeVisible();
  });

  test('US14_filterByStatus_andSearch_narrowTheListAndCanBeCleared', async ({ page, request }) => {
    await createTask(request, 'Alpha task');
    const beta = await createTask(request, 'Beta task');
    await apiAs(request, manager.token, 'PATCH', `/api/tasks/${beta.id}/status`, { status: 'IN_PROGRESS' });
    await openProjects(page);

    await page.getByLabel('Filter by status').selectOption('IN_PROGRESS');
    await expect(page.getByRole('row', { name: /Beta task/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /Alpha task/ })).toHaveCount(0);

    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByRole('row', { name: /Alpha task/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /Beta task/ })).toBeVisible();

    await page.getByLabel('Search tasks').fill('zzz-no-match');
    await expect(page.getByRole('heading', { name: 'No tasks match your filters' })).toBeVisible();
  });

  test('US13_managerRenamesAndArchivesTheProject_andNewTasksAreBlocked', async ({ page }) => {
    await openProjects(page);
    await page.getByRole('button', { name: 'Rename project' }).click();
    await page.getByLabel('Project name', { exact: true }).fill('Renamed project');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByText('Project renamed')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Renamed project' })).toBeVisible();
    await expect(page.getByPlaceholder('What needs to be done?')).toBeVisible();
    await page.getByRole('button', { name: 'Archive project' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archive', exact: true }).click();
    await expect(page.getByText('Archived', { exact: true })).toBeVisible();
    await expect(page.getByPlaceholder('What needs to be done?')).toHaveCount(0);
  });
});
