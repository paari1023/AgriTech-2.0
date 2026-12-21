import { test, expect } from './fixtures';

test.describe('public marketplace', () => {
  test('is accessible without an account and shows an honest empty state', async ({ page }) => {
    await page.goto('/marketplace');

    await expect(page).toHaveTitle(/Marketplace/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Good things grow');
    await expect(page.getByText('The first harvest is still to come.')).toBeVisible();
    await expect(page.getByRole('link', { name: /Log in to list produce/ })).toHaveAttribute(
      'href',
      '/login?next=%2Fmarketplace',
    );
    await expect(page.getByRole('button', { name: /order/i })).toHaveCount(0);
  });

  test('supports search and category filters without displaying sample listings', async ({
    page,
  }) => {
    await page.goto('/marketplace');

    await page.getByRole('searchbox', { name: 'Search listings' }).fill('carrots');
    await page.getByLabel('Category').selectOption('Produce');

    await expect(page.getByText('Nothing matches these filters yet.')).toBeVisible();
    await expect(page.getByText('carrots', { exact: true })).toHaveCount(0);
  });

  test('has a mobile navigation menu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/marketplace');

    const menuButton = page.getByRole('button', { name: 'Open navigation' });
    await expect(menuButton).toBeVisible();
    await menuButton.click();
    await expect(page.getByRole('button', { name: 'Close navigation' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(page.locator('#marketplace-navigation')).toBeVisible();
  });

  test('does not emit hydration errors on public pages', async ({ page }) => {
    const hydrationErrors: string[] = [];
    page.on('console', (message) => {
      if (
        message.type() === 'error' &&
        /hydration|did not match|server rendered html/i.test(message.text())
      ) {
        hydrationErrors.push(message.text());
      }
    });

    await page.goto('/');
    await page.goto('/marketplace');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(hydrationErrors).toEqual([]);
  });
});
