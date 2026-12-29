import { expect, test } from '@playwright/test';

const REWARD_TEXT =
  'welcome you are in the right place just a bit of time and you shall get ur reward';

test.describe('British Library & E7 9DY 3D Reward Zone + Creator Control E2E (360px mobile)', () => {
  test('stays hidden outside zones, opens 3D floral popup with live timer & custom note from creator menu, keeps top pill pinned after dismiss, and triggers at British Library pin', async ({
    browser,
  }) => {
    let serverRewardConfig: {
      waitUntil: string | null;
      customText: string;
      updatedAt: string | null;
    } = {
      waitUntil: null,
      customText: '',
      updatedAt: null,
    };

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
    await context.route('**/api/reward/config', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, config: serverRewardConfig }),
        });
        return;
      }
      const payload = route.request().postDataJSON() as {
        pin?: string;
        verifyOnly?: boolean;
        waitUntil?: string | null;
        customText?: string;
      };
      if (payload.pin !== '513147') {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ ok: false, error: 'Incorrect passcode.' }),
        });
        return;
      }
      if (!payload.verifyOnly) {
        serverRewardConfig = {
          waitUntil: payload.waitUntil ?? null,
          customText: payload.customText ?? '',
          updatedAt: '2026-12-29T06:30:00Z',
        };
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, authorized: true, config: serverRewardConfig }),
      });
    });
    await context.route('https://tiles.openfreemap.org/**', (route) => route.abort());
    await context.route('https://basemaps.cartocdn.com/**', (route) => route.abort());

    const page = await context.newPage();
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    // 1. Verify Light mode is default & reward popup stays hidden outside zones
    const schemeMeta = await page.locator('meta[name="color-scheme"]').getAttribute('content');
    expect(schemeMeta).toBe('light');
    await expect(page.getByTestId('reward-floral-popup')).toHaveCount(0);
    await expect(page.getByTestId('reward-top-reopen-pill')).toHaveCount(0);

    // 2. Open Settings -> tap hidden attribution footer 5 times -> unlock with creator PIN -> set live timer & custom note
    await page.getByRole('button', { name: 'Saved places and settings' }).click();
    const footer = page.getByTestId('settings-attribution-footer');
    await expect(footer).toBeVisible();
    for (let i = 0; i < 5; i++) {
      await footer.click();
    }
    await expect(page.getByTestId('creator-pin-input')).toBeVisible();
    await page.getByTestId('creator-pin-input').fill('513147');
    await page.getByTestId('creator-unlock-btn').click();
    await expect(page.getByTestId('creator-save-btn')).toBeVisible();

    // Enable timer, set 15:30 & custom note beneath timer, and push live
    await page.getByRole('button', { name: /^Off$/i }).click();
    await page.getByTestId('creator-wait-input').fill('15:30');
    await page
      .getByTestId('creator-custom-text-input')
      .fill('Look toward the courtyard bench — almost there!');
    await page.getByTestId('creator-save-btn').click();
    await expect(page.getByText(/Saved & live/i)).toBeVisible();
    await page
      .getByRole('dialog', { name: 'Creator message control' })
      .getByRole('button', { name: 'Close' })
      .click();

    // 3. Partner arrives at E7 9DY -> 3D floral popup opens with exact message, wait until "15:30", custom note & NO location leak
    await context.setGeolocation({ latitude: 51.554635, longitude: 0.015711, accuracy: 18 });
    const popup = page.getByTestId('reward-floral-popup');
    await expect(popup).toBeVisible({ timeout: 8000 });
    await expect(popup).toContainText(REWARD_TEXT);
    await expect(popup).toContainText('wait until "15:30"');
    await expect(popup).toContainText('Look toward the courtyard bench — almost there!');
    await expect(popup).not.toContainText('E7 9DY');
    await expect(popup).not.toContainText('British Library');

    // Both back (behind card) & front (in front of card) 3D butterfly layers exist
    await expect(page.getByTestId('reward-butterflies-back')).toBeAttached();
    await expect(page.getByTestId('reward-butterflies-front')).toBeAttached();

    // 4. Dismiss via crisp top-right X -> top pill stays pinned at top
    await page.getByTestId('reward-close-x').click();
    await expect(popup).toHaveCount(0);
    const topPill = page.getByTestId('reward-top-reopen-pill');
    await expect(topPill).toBeVisible();
    await expect(topPill).not.toContainText('E7 9DY');

    // 5. Move away & reload -> top pill persists; then arrive at exact British Library pin -> triggers fresh!
    await context.setGeolocation({ latitude: 51.5152, longitude: -0.1419, accuracy: 15 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('reward-top-reopen-pill')).toBeVisible({ timeout: 8000 });

    await context.setGeolocation({ latitude: 51.529889, longitude: -0.1277, accuracy: 20 });
    await expect(page.getByTestId('reward-floral-popup')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('reward-floral-popup')).toContainText('wait until "15:30"');

    await context.close();
  });
});
