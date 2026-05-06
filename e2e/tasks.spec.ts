import { test, expect } from '@playwright/test';

test.describe('tasks', () => {
  test.skip(true, 'Requires seeded verified user and running app environment.');

  test('create task shows it in tasks table', async ({ page }) => {
    await page.goto('/app/tasks');
    await page.getByRole('button', { name: /добавить/i }).click();
    await page.getByLabel('Название задачи').fill('E2E Task');
    await page.getByRole('button', { name: /сохранить/i }).click();
    await expect(page.getByText('E2E Task')).toBeVisible();
  });

  test('edit task title updates table', async ({ page }) => {
    await page.goto('/app/tasks');
    await page.getByRole('button', { name: /изменить/i }).first().click();
    await page.getByLabel('Название задачи').fill('Updated E2E Task');
    await page.getByRole('button', { name: /обновить/i }).click();
    await expect(page.getByText('Updated E2E Task')).toBeVisible();
  });

  test('delete task removes it from table', async ({ page }) => {
    await page.goto('/app/tasks');
    const row = page.getByText('Updated E2E Task').first();
    await row.locator('..').getByRole('button', { name: /удалить/i }).click();
    await expect(page.getByText('Updated E2E Task')).toHaveCount(0);
  });
});
