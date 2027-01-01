import { test, expect } from './fixtures';

const testUser = {
  id: 'playwright-user',
  name: 'Test Farmer',
  mobile: '+94770000000',
  status: 'active',
  roles: ['farmer', 'buyer'],
  permissions: [],
};

test.describe('authenticated dashboard', () => {
  test.beforeEach(async ({ context, page }) => {
    await context.addCookies([
      {
        name: 'agri_session',
        value: 'playwright-dashboard-session',
        url: 'http://127.0.0.1:3000',
      },
    ]);

    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: testUser }),
      }),
    );

    await page.route('**/api/market/listings*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], totalItems: 0, page: 1, pageSize: 20 }),
      }),
    );

    await page.route('**/api/inventory/warehouses*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      }),
    );

    await page.route('**/api/v1/notifications/unread-count', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ unreadCount: 0 }),
      }),
    );

    await page.route('**/api/v1/notifications?*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, unreadCount: 0, limit: 8, offset: 0 }),
      }),
    );

    await page.route('**/api/cropland/workspace', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          regions: [],
          cropProfiles: [],
          plots: [],
          marketPlots: [],
          agreements: [],
          plans: [],
          crops: [],
          alerts: [],
        }),
      }),
    );
  });

  test('uses assigned roles and routes to role workspaces and module placeholders', async ({
    page,
  }) => {
    await page.goto('/dashboard');

    await expect(page).toHaveURL(/\/dashboard\/logistics\?workspace=farmer&view=profile$/);
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Personal & Account Information' }),
    ).toBeVisible();
    await expect(page.locator('.dash-brand .brand-logo-image')).toHaveCount(1);
    await expect(page.locator('.dash-brand')).toHaveAttribute('aria-label', 'AgriTech home');
    await expect(page.getByText('Test Farmer').first()).toBeVisible();
    const mobile = (page.viewportSize()?.width ?? 0) <= 760;
    if (mobile) await page.getByRole('button', { name: 'Open navigation' }).click();
    // Custom workspace switcher: no native select, only assigned roles.
    await expect(page.locator('.sidebar select')).toHaveCount(0);
    await page.getByRole('button', { name: 'Switch workspace' }).click();
    await expect(
      page.getByRole('listbox', { name: 'Switch workspace' }).locator('[role="option"]'),
    ).toHaveCount(2);
    await expect(page.getByRole('option', { name: /Farmer/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('option', { name: /Buyer/ })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox', { name: 'Switch workspace' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Cropland' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Governance' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Switch workspace' }).click();
    await page.getByRole('option', { name: /Buyer/ }).click();
    await expect(page).toHaveURL(/\/dashboard\/market\?workspace=buyer$/);
    if (mobile) {
      await expect(page.getByRole('button', { name: 'Open navigation' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      await page.getByRole('button', { name: 'Open navigation' }).click();
    }
    await expect(page.getByRole('navigation', { name: 'Buyer navigation' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Storage Finder' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Governance' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Storage Finder' }).click();
    await expect(page).toHaveURL(/\/dashboard\/market\?workspace=buyer#buyer-storage$/);
    await expect(page.getByRole('heading', { name: 'Find trusted storage' })).toBeVisible();
  });

  test('keeps mobile navigation usable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard');

    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('link', { name: 'Cropland', exact: true }).click();

    await expect(page).toHaveURL(/\/dashboard\/cropland(?:\?workspace=farmer)?$/);
    await expect(page.getByRole('heading', { name: 'Welcome back, Test!' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open navigation' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  test('redirects an unassigned module route to an assigned workspace', async ({ page }) => {
    await page.goto('/dashboard/governance');

    await expect(page).toHaveURL(/\/dashboard\/logistics\?workspace=farmer&view=profile$/);
    await expect(page.getByRole('navigation', { name: 'Farmer navigation' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
  });
});
