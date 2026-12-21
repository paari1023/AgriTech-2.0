import { test, expect } from './fixtures';

test.describe('desktop layout', () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test('shows the inline navigation and hides the mobile toggle', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('#navigation')).toBeVisible();
    await expect(page.locator('.menu-toggle')).toBeHidden();
  });
});

test.describe('mobile layout', () => {
  test.use({ viewport: { width: 390, height: 780 } });

  test('opens the navigation menu', async ({ page }) => {
    await page.goto('/');

    const toggle = page.locator('.menu-toggle');
    await expect(toggle).toBeVisible();
    await expect(page.locator('#navigation')).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#navigation')).toHaveClass(/is-open/);
    await expect(page.locator('#navigation').getByRole('link', { name: 'Log in' })).toBeVisible();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('stacks the auth story above the form', async ({ page }) => {
    await page.goto('/login');

    const story = await page.locator('.auth-story').boundingBox();
    const form = await page.locator('.auth-form-wrap').boundingBox();

    expect(story).not.toBeNull();
    expect(form).not.toBeNull();
    expect(form!.y).toBeGreaterThanOrEqual(story!.y + story!.height - 2);
    await expect(page.getByPlaceholder('77 123 4567')).toBeVisible();
  });
});
