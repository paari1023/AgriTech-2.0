import { test as base, expect } from '@playwright/test';

/**
 * UI-only browser tests stub Go API responses and do not send SMS, authenticate
 * against Firebase, or create database records. They are not live integrations.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.route('**/api/auth/config', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authBackend: 'go',
          otpProvider: 'firebase',
          otpLength: 6,
          otpConfigured: true,
        }),
      }),
    );

    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Not authenticated.' }),
      }),
    );

    await provide(page);
  },
});

export { expect };
