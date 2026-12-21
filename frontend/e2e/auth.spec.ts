import { test, expect } from './fixtures';

test.describe('authentication routes', () => {
  test('renders the login screen with the preserved auth layout', async ({ page }) => {
    await page.goto('/login');

    await expect(page).toHaveTitle(/Account access/);
    await expect(page.getByRole('heading', { name: 'Log in to AgriTech.' })).toBeVisible();
    await expect(page.locator('.auth-story')).toBeVisible();
    await expect(page.getByPlaceholder('77 123 4567')).toBeVisible();
    await expect(page.locator('#password-password')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Forgot password?' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
  });

  test('validates the mobile number on the client before calling the API', async ({ page }) => {
    await page.goto('/login');

    await page.getByPlaceholder('77 123 4567').fill('123');
    await page.locator('#password-password').fill('secret');
    await page.getByRole('button', { name: /Log In/ }).click();

    await expect(page.getByText(/Enter a valid Sri Lankan mobile number/)).toBeVisible();
  });

  test('toggles password visibility', async ({ page }) => {
    await page.goto('/login');

    const password = page.locator('#password-password');
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(password).toHaveAttribute('type', 'password');
  });

  test('opens the recovery flow directly with ?forgot=1', async ({ page }) => {
    await page.goto('/login?forgot=1');

    await expect(page.getByRole('heading', { name: 'Reset your password.' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Send recovery code/ })).toBeVisible();
    await page.getByRole('button', { name: /Back to login/ }).click();
    await expect(page.getByRole('heading', { name: 'Log in to AgriTech.' })).toBeVisible();
  });

  test('explains an expired session', async ({ page }) => {
    await page.goto('/login?expired=1');

    await expect(page.locator('#status')).toHaveText(
      'Your session expired. Log in again to continue.',
    );
  });

  test('renders the multi-step registration start', async ({ page }) => {
    await page.goto('/register');

    await expect(page).toHaveTitle(/Create account/);
    await expect(page.getByRole('heading', { name: /grow together/ })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Registration progress' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Send verification code/ })).toBeVisible();
    await expect(page.getByText('Mobile', { exact: true })).toBeVisible();
    await expect(page.getByText('Verify', { exact: true })).toBeVisible();
    await expect(page.getByText('Account', { exact: true })).toBeVisible();
    await expect(page.getByText('Roles', { exact: true })).toBeVisible();
  });

  test('guards the dashboard and preserves the requested path', async ({ page }) => {
    await page.goto('/dashboard');

    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    await expect(page.getByRole('heading', { name: 'Log in to AgriTech.' })).toBeVisible();
  });

  test('renders the branded not-found page', async ({ page }) => {
    const response = await page.goto('/this-route-does-not-exist');

    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'This field is fallow.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to AgriTech' })).toHaveAttribute('href', '/');
  });
});
