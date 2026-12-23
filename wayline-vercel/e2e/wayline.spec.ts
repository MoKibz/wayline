import { expect, test } from '@playwright/test';

test('Wayline mobile journey planning, 3D/2D switch, active navigation & tabs', async ({
  page,
}) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { name: 'Where are you going?' })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Find my route' })
  ).toBeVisible();

  // Fill origin and destination and plan a live London journey
  const originInput = page.getByLabel('Starting from');
  const destInput = page.getByLabel('Destination');

  await originInput.fill('SW1A 1AA');
  await destInput.fill('EC2M 7PY');
  await page.getByRole('button', { name: 'Find my route' }).click();

  await expect(
    page.getByRole('button', { name: 'Start journey' })
  ).toBeVisible({ timeout: 20_000 });

  // Switch between 3D City and 2D Map
  await page.getByRole('button', { name: '2D Map' }).click();
  await expect(page.getByRole('button', { name: '2D Map' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  // Start navigation and complete journey
  await page.getByRole('button', { name: 'Start journey' }).click();
  await expect(page.getByText('Next step')).toBeVisible();

  // Navigate bottom bar tabs while active trip floating shortcut remains accessible
  await page.getByRole('button', { name: 'Disruptions' }).click();
  await expect(
    page.getByRole('heading', { name: 'London Live Disruptions' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Active trip to/i })).toBeVisible();
});
