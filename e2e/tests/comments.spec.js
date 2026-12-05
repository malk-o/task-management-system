const { test, expect } = require('@playwright/test');
const { registerUser, apiAs } = require('../helpers/api');
const { signIn, navLink } = require('../helpers/ui');

// US17 (Member D): As a project member, I want to edit or delete my own comments and get name
// suggestions when I type @, so that the discussion stays correct and I mention the right colleague.

/** A fresh project: the manager creates it, adds the members and one task. */
async function projectWithTask(request, manager, members, title = 'Prepare the demo') {
  const project = await apiAs(request, manager.token, 'POST', '/api/projects', { name: `Comments ${Date.now()}` });
  for (const member of members) {
    await apiAs(request, manager.token, 'POST', `/api/projects/${project.id}/members`, { userId: member.id, role: 'MEMBER' });
  }
  const task = await apiAs(request, manager.token, 'POST', '/api/tasks', { projectId: project.id, title });
  return { project, task };
}

const comment = (user, task, body) => (request) =>
  apiAs(request, user.token, 'POST', '/api/comments', { taskId: task.id, body });

test.describe('US17 Comments: edit, delete, @mention suggestions', () => {
  let manager;
  let writer;
  let task;

  test.beforeEach(async ({ request }) => {
    manager = await registerUser(request, { name: 'Hala Lead' });
    writer = await registerUser(request, { name: 'Rania Writer' });
    ({ task } = await projectWithTask(request, manager, [writer]));
  });

  test('US17_editOwnComment_showsTheNewTextAndEdited_andOthersCommentsHaveNoEditButton', async ({ page, request }) => {
    await comment(manager, task, 'Manager note')(request);
    await comment(writer, task, 'Frist draft')(request);

    await signIn(page, writer.email, writer.password);
    await page.goto(`/tasks?task=${task.id}`);

    const mine = page.getByRole('listitem').filter({ hasText: 'Frist draft' });
    const theirs = page.getByRole('listitem').filter({ hasText: 'Manager note' });
    await expect(theirs.getByRole('button', { name: 'Edit' })).toHaveCount(0);

    await mine.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Edit comment').fill('First draft');
    await page.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByText('Comment updated.')).toBeVisible();
    const edited = page.getByRole('listitem').filter({ hasText: 'First draft' });
    await expect(edited.getByText('(edited)')).toBeVisible();
  });

  test('US17_deleteOwnComment_asksFirst_thenShowsTheEmptyState', async ({ page, request }) => {
    await comment(writer, task, 'Delete me')(request);

    await signIn(page, writer.email, writer.password);
    await page.goto(`/tasks?task=${task.id}`);
    const item = page.getByRole('listitem').filter({ hasText: 'Delete me' });

    await item.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete this comment?' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(item).toBeVisible();

    await item.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

    await expect(page.getByText('Comment deleted.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No comments yet' })).toBeVisible();
  });

  test('US17_typingAt_suggestsMembers_andTheChosenPersonIsNotified', async ({ page }) => {
    await signIn(page, writer.email, writer.password);
    await page.goto(`/tasks?task=${task.id}`);

    const box = page.getByLabel('Add a comment');
    await box.click();
    await box.pressSequentially('Can you review @Ha');
    await expect(page.getByRole('listbox', { name: 'Mention suggestions' })).toBeVisible();
    await page.getByRole('option', { name: /Hala Lead/ }).click();
    await expect(box).toHaveValue('Can you review @Hala ');

    await page.getByRole('button', { name: 'Post comment' }).click();
    await expect(page.locator('.mention', { hasText: '@Hala' })).toBeVisible();

    // the mentioned manager gets a notification
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, manager.email, manager.password);
    await navLink(page, /^Notifications/).click();
    await expect(page.getByText('You were mentioned in a comment on task "Prepare the demo".')).toBeVisible();
  });

  test('US17_emptyOrTooLongComment_showsAValidationMessage', async ({ page }) => {
    await signIn(page, writer.email, writer.password);
    await page.goto(`/tasks?task=${task.id}`);

    await page.getByRole('button', { name: 'Post comment' }).click();
    await expect(page.getByText('Write something before posting.')).toBeVisible();

    await page.getByLabel('Add a comment').fill('a'.repeat(2001));
    await expect(page.getByText('A comment can be at most 2000 characters.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Post comment' })).toBeDisabled();
  });
});