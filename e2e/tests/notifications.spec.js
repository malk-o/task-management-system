const { test, expect } = require('@playwright/test');
const { registerUser, assignTaskTo, apiAs } = require('../helpers/api');
const { signIn, navLink } = require('../helpers/ui');

// US5: As a team member, I want to be notified when a task is assigned to me.
// US9: As a user, I want to control my notifications (mark all as read, delete, mute types)
// so that I only see what matters to me.
test.describe('US5 and US9 Notifications', () => {
  let user;

  test.beforeEach(async ({ request }) => {
    user = await registerUser(request, { name: 'Notified Person' });
  });

  test('US9_aNewUser_seesTheEmptyState', async ({ page }) => {
    await signIn(page, user.email, user.password);
    await navLink(page, /^Notifications/).click();

    await expect(page.getByRole('heading', { name: 'No notifications yet' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  });

  test('US5_anAssignedTask_appearsAsANotification_withAnUnreadBadge', async ({ page, request }) => {
    await assignTaskTo(request, user, 'Write the E2E report');

    await signIn(page, user.email, user.password);

    await expect(navLink(page, /^Notifications/).getByLabel('1 unread')).toBeVisible();
    await navLink(page, /^Notifications/).click();
    await expect(page.getByText('You were assigned to task "Write the E2E report".')).toBeVisible();
    await expect(page.getByText('1 unread')).toBeVisible();
  });

  test('US9_markAsRead_removesTheButtonAndTheUnreadCount', async ({ page, request }) => {
    await assignTaskTo(request, user, 'First task');
    await signIn(page, user.email, user.password);
    await navLink(page, /^Notifications/).click();

    await page.getByRole('button', { name: 'Mark as read' }).click();

    await expect(page.getByRole('button', { name: 'Mark as read' })).toHaveCount(0);
    await expect(page.getByText('Nothing unread')).toBeVisible();
  });

  test('US9_markAllAsRead_clearsTheUnreadCount', async ({ page, request }) => {
    await assignTaskTo(request, user, 'First task');
    await assignTaskTo(request, user, 'Second task');
    await signIn(page, user.email, user.password);
    await navLink(page, /^Notifications/).click();
    await expect(page.getByText('2 unread')).toBeVisible();

    await page.getByRole('button', { name: 'Mark all as read' }).click();

    await expect(page.getByText('Marked 2 notifications as read.')).toBeVisible();
    await expect(page.getByText('Nothing unread')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  });

  test('US9_deleteANotification_removesItFromTheList', async ({ page, request }) => {
    await assignTaskTo(request, user, 'Task to delete');
    await signIn(page, user.email, user.password);
    await navLink(page, /^Notifications/).click();
    await expect(page.getByText('You were assigned to task "Task to delete".')).toBeVisible();

    await page.getByRole('button', { name: 'Delete notification' }).click();

    await expect(page.getByText('Notification deleted.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No notifications yet' })).toBeVisible();
  });

  test('US9_deleteRead_asksFirst_cancelKeepsThem_confirmRemovesThem', async ({ page, request }) => {
    await assignTaskTo(request, user, 'First task');
    await assignTaskTo(request, user, 'Second task');
    await signIn(page, user.email, user.password);
    await navLink(page, /^Notifications/).click();
    await page.getByRole('button', { name: 'Mark all as read' }).click();
    await expect(page.getByText('Nothing unread')).toBeVisible();

    await page.getByRole('button', { name: 'Delete read' }).click();
    await expect(page.getByRole('heading', { name: 'Delete read notifications?' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('You were assigned to task "First task".')).toBeVisible();

    await page.getByRole('button', { name: 'Delete read' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete read notifications' }).click();

    await expect(page.getByText('Deleted 2 read notifications.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No notifications yet' })).toBeVisible();
  });

  test('US9_aMutedType_createsNoNewNotifications_andUnmutingResumesThem', async ({ page, request }) => {
    await signIn(page, user.email, user.password);
    await navLink(page, /^Notifications/).click();
    await page.getByRole('button', { name: 'Notification settings' }).click();
    const assigned = page.getByLabel('Assigned to you');
    await expect(assigned).toBeChecked();

    await assigned.uncheck();
    await expect(page.getByText('Notification settings saved.')).toBeVisible();
    await expect(assigned).not.toBeChecked();

    await assignTaskTo(request, user, 'Task while muted');
    await expect.poll(async () => (await apiAs(request, user.token, 'GET', '/api/notifications')).length, { timeout: 3000 }).toBe(0);

    await assigned.check();
    await assignTaskTo(request, user, 'Task after unmuting');
    await expect(page.getByText('You were assigned to task "Task after unmuting".')).toBeVisible({ timeout: 12_000 });
    await expect(page.getByText('You were assigned to task "Task while muted".')).toHaveCount(0);
  });

  test('US9_theMuteSettings_stayAfterAReload', async ({ page }) => {
    await signIn(page, user.email, user.password);
    await navLink(page, /^Notifications/).click();
    await page.getByRole('button', { name: 'Notification settings' }).click();
    await page.getByLabel('Due soon').uncheck();
    await expect(page.getByText('Notification settings saved.')).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: 'Notification settings' }).click();

    await expect(page.getByLabel('Due soon')).not.toBeChecked();
    await expect(page.getByLabel('Mention')).toBeChecked();
  });
});
