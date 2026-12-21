import { test, expect } from './fixtures';

test.describe('API error handling', () => {
  test('shows a 429 rate-limit message returned by the Go API', async ({ page }) => {
    await page.route('**/api/auth/login', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Too many login attempts. Please wait a moment and try again.',
        }),
      }),
    );

    await page.goto('/login');
    await page.getByPlaceholder('77 123 4567').fill('0771234567');
    await page.locator('#password-password').fill('a-long-password');
    await page.getByRole('button', { name: /Log In/ }).click();

    await expect(page.locator('#error')).toHaveText(
      'Too many login attempts. Please wait a moment and try again.',
    );
    await expect(page).toHaveURL(/\/login$/);
  });

  test('turns an unavailable mobile number into a registration conflict', async ({ page }) => {
    await page.route('**/api/auth/registration/availability', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ available: false }),
      }),
    );

    await page.goto('/register');
    await page.getByPlaceholder('77 123 4567').fill('0771234567');
    await page.getByRole('button', { name: /Send verification code/ }).click();

    await expect(page.getByText(/An account already exists with this mobile number/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login');
    await expect(page.getByRole('link', { name: 'Forgot Password' })).toHaveAttribute(
      'href',
      '/login?forgot=1',
    );
  });

  test('blocks registration with a server message when auth config is unavailable', async ({
    page,
  }) => {
    await page.route('**/api/auth/config', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Authentication settings are unavailable.' }),
      }),
    );

    await page.goto('/register');

    await expect(page.getByText('Authentication settings are unavailable.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Send verification code/ })).toHaveCount(0);
  });
});
