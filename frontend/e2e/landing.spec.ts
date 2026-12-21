import { test, expect } from './fixtures';

test.describe('public landing page', () => {
  test('preserves the marketing content and sections', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle(/AgriTech/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'From the land to the market.',
    );
    await expect(page.locator('.site-header')).toBeVisible();
    await expect(page.locator('.hero-description')).toContainText('agricultural value chain');

    await expect(page.locator('.intro-section')).toHaveCount(0);
    await expect(page.locator('.journey-eyebrow')).toHaveText('What is AgriTech?');
    await expect(page.locator('.journey-heading-emphasis')).toHaveText('place.');
    await expect(page.locator('.home-header #navigation a[href="#about"]')).toHaveCount(1);
    await expect(page.locator('.journey-card')).toHaveCount(7);
    await expect(page.locator('.journey-wheel-icon')).toHaveCount(7);
    await expect(page.locator('.brand-logo-image')).toHaveCount(3);
    await expect(page.locator('.platform-panel')).toBeVisible();
    await expect(page.locator('.role-card')).toHaveCount(7);
    await expect(page.locator('.faq-item')).toHaveCount(6);
    await expect(page.locator('footer.footer')).toBeVisible();
  });

  test('uses the shared wordmark on public and account pages', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.brand-logo-image')).toHaveCount(3);
    await expect
      .poll(() =>
        page
          .locator('.brand-logo-image')
          .first()
          .evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBeGreaterThan(0);

    await page.goto('/marketplace');
    await expect(page.locator('.brand-logo-image')).toHaveCount(2);

    await page.goto('/login');
    await expect(page.locator('.brand-logo-image')).toHaveCount(1);
  });

  test('keeps the registration calls to action pointed at the auth routes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/');

    await expect(
      page.locator('.site-header').getByRole('link', { name: 'Log in' }),
    ).toHaveAttribute('href', '/login');
    await expect(
      page.locator('.site-header').getByRole('link', { name: 'Create account' }),
    ).toHaveAttribute('href', '/register');
    await expect(
      page.locator('.hero .button-row').getByRole('link', { name: 'Create account' }),
    ).toHaveAttribute('href', '/register');
  });

  test('expands and collapses FAQ answers', async ({ page }) => {
    await page.goto('/');

    const firstQuestion = page.locator('.faq-item button').first();
    const firstAnswer = page.locator('.faq-answer').first();

    await expect(firstQuestion).toHaveAttribute('aria-expanded', 'false');
    await expect(firstAnswer).toBeHidden();

    await firstQuestion.click();
    await expect(firstQuestion).toHaveAttribute('aria-expanded', 'true');
    await expect(firstAnswer).toBeVisible();

    await firstQuestion.click();
    await expect(firstQuestion).toHaveAttribute('aria-expanded', 'false');
    await expect(firstAnswer).toBeHidden();
  });

  test('loads the floating farm marketplace artwork', async ({ page }) => {
    await page.goto('/');

    const heroImage = page.locator('img.hero-ecosystem-image');
    await expect(heroImage).toHaveCount(1);
    await expect(heroImage).toHaveAttribute('alt', /Sri Lankan farmers/);
    await expect
      .poll(() => heroImage.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
  });

  test('places the journey wheel left of its text on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/');

    const layout = await page.evaluate(() => ({
      wheelRight: document.querySelector('.journey-visual')!.getBoundingClientRect().right,
      textLeft: document.querySelector('.journey-heading-block')!.getBoundingClientRect().left,
    }));

    expect(layout.wheelRight).toBeLessThan(layout.textLeft);
  });

  test('keeps the active journey copy in sync with the selected wheel stage', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Go to stage 04: Harvest' }).press('Enter');

    await expect(page.locator('.journey-stage-title')).toHaveCount(1);
    await expect(page.locator('.journey-stage-title')).toHaveText('Harvest');
    await expect(page.locator('.journey-card[aria-label*="current stage"]')).toHaveAttribute(
      'aria-label',
      'Stage 04: Harvest, current stage',
    );
    await expect(page.locator('.journey-marker[aria-current="step"]')).toHaveAttribute(
      'title',
      '04 — Harvest',
    );
  });

  test('places the navigation over a split hero with marketplace artwork', async ({ page }) => {
    await page.goto('/');

    const layout = await page.evaluate(() => {
      const hero = document.querySelector('.hero')!.getBoundingClientRect();
      const header = document.querySelector('.home-header')!.getBoundingClientRect();
      const copy = document.querySelector('.hero-copy')!.getBoundingClientRect();
      const ecosystem = document.querySelector('.hero-ecosystem')!.getBoundingClientRect();
      const illustration = document.querySelector('.hero-ecosystem-image')!.getBoundingClientRect();
      return {
        heroTop: hero.top,
        heroWidth: hero.width,
        headerTop: header.top,
        copyRight: copy.right,
        copyBottom: copy.bottom,
        ecosystemLeft: ecosystem.left,
        ecosystemTop: ecosystem.top,
        illustrationWidth: illustration.width,
        illustrationHeight: illustration.height,
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        isDesktop: window.innerWidth > 900,
      };
    });

    expect(layout.headerTop).toBe(layout.heroTop);
    expect(layout.heroWidth).toBe(layout.viewportWidth);
    expect(layout.illustrationWidth).toBeGreaterThan(0);
    expect(layout.illustrationHeight).toBeGreaterThan(0);
    expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);

    if (layout.isDesktop) {
      expect(layout.ecosystemLeft).toBeGreaterThanOrEqual(layout.copyRight - 2);
    } else {
      expect(layout.ecosystemTop).toBeGreaterThanOrEqual(layout.copyBottom - 2);
    }
  });

  test('preselects and deselects public roles before registration', async ({ page }) => {
    await page.goto('/');

    const farmer = page.getByRole('button', { name: /Farmer/ });
    await farmer.click();
    await expect(farmer).toHaveClass(/selected/);
    await page.getByRole('button', { name: /Buyer/ }).click();
    await expect(page.getByRole('link', { name: /Continue to registration/ })).toHaveAttribute(
      'href',
      '/register?roles=farmer%2Cbuyer',
    );

    await page.getByRole('button', { name: /Farmer/ }).click();
    await expect(page.getByRole('link', { name: /Continue to registration/ })).toHaveAttribute(
      'href',
      '/register?roles=buyer',
    );
  });
});
