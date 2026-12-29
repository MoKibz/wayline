import { expect, test } from '@playwright/test';

const REWARD_TEXT =
  'welcome you are in the right place just a bit of time and you shall get ur reward';

test.describe('British Library & E7 9DY Reward Zone E2E (360px mobile)', () => {
  test('stays hidden outside zones, auto-opens cursive floral popup at E7 9DY without revealing location, stays pinned at top after dismiss, reopens on tap, and triggers fresh within 100m of exact British Library pin', async ({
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
    await page.waitForTimeout(300);

    // 1. At Oxford Circus -> neither popup nor top pill visible
    await expect(page.getByTestId('reward-floral-popup')).toHaveCount(0);
    await expect(page.getByTestId('reward-top-reopen-pill')).toHaveCount(0);

    // 2. Arrive at test postcode E7 9DY -> floral popup auto-appears with exact message & NO location leak
    await context.setGeolocation({ latitude: 51.554635, longitude: 0.015711, accuracy: 18 });
    const popup = page.getByTestId('reward-floral-popup');
    await expect(popup).toBeVisible({ timeout: 8000 });
    await expect(popup).toContainText(REWARD_TEXT);
    await expect(popup).not.toContainText('E7 9DY');
    await expect(popup).not.toContainText('British Library');

    // Verify unobstructed X button has full 40x40 touch box inside popup
    const closeX = page.getByTestId('reward-close-x');
    await expect(closeX).toBeVisible();
    const xBox = await closeX.boundingBox();
    expect(xBox).not.toBeNull();
    expect(xBox!.width).toBeGreaterThanOrEqual(38);
    expect(xBox!.height).toBeGreaterThanOrEqual(38);

    // 3. Dismiss popup via secondary action -> persistent decorated reopen pill stays pinned at TOP without location leak
    await page.getByRole('button', { name: /Keep pinned at top/i }).click();
    await expect(popup).toHaveCount(0);

    const topPill = page.getByTestId('reward-top-reopen-pill');
    await expect(topPill).toBeVisible();
    await expect(topPill).not.toContainText('E7 9DY');
    await expect(topPill).not.toContainText('British Library');
    const box = await topPill.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeLessThan(60);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);

    // 4. Tap top pill -> re-opens popup, then dismiss via crisp top-right X button
    await topPill.click();
    await expect(popup).toBeVisible();
    await closeX.click();
    await expect(popup).toHaveCount(0);
    await expect(topPill).toBeVisible();

    // 5. Move away & reload page -> top pill STILL remains accessible at top!
    await context.setGeolocation({ latitude: 51.5152, longitude: -0.1419, accuracy: 15 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('reward-top-reopen-pill')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('reward-floral-popup')).toHaveCount(0);

    // 6. Later arrive within 100m of exact British Library pin (51°31'47.60"N 0°07'39.72"W) -> triggers fresh & never leaks location!
    await context.setGeolocation({ latitude: 51.529889, longitude: -0.1277, accuracy: 20 });
    await expect(page.getByTestId('reward-floral-popup')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('reward-floral-popup')).toContainText(REWARD_TEXT);
    await expect(page.getByTestId('reward-floral-popup')).not.toContainText('British Library');
    await expect(page.getByTestId('reward-floral-popup')).not.toContainText('E7 9DY');

    await context.close();
  });
});
