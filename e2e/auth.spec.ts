import { test, expect } from '@playwright/test';

test.describe('auth', () => {
  test.skip(true, 'E2E auth flow requires running frontend/backend and deterministic email verification setup.');

  test('user registers and sees check email screen', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Имя').fill('E2E User');
    await page.getByLabel('Почта').fill(`e2e_${Date.now()}@example.com`);
    await page.getByLabel('Пароль').fill('Password123!');
    await page.getByLabel('Подтверждение пароля').fill('Password123!');
    await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
    await expect(page.getByText('Проверьте почту')).toBeVisible();
  });

  test('user logs in with correct credentials', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Почта').fill('verified@example.com');
    await page.getByLabel('Пароль').fill('Password123!');
    await page.getByRole('button', { name: 'Войти' }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
  });

  test('user logs in with wrong password and sees error', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Почта').fill('verified@example.com');
    await page.getByLabel('Пароль').fill('WrongPassword123!');
    await page.getByRole('button', { name: 'Войти' }).click();
    await expect(page.getByText('Неверный email или пароль.')).toBeVisible();
  });
});
