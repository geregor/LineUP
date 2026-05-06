import { test, expect } from '@playwright/test';

test.describe('schedule', () => {
  test.skip(true, 'Requires running app, authenticated state and seeded scheduling data.');

  test('auto-plan shows scheduled entry for created task', async ({ page }) => {
    await page.goto('/app/planner');
    await page.getByRole('button', { name: 'Сформировать рекомендации' }).waitFor({ state: 'detached' }).catch(() => {});
    await page.getByRole('button', { name: /перестроить|run auto-plan|запланировать автоматически/i }).click();
    await expect(page.getByText(/task|задача/i).first()).toBeVisible();
  });
});
