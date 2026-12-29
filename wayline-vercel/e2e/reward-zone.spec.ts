import { expect, test } from '@playwright/test';

const REWARD_TEXT =
  'welcome you are in the right place just a bit of time and you shall get ur reward';

test.describe('British Library & E7 9DY Reward Zone E2E (360px mobile)', () => {
  test('stays hidden outside zones, auto-opens animated popup at E7 9DY, stays pinned at top after dismiss, reopens on tap, and triggers fresh at British Library', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 780 },
      permissions: ['geolocation'],
      geolocation: { latitude: 51.5152, longitude: -0.1419, accuracy: 15 },
    });
    await context.route('**/api/status', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          lines: [],
          activeDisruptionsCount: 0,
          checkedAt: '2026-12-29T05:50:00Z',
        }),
      })
    );
    await context.route('**/api/stops/nearby*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ stops: [] }),
      })
    );
    await context.route('https://tiles.openfreemap.org/**', (route) => route.abort());
    await context.route('https://basemaps.cartocdn.com/**', (route) => route.abort());

    const page = await context.newPage();
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // Skip launch overlay if present
    await page.waitForTimeout(300);

    // 1. At Oxford Circus -> neither popup nor top pill visible
    await expect(page.getByTestId('reward-floral-popup')).toHaveCount(0);
    await expect(page.getByTestId('reward-top-reopen-pill')).toHaveCount(0);

    // 2. Arrive at test postcode E7 9DY -> floral popup auto-appears with exact message
    await context.setGeolocation({ latitude: 51.554635, longitude: 0.015711, accuracy: 18 });
    const popup = page.getByTestId('reward-floral-popup');
    await expect(popup).toBeVisible({ timeout: 8000 });
    await expect(popup).toContainText(REWARD_TEXT);
    await expect(popup).toContainText('E7 9DY');

    // 3. Dismiss popup -> persistent decorated reopen pill stays pinned at the TOP of the screen
    await page.getByRole('button', { name: /Close · Keep at top/i }).click();
    await expect(popup).toHaveCount(0);

    const topPill = page.getByTestId('reward-top-reopen-pill');
    await expect(topPill).toBeVisible();
    const box = await topPill.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeLessThan(60);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);

    // 4. Tap top pill -> re-opens the animated floral popup cleanly
    await topPill.click();
    await expect(popup).toBeVisible();
    await expect(popup).toContainText(REWARD_TEXT);

    // Dismiss via top-right close X button
    await page.getByRole('button', { name: 'Close reward popup' }).click();
    await expect(popup).toHaveCount(0);
    await expect(topPill).toBeVisible();

    // 5. Move away & reload page -> top pill STILL remains accessible at top!
    await context.setGeolocation({ latitude: 51.5152, longitude: -0.1419, accuracy: 15 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('reward-top-reopen-pill')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('reward-floral-popup')).toHaveCount(0);

    // 6. Later arrive at The British Library -> triggers fresh auto-open for second zone!
    await context.setGeolocation({ latitude: 51.529802, longitude: -0.127537, accuracy: 20 });
    await expect(page.getByTestId('reward-floral-popup')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('reward-floral-popup')).toContainText('The British Library');

    await context.close();
  });
});
