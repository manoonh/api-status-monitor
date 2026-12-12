import { test, expect } from '@playwright/test';
test.beforeEach(async ({ request }) => {
  const body = await (await request.get('/api/endpoints')).json();
  for (const endpoint of body.data) await request.delete(`/api/endpoints/${endpoint.id}`);
});

test('empty dashboard uses real demo HTTP checks, cards, chart and stored history', async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByText('Your first monitor starts here.')).toBeVisible();
  await page.getByRole('button', { name: 'Try local demo endpoints' }).click();
  await expect(page.getByTestId('endpoint-card')).toHaveCount(4);
  const healthy = page
    .getByTestId('endpoint-card')
    .filter({ has: page.getByRole('heading', { name: 'Catalog API', exact: true }) });
  const slow = page
    .getByTestId('endpoint-card')
    .filter({ has: page.getByRole('heading', { name: 'Search API · slow', exact: true }) });
  const failing = page
    .getByTestId('endpoint-card')
    .filter({ has: page.getByRole('heading', { name: 'Payments API · failure', exact: true }) });
  await expect(healthy.locator('.status-badge')).toHaveText('Operational');
  await expect(slow.locator('.status-badge')).toHaveText('Degraded');
  await expect(failing.locator('.status-badge')).toHaveText('Down');
  await expect(page.getByRole('img', { name: /Response times for/ })).toBeVisible();
  const history = (await (await request.get('/api/monitoring/history')).json()).data;
  expect(history.total).toBeGreaterThanOrEqual(4);
  expect(history.results.some((result: { statusCode: number }) => result.statusCode === 503)).toBe(
    true,
  );
  await expect(page.locator('#history tbody tr')).toHaveCount(history.results.length);
  expect(errors).toEqual([]);
});

test('creates, edits, manually checks, pauses, enables and deletes through the dashboard', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Add endpoint' }).click();
  await page.getByLabel('Endpoint name').fill('My live API');
  await page.getByLabel('Endpoint URL').fill('http://127.0.0.1:4180/api/demo/healthy');
  await page.getByRole('button', { name: 'Create monitor' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const card = page.getByTestId('endpoint-card').filter({ hasText: 'My live API' });
  await card.getByRole('button', { name: 'Check now' }).click();
  await expect(card.locator('.status-badge')).toHaveText('Operational');
  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Expected HTTP status').fill('201');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await card.getByRole('button', { name: 'Check now' }).click();
  await expect(card.locator('.status-badge')).toHaveText('Degraded');
  await expect(card).toContainText('Expected HTTP 201, received HTTP 200');
  await card.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(card.locator('.status-badge')).toHaveText('Paused');
  await card.getByRole('button', { name: 'Enable', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await card.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByTestId('endpoint-card')).toHaveCount(0);
});

test('endpoint/date/failure filters query stored results', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try local demo endpoints' }).click();
  await expect(page.getByTestId('endpoint-card')).toHaveCount(4);
  await page.getByLabel('Filter by endpoint').selectOption({ label: 'Payments API · failure' });
  await expect(page.getByTestId('endpoint-card')).toHaveCount(1);
  await page.getByLabel('Failures only').check();
  await expect(page.locator('#history tbody')).toContainText('Payments API');
  await page.getByLabel('Report period').selectOption('custom');
  await page.getByLabel('Start date UTC').fill('2099-01-01');
  await page.getByLabel('End date UTC').fill('2099-01-02');
  await expect(page.locator('#history')).toContainText('No checks match this report scope.');
  await expect(page.getByText('No response samples yet')).toBeVisible();
});

test('a timed-out endpoint does not prevent another endpoint from being checked', async ({
  page,
  request,
}) => {
  for (const definition of [
    { name: 'Times out', url: 'http://127.0.0.1:4180/api/demo/slow', timeoutMs: 100 },
    { name: 'Still working', url: 'http://127.0.0.1:4180/api/demo/healthy', timeoutMs: 2000 },
  ]) {
    const endpoint = (await (await request.post('/api/endpoints', { data: definition })).json())
      .data;
    await request.post(`/api/endpoints/${endpoint.id}/check`);
  }
  await page.goto('/');
  const timeout = page.getByTestId('endpoint-card').filter({ hasText: 'Times out' });
  const working = page.getByTestId('endpoint-card').filter({ hasText: 'Still working' });
  await expect(timeout.locator('.status-badge')).toHaveText('Down');
  await expect(timeout).toContainText('timed out after 100 ms');
  await expect(working.locator('.status-badge')).toHaveText('Operational');
});

test('displays a server error and recovers on refresh', async ({ page }) => {
  await page.route('**/api/monitoring/stats?*', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: { message: 'Test reporting failure' } }),
    }),
  );
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Test reporting failure');
  await page.unroute('**/api/monitoring/stats?*');
  await page.getByRole('button', { name: 'Retry / dismiss' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('theme persists and mobile layout has no page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Try local demo endpoints' }).click();
  await expect(page.getByTestId('endpoint-card')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('captures desktop and mobile screenshots of actual monitoring data', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try local demo endpoints' }).click();
  await expect(page.getByTestId('endpoint-card')).toHaveCount(4);
  const endpoints = (await (await request.get('/api/endpoints')).json()).data;
  for (let round = 0; round < 2; round++)
    for (const endpoint of endpoints) await request.post(`/api/endpoints/${endpoint.id}/check`);
  await page.getByRole('button', { name: 'Refresh dashboard' }).click();
  await expect(page.locator('#history tbody tr')).toHaveCount(12);
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.screenshot({
    path: 'screenshots/desktop-dark.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Light theme' }).click();
  await page.screenshot({
    path: 'screenshots/desktop-light.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Dark theme' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: 'screenshots/mobile-dark.png',
    fullPage: true,
    animations: 'disabled',
  });
});
